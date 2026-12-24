import { handleUpload } from '@vercel/blob/client';
import { requireAdmin } from './auth-utils.js';

const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const CONTENT_TYPES = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
};
const STAGING_PATH_RE = /^admin-staging\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i;

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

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
                    maximumSizeInBytes: MAX_IMAGE_BYTES,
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
