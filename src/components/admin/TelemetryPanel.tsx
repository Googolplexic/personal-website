import { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../../config/api';
import { DailyPageViews, MetricList, SummaryCard } from './TelemetryVisuals';

interface MetricEntry {
    label: string;
    count: number;
}

interface DayMetrics {
    date: string;
    pageViews: number;
    shares: number;
    galleryViews: number;
    searches: number;
}

interface Metrics {
    periodDays: number;
    asOf: string;
    totals: { pageViews: number; shares: number; galleryViews: number; searches: number };
    pages: MetricEntry[];
    sources: MetricEntry[];
    shares: MetricEntry[];
    galleryViews: MetricEntry[];
    searchTerms: MetricEntry[];
    days: DayMetrics[];
}

async function fetchMetrics(days: number): Promise<Metrics> {
    const response = await fetch(apiUrl(`/telemetry?days=${days}`), { credentials: 'include' });
    if (!response.ok) {
        if (response.status === 401) throw new Error('Your admin session expired. Sign in again to view telemetry.');
        if (response.status === 503) throw new Error('Telemetry storage is unavailable. Check the Redis connection and try again.');
        throw new Error('Could not load telemetry. Try refreshing the section.');
    }
    return await response.json() as Metrics;
}

export function TelemetryPanel() {
    const [rangeDays, setRangeDays] = useState<7 | 30>(30);
    const [metrics, setMetrics] = useState<Metrics | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshToken, setRefreshToken] = useState(0);
    const latestRequest = useRef(0);

    useEffect(() => {
        let cancelled = false;
        const requestId = ++latestRequest.current;
        fetchMetrics(rangeDays).then((data) => {
            if (!cancelled && requestId === latestRequest.current) setMetrics(data);
        }).catch((loadError: unknown) => {
            if (!cancelled && requestId === latestRequest.current) setError(loadError instanceof Error ? loadError.message : 'Could not load telemetry.');
        }).finally(() => {
            if (!cancelled && requestId === latestRequest.current) setLoading(false);
        });
        return () => { cancelled = true; };
    }, [rangeDays, refreshToken]);

    const changeRange = (days: 7 | 30) => {
        if (days === rangeDays) return;
        setRangeDays(days);
        setError('');
        setLoading(true);
    };

    const refresh = () => {
        setError('');
        setLoading(true);
        setRefreshToken((token) => token + 1);
    };

    return (
        <section className="telemetry-dashboard" aria-labelledby="telemetry-heading">
            <header className="telemetry-header">
                <div>
                    <p className="gallery-overline mb-2">Site activity</p>
                    <h2 id="telemetry-heading" className="telemetry-title">Telemetry</h2>
                    <p className="telemetry-description">Aggregate views, sharing, gallery activity and on-site searches.</p>
                </div>
                <div className="telemetry-actions">
                    <div className="telemetry-range" role="group" aria-label="Telemetry date range">
                        {[7, 30].map((days) => (
                            <button
                                key={days}
                                type="button"
                                aria-pressed={rangeDays === days}
                                className="telemetry-range-button"
                                onClick={() => changeRange(days as 7 | 30)}
                            >
                                {days} days
                            </button>
                        ))}
                    </div>
                    <button type="button" className="admin-link telemetry-refresh" onClick={refresh} disabled={loading}>
                        {loading ? 'Refreshing' : 'Refresh'}
                    </button>
                </div>
            </header>

            {error ? (
                <div className="telemetry-message" role="alert">
                    <p>{error}</p>
                    <button type="button" className="admin-link" onClick={refresh} disabled={loading}>
                        Try again
                    </button>
                </div>
            ) : loading && !metrics ? (
                <div className="telemetry-loading" role="status">Loading telemetry…</div>
            ) : metrics ? (
                <>
                    <div className="telemetry-summary" aria-label={`Summary for the last ${rangeDays} days`}>
                        <SummaryCard label="Page views" value={metrics.totals.pageViews} note="Public page opens" />
                        <SummaryCard label="Shares" value={metrics.totals.shares} note="Completed or copied links" />
                        <SummaryCard label="Gallery opens" value={metrics.totals.galleryViews} note="Images opened in lightbox" />
                        <SummaryCard label="Site searches" value={metrics.totals.searches} note="Searches held for 2 seconds" />
                    </div>

                    <section className="telemetry-card telemetry-trend" aria-labelledby="telemetry-trend-heading">
                        <div className="telemetry-section-heading">
                            <div>
                                <h3 id="telemetry-trend-heading">Page views over time</h3>
                                <p>Daily totals · UTC</p>
                            </div>
                            <span className="telemetry-period">Last {rangeDays} days</span>
                        </div>
                        <DailyPageViews days={metrics.days} periodDays={rangeDays} />
                    </section>

                    <div className="telemetry-breakdowns">
                        <MetricList title="Popular pages" entries={metrics.pages} empty="No page views in this period." />
                        <MetricList title="How pages were opened" entries={metrics.sources} empty="No source data in this period." />
                        <MetricList title="On-site searches" entries={metrics.searchTerms} empty="Search terms appear here after 3 uses." note="Common terms only; obvious emails and URLs are filtered." />
                        <MetricList title="Shared pages" entries={metrics.shares} empty="No shares in this period." />
                        <MetricList title="Gallery activity" entries={metrics.galleryViews} empty="No gallery opens in this period." />
                    </div>

                    <section className="telemetry-card telemetry-daily" aria-labelledby="telemetry-daily-heading">
                        <div className="telemetry-section-heading">
                            <div>
                                <h3 id="telemetry-daily-heading">Daily activity</h3>
                                <p>Counts through {metrics.asOf} UTC · today is still in progress</p>
                            </div>
                        </div>
                        <div className="telemetry-table-wrap">
                            <table className="telemetry-table">
                                <caption className="sr-only">Daily page views, shares, gallery opens and site searches</caption>
                                <thead>
                                    <tr><th scope="col">Date</th><th scope="col">Views</th><th scope="col">Shares</th><th scope="col">Gallery</th><th scope="col">Searches</th></tr>
                                </thead>
                                <tbody>
                                    {[...metrics.days].reverse().map((day) => (
                                        <tr key={day.date}>
                                            <th scope="row">{day.date}</th>
                                            <td>{day.pageViews}</td><td>{day.shares}</td><td>{day.galleryViews}</td><td>{day.searches}</td>
                                        </tr>
                                    ))}
                                    {metrics.days.length === 0 && <tr><td colSpan={5} className="telemetry-empty-cell">No telemetry recorded in this period.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </section>
                    <p className="telemetry-privacy-note">Daily aggregates only. No visitor IDs or IP addresses are stored. Opening the admin page disables telemetry in this browser, including your later public page visits. Add <code>?telemetry=on</code> to a URL to opt back in on this browser.</p>
                </>
            ) : null}
        </section>
    );
}
