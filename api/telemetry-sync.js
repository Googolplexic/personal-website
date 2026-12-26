import { get, put } from '@vercel/blob';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();
const COUNTS_PREFIX = 'site-telemetry:counts:';
const LAST_SYNC_KEY = 'site-telemetry:last-synced-day';

function addDays(dateString, amount) {
    const date = new Date(`${dateString}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + amount);
    return date.toISOString().slice(0, 10);
}

async function snapshotDay(day) {
    const counts = await redis.hgetall(`${COUNTS_PREFIX}${day}`);
    await put(`site-telemetry/days/${day}.json`, JSON.stringify({ date: day, counts }), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: true,
        ttlDays: 365,
    });
}

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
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
        return res.status(200).json({ syncedDays: synced, through: yesterday });
    } catch (error) {
        console.error('Daily telemetry snapshot failed:', error instanceof Error ? error.name : 'unknown error');
        return res.status(503).json({ error: 'Daily telemetry snapshot failed' });
    }
}
