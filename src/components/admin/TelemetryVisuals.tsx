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

export type ActivityMetric = 'pageViews' | 'shares' | 'galleryViews' | 'searches';

const metricLabels: Record<ActivityMetric, string> = {
    pageViews: 'page views',
    shares: 'shares',
    galleryViews: 'gallery opens',
    searches: 'site searches',
};

function niceStep(value: number) {
    const magnitude = 10 ** Math.floor(Math.log10(value));
    const scaled = value / magnitude;
    return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * magnitude;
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

export function DailyActivityChart({ days, metric }: { days: DayMetrics[]; metric: ActivityMetric }) {
    const chartDays = [...days].sort((a, b) => a.date.localeCompare(b.date));
    const maxValue = Math.max(0, ...chartDays.map((day) => day[metric]));
    const step = maxValue <= 4 ? 1 : niceStep(maxValue / 4);
    const scaleMax = step * 4;
    const plot = { left: 46, right: 944, top: 16, bottom: 206 };
    const plotWidth = plot.right - plot.left;
    const plotHeight = plot.bottom - plot.top;
    const slotWidth = chartDays.length ? plotWidth / chartDays.length : plotWidth;
    const labelEvery = chartDays.length <= 10 ? 1 : chartDays.length <= 30 ? 5 : chartDays.length <= 90 ? 15 : 30;
    const ticks = Array.from({ length: 5 }, (_, index) => index * step);
    const chartPoints = chartDays.map((day, index) => ({
        day,
        index,
        x: plot.left + ((index + 0.5) * slotWidth),
        y: plot.bottom - ((day[metric] / scaleMax) * plotHeight),
    }));
    const linePath = chartPoints.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');

    return (
        <div className="telemetry-chart-wrap">
            <svg
                className="telemetry-chart"
                viewBox="0 0 960 246"
                role="img"
                aria-label={`Daily ${metricLabels[metric]} for ${chartDays.length} days. Peak ${maxValue}.`}
                preserveAspectRatio="none"
            >
                {ticks.map((tick) => {
                    const y = plot.bottom - (tick / scaleMax) * plotHeight;
                    return (
                        <g key={tick}>
                            <line x1={plot.left} x2={plot.right} y1={y} y2={y} className="telemetry-chart-gridline" />
                            <text x={plot.left - 9} y={y + 3} textAnchor="end" className="telemetry-chart-y-label">{tick}</text>
                        </g>
                    );
                })}
                <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} className="telemetry-chart-baseline" />
                {maxValue > 0 && chartPoints.length > 1 && <path d={linePath} className="telemetry-chart-line" />}
                {chartPoints.map(({ day, index, x, y }) => {
                    const value = day[metric];
                    const lastIndex = chartDays.length - 1;
                    const showLabel = index === 0 || (index % labelEvery === 0 && lastIndex - index >= Math.ceil(labelEvery / 2)) || index === lastIndex;
                    return (
                        <g key={day.date}>
                            <rect
                                x={plot.left + (index * slotWidth)}
                                y={plot.top}
                                width={Math.max(slotWidth, 1)}
                                height={plotHeight}
                                className="telemetry-chart-hit-area"
                            >
                                <title>{day.date}: {value} {metricLabels[metric]}</title>
                            </rect>
                            {value > 0 && (
                                <circle cx={x} cy={y} r={chartDays.length > 90 ? 2.5 : 3.5} className="telemetry-chart-point">
                                    <title>{day.date}: {value} {metricLabels[metric]}</title>
                                </circle>
                            )}
                            {showLabel && (
                                <text x={x} y="228" textAnchor="middle" className="telemetry-chart-x-label">
                                    {day.date.slice(5).replace('-', '/')}
                                </text>
                            )}
                        </g>
                    );
                })}
                {maxValue === 0 && <text x={(plot.left + plot.right) / 2} y="110" textAnchor="middle" className="telemetry-chart-no-data">No {metricLabels[metric]} in this range</text>}
            </svg>
        </div>
    );
}

export function MetricList({ title, entries, empty, note, query = '' }: { title: string; entries: MetricEntry[]; empty: string; note?: string; query?: string }) {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const visibleEntries = normalizedQuery
        ? entries.filter((entry) => entry.label.toLocaleLowerCase().includes(normalizedQuery))
        : entries;

    return (
        <section className="telemetry-card telemetry-breakdown" aria-label={title}>
            <div className="telemetry-section-heading">
                <div>
                    <h3>{title}</h3>
                    {note && <p>{note}</p>}
                </div>
                <span className="telemetry-item-count" aria-label={`${visibleEntries.length} entries`}>{visibleEntries.length}</span>
            </div>
            {visibleEntries.length ? (
                <ol>
                    {visibleEntries.map((entry) => (
                        <li key={entry.label}>
                            <span title={entry.label}>{entry.label}</span>
                            <strong>{entry.count.toLocaleString()}</strong>
                        </li>
                    ))}
                </ol>
            ) : <p className="telemetry-empty">{entries.length && normalizedQuery ? 'No details match that filter.' : empty}</p>}
        </section>
    );
}
