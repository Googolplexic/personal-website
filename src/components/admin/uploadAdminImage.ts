import { upload } from '@vercel/blob/client';
import { apiUrl, newIdempotencyKey } from '../../config/api';

type ImageTarget = {
    type: 'project' | 'origami';
    slug: string;
    category?: string;
    fileName: string;
};

const IMAGE_TYPES: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
};

/** Upload original bytes directly to private Blob staging, then ask the API to commit them to GitHub. */
export async function uploadAdminImage(file: File, target: ImageTarget): Promise<void> {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const contentType = IMAGE_TYPES[extension];
    if (!contentType) {
        throw new Error(`${file.name}: use a JPG, PNG, or WebP image.`);
    }

    const staged = await upload(
        `admin-staging/${crypto.randomUUID()}.${extension}`,
        file,
        {
            access: 'private',
            contentType,
            handleUploadUrl: apiUrl('/upload-image'),
            multipart: file.size >= 5 * 1024 * 1024,
        },
    );

    const idempotencyKey = newIdempotencyKey();
    for (let attempt = 0; attempt < 3; attempt++) {
        let response: Response;
        try {
            response = await fetch(apiUrl('/upload-image'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Idempotency-Key': idempotencyKey,
                },
                credentials: 'include',
                body: JSON.stringify({ ...target, blobPath: staged.pathname }),
            });
        } catch {
            if (attempt === 2) {
                throw new Error(`${file.name} could not reach the repository service. Retry this image.`);
            }
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
            continue;
        }

        if (response.ok) return;

        let detail = '';
        try {
            const body = await response.json() as { error?: string };
            detail = body.error ? `: ${body.error}` : '';
        } catch {
            // Keep a useful message when an upstream returns a non-JSON response.
        }
        if (response.status >= 500 && attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
            continue;
        }
        throw new Error(`${file.name} failed to save to the repository${detail}`);
    }
}
