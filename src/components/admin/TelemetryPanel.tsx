import { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../../config/api';
import { DailyActivityChart, MetricList, SummaryCard, type ActivityMetric } from './TelemetryVisuals';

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
    searchSurfaces: MetricEntry[];
    days: DayMetrics[];
}

type Preset = 7 | 30 | 90 | 'all' | 'custom';
const MAX_HISTORY_DAYS = 365;

const metricOptions: { value: ActivityMetric; label: string }[] = [
    { value: 'pageViews', label: 'Page views' },
    { value: 'shares', label: 'Shares' },
    { value: 'galleryViews', label: 'Gallery opens' },
    { value: 'searches', label: 'Site searches' },
];

function utcToday() {
    return new Date().toISOString().slice(0, 10);
}

function utcDaysAgo(days: number) {
    const date = new Date(`${utcToday()}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
}

async function fetchMetrics(from: string, to: string): Promise<Metrics> {
    const query = new URLSearchParams({ from, to });
    const response = await fetch(apiUrl(`/telemetry?${query}`), { credentials: 'include' });
    if (!response.ok) {
        if (response.status === 401) throw new Error('Your admin session expired. Sign in again to view telemetry.');
        if (response.status === 503) throw new Error('Telemetry storage is unavailable. Check the Redis connection and try again.');
        throw new Error('Could not load telemetry. Try refreshing the section.');
    }
    return await response.json() as Metrics;
}

export function TelemetryPanel() {
    const [preset, setPreset] = useState<Preset>(30);
    const [from, setFrom] = useState(() => utcDaysAgo(29));
    const [to, setTo] = useState(utcToday);
    const [chartMetric, setChartMetric] = useState<ActivityMetric>('pageViews');
    const [breakdownQuery, setBreakdownQuery] = useState('');
    const [metrics, setMetrics] = useState<Metrics | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshToken, setRefreshToken] = useState(0);
    const latestRequest = useRef(0);
    const today = utcToday();
    const earliest = utcDaysAgo(MAX_HISTORY_DAYS - 1);
    const validRange = from >= earliest && from <= to && to <= today;

    useEffect(() => {
        let cancelled = false;
        const requestId = ++latestRequest.current;
        if (!validRange) return () => { cancelled = true; };
        fetchMetrics(from, to).then((data) => {
            if (!cancelled && requestId === latestRequest.current) setMetrics(data);
        }).catch((loadError: unknown) => {
            if (!cancelled && requestId === latestRequest.current) setError(loadError instanceof Error ? loadError.message : 'Could not load telemetry.');
        }).finally(() => {
            if (!cancelled && requestId === latestRequest.current) setLoading(false);
        });
        return () => { cancelled = true; };
    }, [from, refreshToken, to, validRange]);

    const changeRange = (nextPreset: Exclude<Preset, 'custom'>) => {
        setPreset(nextPreset);
        setTo(today);
        setFrom(utcDaysAgo((nextPreset === 'all' ? MAX_HISTORY_DAYS : nextPreset) - 1));
        setError('');
        setLoading(true);
    };

    const refresh = () => {
        setError('');
        setLoading(true);
        setRefreshToken((token) => token + 1);
    };

    const shownThroughToday = to === today;
    const displayedError = validRange ? error : 'Choose an end date on or after the start date, within the most recent 365 UTC days.';

    return (
        <section className="telemetry-dashboard" aria-labelledby="telemetry-heading">
            <header className="telemetry-header">
                <div>
                    <p className="gallery-overline mb-2">Site activity</p>
                    <h2 id="telemetry-heading" className="telemetry-title">Telemetry</h2>
                    <p className="telemetry-description">A private, aggregate view of how people use the site.</p>
                </div>
                <div className="telemetry-actions">
                    <div className="telemetry-range" role="group" aria-label="Common telemetry date ranges">
                        {[7, 30, 90].map((days) => (
                            <button
                                key={days}
                                type="button"
                                aria-pressed={preset === days}
                                className="telemetry-range-button"
                                onClick={() => changeRange(days as 7 | 30 | 90)}
                            >
                                {days} days
                            </button>
                        ))}
                        <button
                            type="button"
                            aria-pressed={preset === 'all'}
                            className="telemetry-range-button"
                            onClick={() => changeRange('all')}
                        >
                            All time
                        </button>
                    </div>
                    <button type="button" className="admin-link telemetry-refresh" onClick={refresh} disabled={loading}>
                        {loading ? 'Refreshing' : 'Refresh'}
                    </button>
                </div>
            </header>

            <div className="telemetry-controls" aria-label="Telemetry filters">
                <div className="telemetry-custom-range">
                    <label>
                        <span>From</span>
                        <input
                            type="date"
                            value={from}
                            min={earliest}
                            max={today}
                            onChange={(event) => { setPreset('custom'); setFrom(event.target.value); setError(''); setLoading(true); }}
                        />
                    </label>
                    <label>
                        <span>Through</span>
                        <input
                            type="date"
                            value={to}
                            min={earliest}
                            max={today}
                            onChange={(event) => { setPreset('custom'); setTo(event.target.value); setError(''); setLoading(true); }}
                        />
                    </label>
                    <span className="telemetry-range-hint">UTC · up to 365 days</span>
                </div>
                <label className="telemetry-filter-search">
                    <span>Filter details</span>
                    <input
                        type="search"
                        value={breakdownQuery}
                        onChange={(event) => setBreakdownQuery(event.target.value)}
                        placeholder="Page, referrer, or search term"
                    />
                </label>
            </div>

            {displayedError ? (
                <div className="telemetry-message" role="alert">
                    <p>{displayedError}</p>
                    {validRange && <button type="button" className="admin-link" onClick={refresh} disabled={loading}>Try again</button>}
                </div>
            ) : loading && !metrics ? (
                <div className="telemetry-loading" role="status">Loading telemetry…</div>
            ) : metrics ? (
                <>
                    <div className="telemetry-summary" aria-label={`Summary from ${from} through ${to} UTC`}>
                        <SummaryCard label="Page views" value={metrics.totals.pageViews} note="Public page opens" />
                        <SummaryCard label="Shares" value={metrics.totals.shares} note="Completed or copied links" />
                        <SummaryCard label="Gallery opens" value={metrics.totals.galleryViews} note="Images opened in lightbox" />
                        <SummaryCard label="Site searches" value={metrics.totals.searches} note="Searches submitted or paused briefly" />
                    </div>

                    <section className="telemetry-card telemetry-trend" aria-labelledby="telemetry-trend-heading">
                        <div className="telemetry-section-heading telemetry-trend-heading">
                            <div>
                                <h3 id="telemetry-trend-heading">Activity over time</h3>
                                <p>Daily totals, grouped by UTC day</p>
                            </div>
                            <label className="telemetry-chart-select">
                                <span>Show</span>
                                <select value={chartMetric} onChange={(event) => setChartMetric(event.target.value as ActivityMetric)}>
                                    {metricOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                                </select>
                            </label>
                        </div>
                        <DailyActivityChart days={metrics.days} metric={chartMetric} />
                    </section>

                    <div className="telemetry-breakdowns">
                        <MetricList title="Popular pages" entries={metrics.pages} empty="No page views in this period." query={breakdownQuery} />
                        <MetricList title="How pages were opened" entries={metrics.sources} empty="No source data in this period." query={breakdownQuery} />
                        <MetricList title="On-site searches" entries={metrics.searchTerms} empty="No searches in this period." note="Terms appear after their first search; obvious emails and URLs are filtered." query={breakdownQuery} />
                        <MetricList title="Search locations" entries={metrics.searchSurfaces} empty="No searches in this period." query={breakdownQuery} />
                        <MetricList title="Shared pages" entries={metrics.shares} empty="No shares in this period." query={breakdownQuery} />
                        <MetricList title="Gallery activity" entries={metrics.galleryViews} empty="No gallery opens in this period." query={breakdownQuery} />
                    </div>

                    <section className="telemetry-card telemetry-daily" aria-labelledby="telemetry-daily-heading">
                        <div className="telemetry-section-heading">
                            <div>
                                <h3 id="telemetry-daily-heading">Daily activity</h3>
                                <p>Counts through {metrics.asOf} UTC{shownThroughToday ? ' · today is still in progress' : ' · complete UTC days'}</p>
                            </div>
                            <span className="telemetry-period">{metrics.periodDays} {metrics.periodDays === 1 ? 'day' : 'days'}</span>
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
                    <p className="telemetry-privacy-note">Daily aggregates only. No visitor IDs or IP addresses are stored. Historical daily snapshots are available for up to 365 days. Opening the admin page disables telemetry in this browser, including your later public page visits. Add <code>?telemetry=on</code> to a URL to opt back in on this browser.</p>
                </>
            ) : null}
        </section>
    );
}
