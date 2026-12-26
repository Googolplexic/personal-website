import { get, list, put } from '@vercel/blob';
import { Redis } from '@upstash/redis';
import { isSameOrigin, requireAdmin } from './auth-utils.js';

const redis = Redis.fromEnv();
const PATH_RE = /^\/(?:|portfolio(?:\/[a-z0-9-]+)?|origami(?:\/[a-z0-9-]+)?)$/;
const COUNTS_PREFIX = 'site-telemetry:counts:';
const RETENTION_SECONDS = 45 * 24 * 60 * 60;
const MAX_HISTORY_DAYS = 365;
const REDIS_HISTORY_DAYS = 45;
const LAST_SYNC_KEY = 'site-telemetry:last-synced-day';
const SNAPSHOT_PREFIX = 'site-telemetry/days/';

function addDays(dateString, amount) {
    const date = new Date(`${dateString}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + amount);
    return date.toISOString().slice(0, 10);
}

async function snapshotDay(day) {
    const counts = await redis.hgetall(`${COUNTS_PREFIX}${day}`);
    await put(`${SNAPSHOT_PREFIX}${day}.json`, JSON.stringify({ date: day, counts }), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        ttlDays: 365,
    });
}

async function syncDailySnapshots() {
    const yesterday = addDays(new Date().toISOString().slice(0, 10), -1);
    const lastSynced = await redis.get(LAST_SYNC_KEY);
    let day = typeof lastSynced === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastSynced)
        ? addDays(lastSynced, 1)
        : yesterday;
    let synced = 0;
    while (day <= yesterday) {
        await snapshotDay(day);
        synced += 1;
        await redis.set(LAST_SYNC_KEY, day);
        day = addDays(day, 1);
    }
    return { syncedDays: synced, through: yesterday };
}

function normalizeSource(value) {
    if (typeof value !== 'string' || value.length > 253) return null;
    if (value === 'direct') return value;
    if (value.startsWith('internal:')) {
        const path = value.slice('internal:'.length);
        return PATH_RE.test(path) ? `internal:${path}` : null;
    }
    if (value.startsWith('external:')) value = value.slice('external:'.length);
    const host = value.toLowerCase().replace(/^www\./, '');
    if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) return null;
    if (!host.includes('.') || host === 'localhost') return null;
    return `external:${host}`;
}

function normalizeSearchTerm(value) {
    if (typeof value !== 'string') return null;
    const term = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
    if (term.length < 1 || term.length > 64 || /@|https?:|www\.|(?:\d[\s-]*){7,}/i.test(term)) return null;
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\s'’#+.-]*$/u.test(term)) return null;
    return term;
}

function validateEvent(body) {
    if (!body || typeof body !== 'object' || typeof body.path !== 'string' || !PATH_RE.test(body.path)) return null;
    if (body.type === 'page_view') {
        const source = normalizeSource(body.source);
        return source ? { type: body.type, path: body.path, source } : null;
    }
    if (body.type === 'share' && ['native', 'copy'].includes(body.method)) {
        return { type: body.type, path: body.path, method: body.method };
    }
    if (body.type === 'gallery_view') return { type: body.type, path: body.path };
    if (body.type === 'site_search') {
        const term = normalizeSearchTerm(body.term);
        const surface = body.surface === undefined ? 'gallery' : body.surface;
        return term && ['navbar', 'gallery'].includes(surface) ? { type: body.type, path: body.path, term, surface } : null;
    }
    return null;
}

function fieldsForEvent(event) {
    if (event.type === 'page_view') return [
        `page|${event.path}`,
        `source|${event.path}|${event.source}`,
    ];
    if (event.type === 'share') return [`share|${event.path}|${event.method}`];
    if (event.type === 'gallery_view') return [`gallery|${event.path}`];
    return [`search|${event.surface}|${event.term}`];
}

async function recordEvent(event) {
    const day = new Date().toISOString().slice(0, 10);
    const key = `${COUNTS_PREFIX}${day}`;
    const pipeline = redis.pipeline();
    for (const field of fieldsForEvent(event)) pipeline.hincrby(key, field, 1);
    pipeline.expire(key, RETENTION_SECONDS);
    await pipeline.exec();
}

function increment(target, key, count) {
    target[key] = (target[key] || 0) + Number(count || 0);
}

function topEntries(map, minimumCount = 1) {
    return Object.entries(map)
        .filter(([, count]) => count >= minimumCount)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, 20);
}

function datesBetween(startDay, endDay) {
    const dates = [];
    for (let date = new Date(`${startDay}T00:00:00.000Z`); date <= new Date(`${endDay}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + 1)) {
        dates.push(date.toISOString().slice(0, 10));
    }
    return dates;
}

