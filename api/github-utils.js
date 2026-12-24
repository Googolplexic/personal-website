// GitHub API Admin System for Vercel
// This replaces the local file-based admin server with GitHub API calls

import { createHash } from 'node:crypto';
import { Octokit } from '@octokit/rest';
import { WEB_VARIANTS, variantPath } from '../scripts/image-variants.mjs';

// Initialize GitHub client
const octokit = new Octokit({
    auth: process.env.GITHUB_TOKEN,
});

const REPO_OWNER = 'Googolplexic';
const REPO_NAME = 'personal-website';
const BRANCH = 'main';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ORIGAMI_CATEGORIES = new Set(['my-designs', 'other-designs']);
const TEXT_FILES = new Set(['description.md', 'info.md', 'index.ts']);
const IMAGE_FILE_RE = /^(?:images\/)?[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i;
const IMAGE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i;

export function yamlScalar(value) {
    if (value == null) return '""';
    return JSON.stringify(String(value));
}

export function yamlList(items) {
    return (items || []).map((item) => `- ${yamlScalar(item)}`).join('\n');
}

/** project/<slug> or origami/<category>/<slug> → content directory, or null. */
export function resolveContentDir(requestPath) {
    if (typeof requestPath !== 'string' || requestPath.length > 200) return null;
    if (requestPath.startsWith('project/')) {
        const slug = requestPath.slice('project/'.length);
        if (!SLUG_RE.test(slug)) return null;
        return { kind: 'project', slug, dir: `src/assets/projects/${slug}` };
    }
    if (requestPath.startsWith('origami/')) {
        const parts = requestPath.slice('origami/'.length).split('/');
        if (parts.length !== 2) return null;
        const [category, slug] = parts;
        if (!ORIGAMI_CATEGORIES.has(category) || !SLUG_RE.test(slug)) return null;
        return { kind: 'origami', category, slug, dir: `src/assets/origami/${category}/${slug}` };
    }
    return null;
}

export function resolveTextFile(requestPath, file) {
    const base = resolveContentDir(requestPath);
    if (!base || !TEXT_FILES.has(file)) return null;
    return `${base.dir}/${file}`;
}

export function resolveImageFile(requestPath, file) {
    const base = resolveContentDir(requestPath);
    if (!base || typeof file !== 'string' || !IMAGE_FILE_RE.test(file)) return null;
    if (base.kind === 'project' && !file.startsWith('images/')) return null;
    if (base.kind === 'origami' && file.startsWith('images/')) return null;
    return `${base.dir}/${file}`;
}

export function imageUploadPath(kind, slug, category, fileName) {
    if (typeof fileName !== 'string' || !IMAGE_NAME_RE.test(fileName)) return null;
    if (kind === 'project') {
        if (!SLUG_RE.test(slug)) return null;
        return `src/assets/projects/${slug}/images/${fileName}`;
    }
    if (kind === 'origami') {
        if (!ORIGAMI_CATEGORIES.has(category) || !SLUG_RE.test(slug)) return null;
        return `src/assets/origami/${category}/${slug}/${fileName}`;
    }
    return null;
}

// Helper function to get file content from GitHub
export async function getFileFromGitHub(path) {
    try {
        const response = await octokit.rest.repos.getContent({
            owner: REPO_OWNER,
            repo: REPO_NAME,
            path: path,
            ref: BRANCH,
        });

        if (response.data.type === 'file') {
            return {
                content: Buffer.from(response.data.content, 'base64').toString('utf-8'),
                sha: response.data.sha,
            };
        }
        return null;
    } catch (error) {
        if (error.status === 404) {
            return null; // File doesn't exist
        }
        throw error;
    }
}

// Helper function to get image file content from GitHub (returns base64)
export async function getImageFromGitHub(path) {
    const image = await getImageStreamFromGitHub(path);
    if (!image) return null;
    const bytes = Buffer.from(await new Response(image.stream).arrayBuffer());
    return { content: bytes.toString('base64'), sha: null };
}

/** Stream raw image bytes for the admin editor so large files do not become oversized JSON responses. */
export async function getImageStreamFromGitHub(path) {
    const token = process.env.GITHUB_TOKEN;
    if (!token) throw new Error('GITHUB_TOKEN is not configured');

    const url = new URL(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`);
    url.searchParams.set('ref', BRANCH);
    const response = await fetch(url, {
        headers: {
            accept: 'application/vnd.github.raw',
            authorization: `Bearer ${token}`,
            'x-github-api-version': '2022-11-28',
        },
    });
    if (response.status === 404) return null;
    if (!response.ok || !response.body) {
        throw new Error(`GitHub image download failed (${response.status})`);
    }

    const extension = path.split('.').pop()?.toLowerCase();
    const contentType = {
        jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    }[extension] || 'application/octet-stream';
    return { stream: response.body, contentType };
}

// Helper function to create/update file in GitHub
export async function updateFileInGitHub(path, content, message, sha = null) {
    const params = {
        owner: REPO_OWNER,
        repo: REPO_NAME,
        path: path,
        message: message,
        content: Buffer.from(content).toString('base64'),
        branch: BRANCH,
    };

    if (sha) {
        params.sha = sha; // Required for updates
    }

    return await octokit.rest.repos.createOrUpdateFileContents(params);
}

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

// Vercel rejects request bodies over 4.5 MB, about 3.3 MB of image once base64-encoded
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const [CARD_VARIANT, ...LARGER_VARIANTS] = WEB_VARIANTS;

// Compute the web/ optimized path for a given image path.
// e.g. "src/assets/origami/my-designs/foo/bar.png" → "src/assets/origami/my-designs/foo/web/bar.webp"
export function getWebpPath(imagePath) {
    return variantPath(imagePath, CARD_VARIANT);
}

// Returns true if the path looks like a full-size image that should have a webp.
export function isOptimizableImage(filePath) {
    // Ignore files already inside web/ directories
    if (filePath.includes('/web/')) return false;
    const dot = filePath.lastIndexOf('.');
    if (dot === -1) return false;
    return IMAGE_EXTS.includes(filePath.substring(dot).toLowerCase());
}

// Generate an optimized WebP buffer from a raw image buffer (same settings as optimize-images.mjs).
// sharp is loaded lazily so endpoints that never call this function don't pay the
// native-module import cost (and don't crash if sharp isn't available).
export async function optimizeImageBuffer(imageBuffer) {
    const sharp = (await import('sharp')).default;
    return sharp(imageBuffer)
        .resize(CARD_VARIANT.width, null, { withoutEnlargement: true, fit: 'inside' })
        .webp({ quality: CARD_VARIANT.quality })
        .toBuffer();
}

/** The id git gives a file's contents, which GitHub reports as the file's sha. */
export function gitBlobSha(buffer) {
    return createHash('sha1').update(`blob ${buffer.length}\0`).update(buffer).digest('hex');
}

// Helper function to upload images to GitHub. Returns null without committing when the file already has these bytes.
export async function uploadImageToGitHub(path, imageBuffer, message) {
    const existing = await getFileFromGitHub(path);
    if (existing?.sha === gitBlobSha(imageBuffer)) return null;
    const params = {
        owner: REPO_OWNER,
        repo: REPO_NAME,
        path: path,
        message: message,
        content: imageBuffer.toString('base64'),
        branch: BRANCH,
    };
    if (existing?.sha) params.sha = existing.sha;
    return await octokit.rest.repos.createOrUpdateFileContents(params);
}

// Helper function to delete file from GitHub
export async function deleteFileFromGitHub(path, message) {
    const file = await getFileFromGitHub(path);
    if (!file) {
        throw new Error('File not found');
    }

    return await octokit.rest.repos.deleteFile({
        owner: REPO_OWNER,
        repo: REPO_NAME,
        path: path,
        message: message,
        sha: file.sha,
        branch: BRANCH,
    });
}

// The larger web/ copies are written by the build (scripts/optimize-images.mjs). Removing them
// whenever the original changes makes the next build write fresh ones instead of keeping stale copies.
export async function deleteLargerWebCopies(imagePath, message) {
    for (const variant of LARGER_VARIANTS) {
        const path = variantPath(imagePath, variant);
        if (await getFileFromGitHub(path)) await deleteFileFromGitHub(path, message);
    }
}

// Generate origami structure
export function generateOrigamiStructure(category, slug, title, description, date, designer) {
    if (!ORIGAMI_CATEGORIES.has(category) || !SLUG_RE.test(slug)) {
        throw new Error('Invalid origami category or slug');
    }
    const basePath = `src/assets/origami/${category}/${slug}`;

    const infoMd = `---
title: ${yamlScalar(title)}
date: ${yamlScalar(date)}${description ? `
description: ${yamlScalar(description)}` : ''}${designer ? `
designer: ${yamlScalar(designer)}` : ''}
---
`;

    // Create index.ts content matching existing structure
    const tagValue = category === 'my-designs' ? 'my-design' : 'other-design';
    const indexTs = `import { OrigamiProps } from '../../../../types';
import { attributes, body } from './info.md?parsed';

// Optimized web images (from scripts/optimize-images.mjs)
const webImages = Object.values(import.meta.glob('./web/*.webp', { eager: true, import: 'default' }))
    .filter((url: unknown) => !(url as string).includes('pattern'))
    .sort((a, b) => (a as string).localeCompare(b as string)) as string[];
const fullImages = Object.values(import.meta.glob('./*.{png,jpg,jpeg,webp}', { eager: true, import: 'default' }))
    .filter((url: unknown) => !(url as string).includes('pattern'))
    .sort((a, b) => (a as string).localeCompare(b as string)) as string[];
const modelImages = webImages.length > 0 ? webImages : fullImages;
const modelImagesFull = fullImages;

const webCP = Object.values(import.meta.glob('./web/*pattern*.webp', { eager: true, import: 'default' }));
const fullCP = Object.values(import.meta.glob('./*pattern*.{png,jpg,jpeg,webp}', { eager: true, import: 'default' }));
const creasePattern = (webCP[0] || fullCP[0]) as string | undefined;
const creasePatternFull = fullCP[0] as string | undefined;


export default {
    title: attributes.title,
    description: attributes.description,
    writeup: body.trim() || undefined,
    date: attributes.date,
    startDate: attributes.date,
    designer: attributes.designer,
    modelImages,
    modelImagesFull,
    creasePattern,
    creasePatternFull,
    keywords: ['origami', 'paper art', attributes.title?.toLowerCase().replace(/\\s+/g, '-')].filter(Boolean),
    tags: ['origami', '${tagValue}']
} as OrigamiProps;
`;

    return {
        infoPath: `${basePath}/info.md`,
        indexPath: `${basePath}/index.ts`,
        infoContent: infoMd,
        indexContent: indexTs,
        basePath,
    };
}

// Generate project structure
export function generateProjectStructure(slug, title, description, technologies, githubUrl, liveUrl, summary, startDate, endDate, tags, keywords, SEOdescription) {
    const basePath = `src/assets/projects/${slug}`;

    // Use provided dates or default to current date
    const projectStartDate = startDate || new Date().toISOString().split('T')[0];
    const projectEndDate = endDate || new Date().toISOString().split('T')[0];

    // Merge technologies with tags for a comprehensive list
    const allTags = [...(technologies || []), ...(tags || [])];
    const allKeywords = [...(technologies || []), ...(keywords || []), title.toLowerCase(), 'project'];

    // Create description.md content with frontmatter (similar to be-square)
    if (!SLUG_RE.test(slug)) {
        throw new Error('Invalid project slug');
    }

    const descriptionMd = `---
title: ${yamlScalar(title)}
summary: ${yamlScalar(summary)}
SEOdescription: ${yamlScalar(SEOdescription || summary)}
keywords:
${yamlList(allKeywords)}
technologies:
${yamlList(technologies || [])}${githubUrl ? `
githubUrl: ${yamlScalar(githubUrl)}` : ''}${liveUrl ? `
liveUrl: ${yamlScalar(liveUrl)}` : ''}
startDate: ${yamlScalar(projectStartDate)}
endDate: ${yamlScalar(projectEndDate)}
tags:
${yamlList(allTags.map(tag => String(tag).toLowerCase()))}
---

${description}
`;

    // Create index.ts content matching existing project structure
    const indexTs = `import { ProjectProps } from '../../../types';
import { attributes, body } from './description.md?parsed';


const webImages = Object.entries(import.meta.glob('./images/web/*.webp', { eager: true, import: 'default' }))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url) as string[];
const fullImages = Object.entries(import.meta.glob('./images/*.{png,jpg,jpeg}', { eager: true, import: 'default' }))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url) as string[];
const sortedImages = webImages.length > 0 ? webImages : fullImages;



export default {
    ...attributes as object,
    description: body,
    images: sortedImages,
    imagesFull: fullImages,
} as ProjectProps;
`;

    return {
        descriptionPath: `${basePath}/description.md`,
        indexPath: `${basePath}/index.ts`,
        descriptionContent: descriptionMd,
        indexContent: indexTs,
        basePath,
    };
}
