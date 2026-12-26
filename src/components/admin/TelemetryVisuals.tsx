interface MetricEntry {
    label: string;
    count: number;
}

interface DayMetrics {
    date: string;
    pageViews: number;
}

export function SummaryCard({ label, value, note }: { label: string; value: number; note: string }) {
    return (
        <div className="telemetry-summary-card">
            <dl>
                <dt>{label}</dt>
                <dd>{value.toLocaleString()}</dd>
            </dl>
            <p>{note}</p>
        </div>
    );
}

export function DailyPageViews({ days, periodDays }: { days: DayMetrics[]; periodDays: number }) {
    const chartDays = [...days].sort((a, b) => a.date.localeCompare(b.date));
    const maxViews = Math.max(1, ...chartDays.map((day) => day.pageViews));
    const labelEvery = periodDays === 7 ? 1 : 5;

    return (
        <div className="telemetry-chart" style={{ gridTemplateColumns: `repeat(${Math.max(1, chartDays.length)}, minmax(0, 1fr))` }} role="img" aria-label={`Daily page views for the last ${periodDays} days. Peak ${maxViews === 1 && chartDays.every((day) => day.pageViews === 0) ? 0 : maxViews} views.`}>
            {chartDays.map((day, index) => {
                const showLabel = index === 0 || index % labelEvery === 0 || index === chartDays.length - 1;
                const height = day.pageViews ? Math.max(3, (day.pageViews / maxViews) * 100) : 0;
                return (
                    <div className="telemetry-chart-column" key={day.date}>
                        <span className="sr-only">{day.date}: {day.pageViews} page views</span>
                        <div className="telemetry-chart-track" aria-hidden="true">
                            <div className="telemetry-chart-bar" style={{ height: `${height}%` }} />
                        </div>
                        <span className="telemetry-chart-label" aria-hidden="true">{showLabel ? day.date.slice(5).replace('-', '/') : ''}</span>
                    </div>
                );
            })}
            {chartDays.length === 0 && <p className="telemetry-chart-empty">No page views in this period.</p>}
        </div>
    );
}

export function MetricList({ title, entries, empty, note }: { title: string; entries: MetricEntry[]; empty: string; note?: string }) {
    return (
        <section className="telemetry-card telemetry-breakdown" aria-label={title}>
            <div className="telemetry-section-heading">
                <div>
                    <h3>{title}</h3>
                    {note && <p>{note}</p>}
                </div>
                <span className="telemetry-item-count">{entries.length}</span>
            </div>
            {entries.length ? (
                <ol>
                    {entries.map((entry) => (
                        <li key={entry.label}>
                            <span title={entry.label}>{entry.label}</span>
                            <strong>{entry.count.toLocaleString()}</strong>
                        </li>
                    ))}
                </ol>
            ) : <p className="telemetry-empty">{empty}</p>}
        </section>
    );
}
