import { del, get } from '@vercel/blob';
import {
    uploadImageToGitHub,
    isOptimizableImage,
    getWebpPath,
    optimizeImageBuffer,
    imageUploadPath,
    deleteLargerWebCopies,
} from './github-utils.js';
import { requireAdmin } from './auth-utils.js';
import { withIdempotency } from './idempotency-utils.js';

const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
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
            if (total > MAX_IMAGE_BYTES) throw new Error('Image exceeds the 50 MB repository upload limit');
            chunks.push(Buffer.from(value));
        }
    } finally {
        reader.releaseLock();
    }
    return Buffer.concat(chunks, total);
}

export default withIdempotency(async function handler(req, res) {
    if (!requireAdmin(req, res)) return;
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { type, slug, category, fileName, blobPath } = req.body ?? {};
    if (!type || !slug || !fileName || !blobPath) {
        return res.status(400).json({ error: 'Missing image upload details' });
    }

    const stagedMatch = typeof blobPath === 'string' ? blobPath.match(STAGING_PATH_RE) : null;
    if (!stagedMatch) return res.status(400).json({ error: 'Invalid staged image' });

    const extension = stagedMatch[1].toLowerCase();
    const targetExtension = typeof fileName === 'string' ? fileName.split('.').pop()?.toLowerCase() : '';
    if (targetExtension !== extension) {
        return res.status(400).json({ error: 'Image filename extension does not match the uploaded file' });
    }

    const imagePath = imageUploadPath(type, slug, category, fileName);
    if (!imagePath) return res.status(400).json({ error: 'Invalid image destination' });

    try {
        const staged = await get(blobPath, { access: 'private', useCache: false });
        if (!staged || staged.statusCode !== 200 || !staged.stream) {
            return res.status(404).json({ error: 'Staged image was not found; upload it again' });
        }
        if (staged.blob.size != null && staged.blob.size > MAX_IMAGE_BYTES) {
            return res.status(413).json({ error: 'Image exceeds the 50 MB repository upload limit' });
        }
        if (staged.blob.contentType !== CONTENT_TYPES[extension]) {
            return res.status(400).json({ error: 'Uploaded image type does not match its filename' });
        }

        const imageBuffer = await streamToBuffer(staged.stream);
        if (!imageBuffer.length) return res.status(400).json({ error: 'Image file is empty' });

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
            // The one-day Blob TTL is a backstop if cleanup fails after the GitHub commit.
            console.error('Warning: uploaded image was committed but staging cleanup failed:', error.message);
        }

        return res.status(200).json({ success: true, message: 'Image uploaded successfully', path: imagePath });
    } catch (error) {
        console.error('Error committing staged image:', error);
        return res.status(500).json({ error: 'Failed to save image to the repository. The staged upload can be retried.' });
    }
});
