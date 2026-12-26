# Website telemetry

The site records its own aggregate counts in Upstash Redis and snapshots one day at a time to the connected private Vercel Blob store. **Admin → Telemetry** shows presets for 7, 30, and 45 days, plus a custom UTC date range within the 45-day Redis retention window. The dashboard can chart each event type and filter its detail lists. It records page views, successful shares, gallery opens, and how each page was opened: from another site page, directly, or from an external referrer hostname. It also counts stable on-site search terms after a two-second pause from the navbar command menu and the gallery filters. Obvious email addresses, URLs, and long numeric strings are omitted; the dashboard only displays terms used at least three times. It stores aggregate counts only, with no visitor IDs, IP addresses, full referrer URLs, or timestamps more precise than a day. The `/admin` page is excluded.

Events update counters in Redis; they do not write to Blob. The admin dashboard reads these counters directly. A Vercel Hobby schedule snapshots the prior UTC day once daily at 08:15 UTC, normally using one Blob write for that day. If a schedule is missed, its next run catches up. Blob snapshots expire after 365 days. Upstash's free tier currently includes 500,000 commands per month and 250 MB. Vercel Hobby supports a schedule once per day. Existing Vercel Web Analytics remains enabled for page views and referrers, with its own Hobby allowance.

## Exclude your own visits

Opening `/admin` automatically opts that browser out, so your later public page views are excluded too. The setting is saved in that browser. You can also use `?telemetry=off`; the query parameter is removed immediately. It excludes first-party events, Vercel page views, and Speed Insights for that browser. To turn telemetry back on, visit `?telemetry=on`.

Connect a free Upstash Redis database to the Vercel project, add a `CRON_SECRET` environment variable, and deploy to enable collection and daily snapshots. Search Console query data is separate and cannot be inferred from visitor referrers.
