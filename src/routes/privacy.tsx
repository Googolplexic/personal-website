import type { Route } from './+types/privacy';
import { BASE_URL, seoMeta } from '../utils/seo';

const DESCRIPTION = 'Learn what information Coleman Lai’s website collects, how it is used, and how to opt out of analytics.';

export const meta: Route.MetaFunction = () => seoMeta({
    title: 'Privacy | Coleman Lai',
    description: DESCRIPTION,
    pathname: '/privacy',
    breadcrumbs: [
        { name: 'Home', url: BASE_URL },
        { name: 'Privacy', url: `${BASE_URL}/privacy` },
    ],
});

export default function PrivacyRoute() {
    return (
        <main className="page-grid pt-32 pb-20">
            <article className="col-span-full md:col-start-2 md:col-span-10 lg:col-start-3 lg:col-span-8">
                <p className="mb-3 font-body text-xs uppercase tracking-[0.18em] text-gold">Coleman Lai · Website information</p>
                <h1 className="m-0 font-heading text-4xl font-normal tracking-tight text-ink md:text-5xl">Privacy</h1>
                <p className="mt-4 font-body text-sm text-ink-faint">Last updated: December 26, 2026</p>

                <div className="markdown-content mt-10">
                    <p>This site uses limited analytics to understand which pages and features are useful. The first-party telemetry is not intended to identify individual visitors and does not store visitor IDs or IP addresses. I'm just interested to see how people navigate my site, and the data isn't used anywhere except just for my own curiosity!</p>

                    <h2>What this site counts</h2>
                    <p>First-party telemetry records daily aggregate counts of public page views, successful shares, gallery image opens, and searches typed into the navbar or gallery filters. For page visits, it records whether the visit came from another page on this site, was direct, or came from an external site. External referrals are reduced to the referring hostname; full URLs and query strings are not stored.</p>
                    <p>Search terms are normalized and counted by term and search surface. Terms containing email-like text, URLs, or long numeric strings are rejected. Please avoid entering personal or sensitive information into site searches.</p>

                    <h2>How it is stored</h2>
                    <p>Telemetry is stored as daily aggregate counters in Redis. A daily snapshot is kept in private Blob storage for up to 365 days; recent Redis counters expire after 45 days. This telemetry does not add visitor IDs or IP addresses to its records, and it does not store individual event timestamps.</p>
                    <p>The site also uses Vercel Analytics and Speed Insights for aggregate page and performance measurements. These services are provided by Vercel and are subject to <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Vercel’s privacy policy</a>.</p>

                    <h2>Your choices</h2>
                    <p>You can add <code>?telemetry=off</code> to any page to opt out for that browser, or <code>?telemetry=on</code> to opt back in. The setting is saved in that browser’s local storage, and the query parameter is removed from the address bar.</p>
                    <p>Browser extensions and network settings may block analytics requests. If they do, the site remains usable and the blocked activity is not counted.</p>

                    <h2>Contact</h2>
                    <p>For questions about this notice or the site’s telemetry, contact <a href="mailto:coleman@colemanlai.com">me</a> (Coleman Lai).</p>
                </div>
            </article>
        </main>
    );
}