async function listSnapshots() {
    const blobs = [];
    let cursor;
    do {
        const page = await list({ prefix: SNAPSHOT_PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) });
        blobs.push(...page.blobs);
        cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return blobs;
}

async function readSnapshot(pathname) {
    const result = await get(pathname, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return {};
    const snapshot = JSON.parse(await new Response(result.stream).text());
    return snapshot?.counts && typeof snapshot.counts === 'object' && !Array.isArray(snapshot.counts)
        ? snapshot.counts
        : {};
}

async function readDailyCounts(dates) {
    const today = new Date().toISOString().slice(0, 10);
    const earliestRedisDay = addDays(today, -(REDIS_HISTORY_DAYS - 1));
    const recentDates = dates.filter((day) => day >= earliestRedisDay);
    const historicalDates = new Set(dates.filter((day) => day < earliestRedisDay));
    const countsByDay = new Map();

    const recentCounts = await Promise.all(recentDates.map((day) => redis.hgetall(`${COUNTS_PREFIX}${day}`)));
    recentDates.forEach((day, index) => countsByDay.set(day, recentCounts[index] || {}));

    if (historicalDates.size) {
        const snapshots = await listSnapshots();
        const snapshotsByDay = new Map();
        for (const blob of snapshots) {
            const match = blob.pathname.match(/^site-telemetry\/days\/(\d{4}-\d{2}-\d{2})\.json$/);
            if (match && historicalDates.has(match[1])) snapshotsByDay.set(match[1], blob.pathname);
        }

        const historicalSnapshots = [...snapshotsByDay.entries()];
        const batchSize = 32;
        for (let index = 0; index < historicalSnapshots.length; index += batchSize) {
            const batch = historicalSnapshots.slice(index, index + batchSize);
            const counts = await Promise.all(batch.map(([, pathname]) => readSnapshot(pathname)));
            batch.forEach(([day], batchIndex) => countsByDay.set(day, counts[batchIndex]));
        }
    }

    return dates.map((day) => countsByDay.get(day) || {});
}

async function readMetrics(startDay, endDay) {
    const totals = { pageViews: 0, shares: 0, galleryViews: 0, searches: 0 };
    const pages = {};
    const sources = {};
    const shares = {};
    const galleryViews = {};
    const searchTerms = {};
    const searchSurfaces = {};
    const days = [];
    const asOf = endDay;

    const dates = datesBetween(startDay, endDay);
    const dailyCounts = await readDailyCounts(dates);
    for (const [index, counts] of dailyCounts.entries()) {
        const day = dates[index];
        if (!counts || Object.keys(counts).length === 0) {
            days.push({ date: day, pageViews: 0, shares: 0, galleryViews: 0, searches: 0 });
            continue;
        }
        let pageViews = 0;
        let dayShares = 0;
        let dayGalleryViews = 0;
        let daySearches = 0;
        for (const [field, count] of Object.entries(counts)) {
            const [kind, ...parts] = field.split('|');
            if (kind === 'page') {
                increment(pages, parts[0], count);
                pageViews += Number(count);
            } else if (kind === 'source') {
                increment(sources, `${parts[0]} ← ${parts.slice(1).join('|')}`, count);
            } else if (kind === 'share') {
                increment(shares, `${parts[0]} (${parts[1]})`, count);
                dayShares += Number(count);
            } else if (kind === 'gallery') {
                increment(galleryViews, parts[0], count);
                dayGalleryViews += Number(count);
            } else if (kind === 'search') {
                const isSuffixed = parts.length >= 2 && (parts[0] === 'navbar' || parts[0] === 'gallery');
                const surface = isSuffixed ? parts[0] : 'gallery';
                const term = (isSuffixed ? parts.slice(1) : parts).join('|');
                if (term) {
                    increment(searchTerms, term, count);
                    increment(searchSurfaces, surface, count);
                    daySearches += Number(count);
                }
            }
        }
        totals.pageViews += pageViews;
        totals.shares += dayShares;
        totals.galleryViews += dayGalleryViews;
        totals.searches += daySearches;
        days.push({ date: day, pageViews, shares: dayShares, galleryViews: dayGalleryViews, searches: daySearches });
    }

    return {
        periodDays: dates.length,
        asOf,
        totals,
        pages: topEntries(pages),
        sources: topEntries(sources),
        shares: topEntries(shares),
        galleryViews: topEntries(galleryViews),
        searchTerms: topEntries(searchTerms),
        searchSurfaces: topEntries(searchSurfaces),
        days,
    };
}

function isUtcDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET' && req.query?.sync === '1') {
        const secret = process.env.CRON_SECRET;
        if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        try {
            return res.status(200).json(await syncDailySnapshots());
        } catch (error) {
            console.error('Daily telemetry snapshot failed:', error instanceof Error ? error.name : 'unknown error');
            return res.status(503).json({ error: 'Daily telemetry snapshot failed' });
        }
    }

    if (req.method === 'POST') {
        if (!req.headers.origin || !isSameOrigin(req)) {
            return res.status(403).json({ error: 'Same-origin requests only' });
        }
        const event = validateEvent(req.body);
        if (!event) return res.status(400).json({ error: 'Invalid telemetry event' });
        try {
            await recordEvent(event);
            return res.status(204).end();
        } catch (error) {
            console.error('Telemetry counter update failed:', error instanceof Error ? error.name : 'unknown error');
            return res.status(503).json({ error: 'Telemetry is temporarily unavailable' });
        }
    }

    if (req.method === 'GET') {
        if (!requireAdmin(req, res)) return;
        const today = new Date().toISOString().slice(0, 10);
        let startDay = req.query?.from;
        let endDay = req.query?.to;
        if (startDay === undefined && endDay === undefined && req.query?.days !== undefined) {
            const legacyDays = Number(req.query.days);
            if (![7, 30, 90, MAX_HISTORY_DAYS].includes(legacyDays)) return res.status(400).json({ error: 'days must be 7, 30, 90, or 365' });
            startDay = addDays(today, -(legacyDays - 1));
            endDay = today;
        }
        if (!isUtcDay(startDay) || !isUtcDay(endDay) || startDay > endDay) {
            return res.status(400).json({ error: 'from and to must be valid UTC dates in ascending order' });
        }
        const earliestDay = addDays(today, -(MAX_HISTORY_DAYS - 1));
        const periodDays = Math.round((Date.parse(`${endDay}T00:00:00.000Z`) - Date.parse(`${startDay}T00:00:00.000Z`)) / 86400000) + 1;
        if (startDay < earliestDay || endDay > today || periodDays > MAX_HISTORY_DAYS) {
            return res.status(400).json({ error: 'date range must be within the most recent 365 UTC days' });
        }
        try {
            return res.status(200).json(await readMetrics(startDay, endDay));
        } catch (error) {
            console.error('Telemetry metrics read failed:', error instanceof Error ? error.name : 'unknown error');
            return res.status(503).json({ error: 'Telemetry metrics are temporarily unavailable' });
        }
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
}
