// Vercel function for direct Blob staging and GitHub image commits.
import { del, get } from '@vercel/blob';
import { handleUpload } from '@vercel/blob/client';
import {
    uploadImageToGitHub,
    isOptimizableImage,
    getWebpPath,
    optimizeImageBuffer,
    imageUploadPath,
    deleteLargerWebCopies,
    MAX_IMAGE_BYTES,
} from './github-utils.js';
import { requireAdmin } from './auth-utils.js';
import { withIdempotency } from './idempotency-utils.js';

const MAX_STAGED_IMAGE_BYTES = 50 * 1024 * 1024;
const CONTENT_TYPES = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
};
const STAGING_PATH_RE = /^admin-staging\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i;

async function streamToBuffer(stream) {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_STAGED_IMAGE_BYTES) {
                throw new Error('Image exceeds the 50 MB repository upload limit');
            }
            chunks.push(Buffer.from(value));
        }
    } finally {
        reader.releaseLock();
    }
    return Buffer.concat(chunks, total);
}

async function handleBlobTokenRequest(req, res) {
    try {
        const result = await handleUpload({
            body: req.body,
            request: req,
            onBeforeGenerateToken: async (pathname) => {
                if (!requireAdmin(req, res)) throw new Error('Authentication required');

                const match = typeof pathname === 'string' ? pathname.match(STAGING_PATH_RE) : null;
                if (!match) throw new Error('Invalid staging path');

                const contentType = CONTENT_TYPES[match[1].toLowerCase()];
                return {
                    allowedContentTypes: [contentType],
                    maximumSizeInBytes: MAX_STAGED_IMAGE_BYTES,
                    addRandomSuffix: false,
                    allowOverwrite: false,
                    ttlDays: 1,
                };
            },
        });

        return res.status(200).json(result);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Upload authorization failed';
        console.error('Error authorizing staged image upload:', message);
        if (res.headersSent) return;
        return res.status(message === 'Authentication required' ? 401 : 400).json({ error: message });
    }
}

async function commitStagedImage({ type, slug, category, fileName, blobPath }) {
    if (!type || !slug || !fileName || !blobPath) {
        throw Object.assign(new Error('Missing image upload details'), { statusCode: 400 });
    }

    const stagedMatch = typeof blobPath === 'string' ? blobPath.match(STAGING_PATH_RE) : null;
    if (!stagedMatch) throw Object.assign(new Error('Invalid staged image'), { statusCode: 400 });

    const extension = stagedMatch[1].toLowerCase();
    const targetExtension = typeof fileName === 'string' ? fileName.split('.').pop()?.toLowerCase() : '';
    if (targetExtension !== extension) {
        throw Object.assign(new Error('Image filename extension does not match the uploaded file'), { statusCode: 400 });
    }

    const imagePath = imageUploadPath(type, slug, category, fileName);
    if (!imagePath) throw Object.assign(new Error('Invalid image destination'), { statusCode: 400 });

    const staged = await get(blobPath, { access: 'private', useCache: false });
    if (!staged || staged.statusCode !== 200 || !staged.stream) {
        throw Object.assign(new Error('Staged image was not found; upload it again'), { statusCode: 404 });
    }
    if (staged.blob.size != null && staged.blob.size > MAX_STAGED_IMAGE_BYTES) {
        throw Object.assign(new Error('Image exceeds the 50 MB repository upload limit'), { statusCode: 413 });
    }
    if (staged.blob.contentType !== CONTENT_TYPES[extension]) {
        throw Object.assign(new Error('Uploaded image type does not match its filename'), { statusCode: 400 });
    }

    const imageBuffer = await streamToBuffer(staged.stream);
    if (!imageBuffer.length) throw Object.assign(new Error('Image file is empty'), { statusCode: 400 });

    await uploadImageToGitHub(
        imagePath,
        imageBuffer,
        `Upload image for ${type === 'origami' ? 'origami' : 'project'} ${slug}`,
    );

    if (isOptimizableImage(imagePath)) {
        try {
            const webpBuffer = await optimizeImageBuffer(imageBuffer);
            await uploadImageToGitHub(
                getWebpPath(imagePath),
                webpBuffer,
                `Upload optimized webp for ${type === 'origami' ? 'origami' : 'project'} ${slug}`,
            );
        } catch (error) {
            console.error('Warning: webp optimization failed (original still uploaded):', error.message);
        }
        try {
            await deleteLargerWebCopies(imagePath, `Remove stale web copies for ${fileName}`);
        } catch (error) {
            console.error('Warning: failed to remove stale web copies:', error.message);
        }
    }

    try {
        await del(blobPath, { access: 'private' });
    } catch (error) {
        console.error('Warning: uploaded image was committed but staging cleanup failed:', error.message);
    }

    return { success: true, message: 'Image uploaded successfully', path: imagePath };
}

export const config = { maxDuration: 60 };

export default withIdempotency(async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    if (req.body?.type === 'blob.generate-client-token' || req.body?.type === 'blob.upload-completed') {
        return handleBlobTokenRequest(req, res);
    }

    if (!requireAdmin(req, res)) return;
    try {
        const { type, slug, category, imageData, fileName, blobPath } = req.body ?? {};
        if (blobPath) {
            const result = await commitStagedImage({ type, slug, category, fileName, blobPath });
            return res.status(200).json(result);
        }

        // Legacy small-image upload support for existing API clients.
        if (!type || !slug || !imageData) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const matches = imageData.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,/);
        if (!matches) return res.status(400).json({ error: 'Invalid image data format' });

        const base64Data = imageData.split(',')[1];
        if (!base64Data?.trim()) return res.status(400).json({ error: 'Image data is empty' });
        const imageBuffer = Buffer.from(base64Data, 'base64');
        if (!imageBuffer.length) return res.status(400).json({ error: 'Image file is empty or invalid' });
        if (imageBuffer.length > MAX_IMAGE_BYTES) {
            return res.status(413).json({ error: 'Image is larger than 3 MB' });
        }

        const imagePath = imageUploadPath(type, slug, category, fileName);
        if (!imagePath) return res.status(400).json({ error: 'Invalid image path' });
        await uploadImageToGitHub(imagePath, imageBuffer, `Upload image for ${type} ${slug}`);

        if (isOptimizableImage(imagePath)) {
            try {
                await uploadImageToGitHub(
                    getWebpPath(imagePath),
                    await optimizeImageBuffer(imageBuffer),
                    `Upload optimized webp for ${type} ${slug}`,
                );
            } catch (error) {
                console.error('Warning: webp optimization failed (original still uploaded):', error.message);
            }
            try {
                await deleteLargerWebCopies(imagePath, `Remove stale web copies for ${type} ${slug}`);
            } catch (error) {
                console.error('Warning: failed to remove stale web copies:', error.message);
            }
        }
        return res.status(200).json({ success: true, message: 'Image uploaded successfully', path: imagePath });
    } catch (error) {
        const status = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
        console.error('Error uploading image:', error);
        return res.status(status).json({
            error: status === 500
                ? 'Failed to save image to the repository. Retry this image.'
                : error.message,
        });
    }
});
