import { useState } from 'react';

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

const metricSingularLabels: Record<ActivityMetric, string> = {
    pageViews: 'page view',
    shares: 'share',
    galleryViews: 'gallery open',
    searches: 'site search',
};

function formatMetricCount(value: number, metric: ActivityMetric) {
    const label = value === 1 ? metricSingularLabels[metric] : metricLabels[metric];
    return `${value.toLocaleString()} ${label}`;
}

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
    const [activeIndex, setActiveIndex] = useState<number | null>(null);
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
    const activePoint = activeIndex !== null && activeIndex < chartPoints.length ? chartPoints[activeIndex] : null;
    const tooltipWidth = 156;
    const tooltipHeight = 40;
    const tooltipX = activePoint
        ? Math.max(plot.left, Math.min(plot.right - tooltipWidth, activePoint.x - tooltipWidth / 2))
        : 0;
    const tooltipY = activePoint
        ? activePoint.y - tooltipHeight - 8 >= plot.top
            ? activePoint.y - tooltipHeight - 8
            : Math.min(plot.bottom - tooltipHeight, activePoint.y + 12)
        : 0;

    return (
        <div className="telemetry-chart-wrap">
            <svg
                className="telemetry-chart"
                viewBox="0 0 960 246"
                role="group"
                tabIndex={chartDays.length ? 0 : undefined}
                aria-label={`Daily ${metricLabels[metric]} for ${chartDays.length} days. Peak ${maxValue}. Focus the chart and use the left and right arrow keys to inspect each day${activePoint ? `. Selected ${activePoint.day.date}: ${formatMetricCount(activePoint.day[metric], metric)}` : ''}.`}
                preserveAspectRatio="none"
                onFocus={() => setActiveIndex((current) => current ?? 0)}
                onBlur={() => setActiveIndex(null)}
                onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    setActiveIndex((current) => {
                        const next = (current ?? 0) + (event.key === 'ArrowRight' ? 1 : -1);
                        return Math.max(0, Math.min(chartPoints.length - 1, next));
                    });
                }}
            >
                <g aria-hidden="true">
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
                                    onPointerEnter={() => setActiveIndex(index)}
                                    onPointerLeave={() => setActiveIndex(null)}
                                >
                                    <title>{day.date}: {formatMetricCount(value, metric)}</title>
                                </rect>
                                {value > 0 && (
                                    <circle cx={x} cy={y} r={chartDays.length > 90 ? 2.5 : 3.5} className="telemetry-chart-point">
                                        <title>{day.date}: {formatMetricCount(value, metric)}</title>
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
                    {activePoint && (
                        <g className="telemetry-chart-tooltip" aria-hidden="true" pointerEvents="none">
                            <rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx="3" />
                            <text x={tooltipX + 10} y={tooltipY + 15} className="telemetry-chart-tooltip-date">{activePoint.day.date}</text>
                            <text x={tooltipX + 10} y={tooltipY + 31} className="telemetry-chart-tooltip-value">
                                {formatMetricCount(activePoint.day[metric], metric)}
                            </text>
                        </g>
                    )}
                    {maxValue === 0 && <text x={(plot.left + plot.right) / 2} y="110" textAnchor="middle" className="telemetry-chart-no-data">No {metricLabels[metric]} in this range</text>}
                </g>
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
