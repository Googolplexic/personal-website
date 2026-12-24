import { upload } from '@vercel/blob/client';
import { apiUrl, newIdempotencyKey } from '../../config/api';

type ImageTarget = {
    type: 'project' | 'origami';
    slug: string;
    category?: string;
    fileName: string;
};

type UploadStage = 'staging' | 'saving';
type UploadProgress = (stage: UploadStage, percentage?: number) => void;

function errorWithCause(message: string, cause: unknown): Error {
    const error = new Error(message);
    Object.defineProperty(error, 'cause', { value: cause });
    return error;
}

const IMAGE_TYPES: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
};

/** Upload original bytes directly to private Blob staging, then ask the API to commit them to GitHub. */
export async function uploadAdminImage(
    file: File,
    target: ImageTarget,
    onProgress?: UploadProgress,
): Promise<void> {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const contentType = IMAGE_TYPES[extension];
    if (!contentType) {
        throw new Error(`${file.name}: use a JPG, PNG, or WebP image.`);
    }

    onProgress?.('staging', 0);
    const uploadController = new AbortController();
    const uploadTimeout = window.setTimeout(() => uploadController.abort(), 15 * 60_000);
    let staged;
    try {
        staged = await upload(
            `admin-staging/${crypto.randomUUID()}.${extension}`,
            file,
            {
                access: 'private',
                contentType,
                handleUploadUrl: apiUrl('/upload-image'),
                multipart: file.size >= 5 * 1024 * 1024,
                abortSignal: uploadController.signal,
                onUploadProgress: ({ percentage }) => onProgress?.('staging', percentage),
            },
        );
    } catch (error) {
        if (uploadController.signal.aborted) {
            throw errorWithCause(`${file.name} upload timed out after 15 minutes. Check your connection and retry.`, error);
        }
        throw errorWithCause(`${file.name} could not be staged: ${error instanceof Error ? error.message : 'upload failed'}`, error);
    } finally {
        window.clearTimeout(uploadTimeout);
    }

    onProgress?.('saving');
    const idempotencyKey = newIdempotencyKey();
    for (let attempt = 0; attempt < 3; attempt++) {
        let response: Response;
        const commitController = new AbortController();
        const commitTimeout = window.setTimeout(() => commitController.abort(), 65_000);
        try {
            response = await fetch(apiUrl('/upload-image'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Idempotency-Key': idempotencyKey,
                },
                credentials: 'include',
                body: JSON.stringify({ ...target, blobPath: staged.pathname }),
                signal: commitController.signal,
            });
        } catch (error) {
            if (commitController.signal.aborted) {
                throw errorWithCause(`${file.name} repository save timed out. Retry this image.`, error);
            }
            if (attempt === 2) {
                throw errorWithCause(`${file.name} could not reach the repository service. Retry this image.`, error);
            }
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
            continue;
        } finally {
            window.clearTimeout(commitTimeout);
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
