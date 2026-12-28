import React, { useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { HistoryPoint, TimeRange } from '../types/inverter';
import { exportHistoryToCsv, formatShortTime, formatWatts } from '../utils/formatters';

export type SeriesKey = 'pvWatts' | 'batteryWatts' | 'gridWatts' | 'loadWatts' | 'socPercent';

interface SeriesDef {
  key: SeriesKey;
  label: string;
  color: string;
  unit: string;
  axis: 'power' | 'soc';
}

const SERIES_DEFS: SeriesDef[] = [
  { key: 'pvWatts', label: 'Solar PV', color: '#F59E0B', unit: 'W', axis: 'power' },
  { key: 'loadWatts', label: 'Home Load', color: '#06B6D4', unit: 'W', axis: 'power' },
  { key: 'batteryWatts', label: 'Battery', color: '#10B981', unit: 'W', axis: 'power' },
  { key: 'gridWatts', label: 'Grid', color: '#38BDF8', unit: 'W', axis: 'power' },
  { key: 'socPercent', label: 'SOC %', color: '#A78BFA', unit: '%', axis: 'soc' },
];

interface TelemetryChartProps {
  history: Record<TimeRange, HistoryPoint[]>;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
  height?: number;
  title?: string;
  subtitle?: string;
  defaultVisible?: SeriesKey[];
  showExport?: boolean;
}

const VIEW_WIDTH = 980;
const PAD_LEFT = 58;
const PAD_RIGHT = 48;
const PAD_TOP = 18;
const PAD_BOTTOM = 30;

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  history,
  range,
  onRangeChange,
  height = 260,
  title = 'Power & Battery Telemetry',
  subtitle = 'Battery (+ charge / − discharge) · Grid (+ import / − export)',
  defaultVisible = ['pvWatts', 'loadWatts', 'batteryWatts', 'gridWatts', 'socPercent'],
  showExport = true,
}) => {
  const [visible, setVisible] = useState<Set<SeriesKey>>(() => new Set(defaultVisible));
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const points = history[range];
  const innerW = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
  const innerH = height - PAD_TOP - PAD_BOTTOM;

  const toggleSeries = (key: SeriesKey) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const { minPower, maxPower, powerTicks } = useMemo(() => {
    let min = 0;
    let max = 2000;
    const activePowerKeys = SERIES_DEFS.filter((s) => s.axis === 'power' && visible.has(s.key)).map(
      (s) => s.key
    );
    for (const p of points) {
      for (const k of activePowerKeys) {
        const val = p[k];
        if (val < min) min = val;
        if (val > max) max = val;
      }
    }
    const maxNice = Math.ceil((max * 1.1) / 1000) * 1000;
    const minNice = min < 0 ? Math.floor((min * 1.12) / 1000) * 1000 : 0;
    const step = (maxNice - minNice) / 4;
    const ticks: number[] = [];
    for (let i = 0; i <= 4; i++) {
      ticks.push(Math.round(minNice + step * i));
    }
    return { minPower: minNice, maxPower: Math.max(1000, maxNice), powerTicks: ticks };
  }, [points, visible]);

  const xForIndex = (idx: number) => {
    if (points.length <= 1) return PAD_LEFT + innerW / 2;
    return PAD_LEFT + (idx / (points.length - 1)) * innerW;
  };

  const yForPower = (watts: number) => {
    const ratio = (watts - minPower) / (maxPower - minPower || 1);
    return PAD_TOP + innerH - ratio * innerH;
  };

  const yForSoc = (soc: number) => {
    const ratio = Math.max(0, Math.min(100, soc)) / 100;
    return PAD_TOP + innerH - ratio * innerH;
  };

  const zeroY = yForPower(0);

  const buildPath = (def: SeriesDef) => {
    if (points.length < 2) return '';
    return points
      .map((p, idx) => {
        const x = xForIndex(idx).toFixed(1);
        const y = (def.axis === 'soc' ? yForSoc(p[def.key]) : yForPower(p[def.key])).toFixed(1);
        return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');
  };

  const xLabelIndices = useMemo(() => {
    if (points.length === 0) return [];
    const targetCount = 6;
    if (points.length <= targetCount) return points.map((_, i) => i);
    const result: number[] = [];
    for (let i = 0; i < targetCount; i++) {
      result.push(Math.round((i / (targetCount - 1)) * (points.length - 1)));
    }
    return Array.from(new Set(result));
  }, [points]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || points.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const viewX = ((e.clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const ratio = Math.max(0, Math.min(1, (viewX - PAD_LEFT) / innerW));
    const idx = Math.round(ratio * (points.length - 1));
    setHoverIdx(idx);
  };

  const hoveredPoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;
  const hoverX = hoverIdx !== null ? xForIndex(hoverIdx) : 0;

  return (
    <div className="border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111720]">
      {/* Chart Header & Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800/80">
        <div className="min-w-0">
          <h2 className="text-base font-normal text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range Segmented Control */}
          <div
            role="group"
            aria-label="Chart time range"
            className="flex items-center bg-slate-100 p-0.5 dark:bg-slate-800/80"
          >
            {(['live', '1h', '24h'] as TimeRange[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  onRangeChange(r);
                  setHoverIdx(null);
                }}
                className={`whitespace-nowrap shrink-0 px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  range === r
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A2432] dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {r === 'live' ? 'Live' : r}
              </button>
            ))}
          </div>

          {showExport && (
            <button
              type="button"
              disabled={points.length === 0}
              onClick={() => exportHistoryToCsv(points, range)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {/* Series Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-2 dark:border-slate-800/70">
        <div className="flex flex-wrap items-center gap-1.5">
          {SERIES_DEFS.map((def) => {
            const active = visible.has(def.key);
            return (
              <button
                key={def.key}
                type="button"
                onClick={() => toggleSeries(def.key)}
                className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  active
                    ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
                }`}
              >
                <span
                  className="inline-block h-2 w-2 rounded-xs"
                  style={{
                    backgroundColor: active ? def.color : 'transparent',
                    border: `1.5px solid ${def.color}`,
                  }}
                />
                {def.label}
              </button>
            );
          })}
        </div>

        {/* Inline live readout when hovering */}
        <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {hoveredPoint ? (
            <span className="text-slate-800 dark:text-slate-200">
              {formatShortTime(hoveredPoint.timestampMs, range === 'live')}
              {' · '}
              <span className="text-amber-600 dark:text-amber-400">PV {formatWatts(hoveredPoint.pvWatts)}W</span>
              {' · '}
              <span className="text-cyan-600 dark:text-cyan-400">Load {formatWatts(hoveredPoint.loadWatts)}W</span>
              {' · '}
              <span className="text-emerald-600 dark:text-emerald-400">
                Batt {formatWatts(hoveredPoint.batteryWatts, true)}W ({hoveredPoint.socPercent.toFixed(0)}%)
              </span>
              {' · '}
              <span className="text-sky-600 dark:text-sky-400">Grid {formatWatts(hoveredPoint.gridWatts, true)}W</span>
            </span>
          ) : (
            <span>{points.length} samples · Hover chart to inspect values</span>
          )}
        </div>
      </div>

      {/* SVG Plot Area */}
      <div className="relative px-2 py-2 sm:px-3">
        {points.length < 2 ? (
          <div
            className="flex flex-col items-center justify-center text-center"
            style={{ height }}
          >
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Insufficient telemetry samples for {range} range
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Time-series points populate automatically as snapshots arrive from your active adapter.
            </p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
            className="h-auto w-full cursor-crosshair select-none touch-none"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={`${title} line chart showing ${range} range`}
          >
            <defs>
              <linearGradient id="pvAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines & Left Power Axis */}
            {powerTicks.map((tick) => {
              const y = yForPower(tick);
              const isZero = tick === 0;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={VIEW_WIDTH - PAD_RIGHT}
                    y2={y}
                    className={
                      isZero
                        ? 'stroke-slate-300 dark:stroke-slate-600'
                        : 'stroke-slate-100 dark:stroke-slate-800/80'
                    }
                    strokeWidth={isZero ? 1.25 : 1}
                    strokeDasharray={isZero ? 'none' : '3 4'}
                  />
                  <text
                    x={PAD_LEFT - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 font-mono text-[10px] tabular-nums dark:fill-slate-400"
                  >
                    {tick === 0 ? '0 W' : `${(tick / 1000).toFixed(1)}k`}
                  </text>
                </g>
              );
            })}

            {/* Right Secondary Axis for Battery SOC % */}
            {visible.has('socPercent') &&
              [0, 50, 100].map((socTick) => {
                const y = yForSoc(socTick);
                return (
                  <text
                    key={`soc-${socTick}`}
                    x={VIEW_WIDTH - PAD_RIGHT + 10}
                    y={y + 3.5}
                    textAnchor="start"
                    className="fill-violet-500/80 font-mono text-[10px] tabular-nums dark:fill-violet-400/80"
                  >
                    {socTick}%
                  </text>
                );
              })}

            {/* X-Axis Timestamps */}
            {xLabelIndices.map((idx) => (
              <text
                key={`x-${idx}`}
                x={xForIndex(idx)}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[10px] tabular-nums dark:fill-slate-400"
              >
                {formatShortTime(points[idx].timestampMs, range === 'live')}
              </text>
            ))}

            {/* Soft Solar PV Area Under Curve */}
            {visible.has('pvWatts') && points.length >= 2 && (
              <path
                d={`${buildPath(SERIES_DEFS[0])} L ${xForIndex(points.length - 1).toFixed(1)} ${zeroY.toFixed(1)} L ${xForIndex(0).toFixed(1)} ${zeroY.toFixed(1)} Z`}
                fill="url(#pvAreaGrad)"
              />
            )}

            {/* Data Lines */}
            {SERIES_DEFS.map((def) => {
              if (!visible.has(def.key)) return null;
              return (
                <path
                  key={def.key}
                  d={buildPath(def)}
                  fill="none"
                  stroke={def.color}
                  strokeWidth={def.axis === 'soc' ? 1.6 : 2}
                  strokeDasharray={def.axis === 'soc' ? '5 4' : 'none'}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              );
            })}

            {/* Crosshair & Snapped Dots */}
            {hoveredPoint && hoverIdx !== null && (
              <g>
                <line
                  x1={hoverX}
                  y1={PAD_TOP}
                  x2={hoverX}
                  y2={PAD_TOP + innerH}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {SERIES_DEFS.map((def) => {
                  if (!visible.has(def.key)) return null;
                  const cy =
                    def.axis === 'soc'
                      ? yForSoc(hoveredPoint[def.key])
                      : yForPower(hoveredPoint[def.key]);
                  return (
                    <circle
                      key={`dot-${def.key}`}
                      cx={hoverX}
                      cy={cy}
                      r={4}
                      fill={def.color}
                      className="stroke-white dark:stroke-[#111720]"
                      strokeWidth={1.75}
                    />
                  );
                })}
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};
