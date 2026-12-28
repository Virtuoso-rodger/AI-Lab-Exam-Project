import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { HistoryPoint, InverterSnapshot, TimeRange } from '../types/inverter';
import {
  computeDailyTotals,
  exportHistoryToCsv,
  formatClock,
  formatShortTime,
  formatWatts,
} from '../utils/formatters';
import { TelemetryChart } from './TelemetryChart';

interface HistoryViewProps {
  history: Record<TimeRange, HistoryPoint[]>;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
  snapshot: InverterSnapshot | null;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  range,
  onRangeChange,
  snapshot,
}) => {
  const [filterText, setFilterText] = useState('');
  const totals = computeDailyTotals(snapshot);
  const activePoints = history[range];

  const filteredRows = useMemo(() => {
    const reversed = [...activePoints].reverse();
    const q = filterText.trim().toLowerCase();
    if (!q) return reversed.slice(0, 40);
    return reversed
      .filter((p) => {
        const timeStr = formatClock(p.timestampMs).toLowerCase();
        return (
          timeStr.includes(q) ||
          p.source.toLowerCase().includes(q) ||
          String(p.pvWatts).includes(q) ||
          String(Math.round(p.socPercent)).includes(q)
        );
      })
      .slice(0, 40);
  }, [activePoints, filterText]);

  const maxEnergy = Math.max(
    1,
    totals.pvKwh,
    totals.loadKwh,
    totals.gridImportKwh,
    totals.gridExportKwh,
    totals.battChargeKwh,
    totals.battDischargeKwh
  );

  // Build simple SVG Battery SOC & Voltage sparkline for active range
  const batteryCurve = useMemo(() => {
    const w = 520;
    const h = 150;
    const padL = 38;
    const padR = 40;
    const padT = 16;
    const padB = 26;
    if (activePoints.length < 2) return null;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const minV = 48;
    const maxV = 56;
    const socPath = activePoints
      .map((p, i) => {
        const x = padL + (i / (activePoints.length - 1)) * innerW;
        const y = padT + innerH - (p.socPercent / 100) * innerH;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const voltPath = activePoints
      .map((p, i) => {
        const x = padL + (i / (activePoints.length - 1)) * innerW;
        const vNorm = Math.max(0, Math.min(1, (p.batteryVoltage - minV) / (maxV - minV)));
        const y = padT + innerH - vNorm * innerH;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    return { w, h, padL, padR, padT, padB, innerW, innerH, socPath, voltPath, minV, maxV };
  }, [activePoints]);

  return (
    <div className="flex flex-col gap-5">
      {/* Primary Multi-Series Chart */}
      <TelemetryChart
        history={history}
        range={range}
        onRangeChange={onRangeChange}
        height={320}
        title="Full-Resolution Power & SOC History"
        subtitle="Switch between Live rolling buffer, 1-hour view, and 24-hour energy profile"
      />

      {/* Secondary Row: Daily Totals + Battery Voltage/SOC */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Daily Energy Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111720]">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Energy Totals
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              kWh since 00:00
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {[
              { label: 'Solar Generated', value: totals.pvKwh, color: 'bg-amber-500' },
              { label: 'Home Consumed', value: totals.loadKwh, color: 'bg-cyan-500' },
              { label: 'Battery Charged', value: totals.battChargeKwh, color: 'bg-emerald-500' },
              { label: 'Battery Discharged', value: totals.battDischargeKwh, color: 'bg-emerald-400/75' },
              { label: 'Grid Exported', value: totals.gridExportKwh, color: 'bg-sky-500' },
              { label: 'Grid Imported', value: totals.gridImportKwh, color: 'bg-rose-500' },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {row.value.toFixed(2)} kWh
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${row.color}`}
                    style={{ width: `${Math.max(2, (row.value / maxEnergy) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Battery SOC & Pack Voltage Curve */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111720]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Battery SOC & Voltage ({range === 'live' ? 'Live' : range})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Solid emerald: SOC % · Dashed amber: LFP pack voltage (48–56 V)
              </p>
            </div>
            {snapshot && (
              <div className="text-right font-mono text-xs tabular-nums">
                <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {snapshot.battery.socPercent.toFixed(1)}%
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {snapshot.battery.voltage.toFixed(2)} V
                </div>
              </div>
            )}
          </div>

          {batteryCurve ? (
            <svg
              viewBox={`0 0 ${batteryCurve.w} ${batteryCurve.h}`}
              className="mt-4 h-auto w-full"
              role="img"
              aria-label="Battery SOC and voltage line chart"
            >
              {[0, 50, 100].map((pct) => {
                const y = batteryCurve.padT + batteryCurve.innerH - (pct / 100) * batteryCurve.innerH;
                const vLabel = (batteryCurve.minV + (pct / 100) * (batteryCurve.maxV - batteryCurve.minV)).toFixed(0);
                return (
                  <g key={pct}>
                    <line
                      x1={batteryCurve.padL}
                      y1={y}
                      x2={batteryCurve.w - batteryCurve.padR}
                      y2={y}
                      className="stroke-slate-100 dark:stroke-slate-800"
                      strokeWidth={1}
                    />
                    <text
                      x={batteryCurve.padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-emerald-600/80 font-mono text-[10px] tabular-nums dark:fill-emerald-400/80"
                    >
                      {pct}%
                    </text>
                    <text
                      x={batteryCurve.w - batteryCurve.padR + 8}
                      y={y + 3.5}
                      textAnchor="start"
                      className="fill-amber-600/80 font-mono text-[10px] tabular-nums dark:fill-amber-400/80"
                    >
                      {vLabel}V
                    </text>
                  </g>
                );
              })}
              <path
                d={batteryCurve.socPath}
                fill="none"
                stroke="#10B981"
                strokeWidth={2}
                strokeLinejoin="round"
              />
              <path
                d={batteryCurve.voltPath}
                fill="none"
                stroke="#F59E0B"
                strokeWidth={1.6}
                strokeDasharray="4 3"
                strokeLinejoin="round"
              />
              {[0, Math.floor((activePoints.length - 1) / 2), activePoints.length - 1].map((idx) => (
                <text
                  key={`bt-${idx}`}
                  x={batteryCurve.padL + (idx / (activePoints.length - 1)) * batteryCurve.innerW}
                  y={batteryCurve.h - 6}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono text-[10px] tabular-nums dark:fill-slate-400"
                >
                  {formatShortTime(activePoints[idx].timestampMs, range === 'live')}
                </text>
              ))}
            </svg>
          ) : (
            <div className="flex h-[150px] items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Waiting for additional samples...
            </div>
          )}
        </div>
      </div>

      {/* Filterable Sample Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111720]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recorded Samples ({range === 'live' ? 'Live' : range})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing newest {filteredRows.length} of {activePoints.length} buffered points
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter time, watts, SOC..."
                className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <button
              type="button"
              disabled={activePoints.length === 0}
              onClick={() => exportHistoryToCsv(activePoints, range)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="thin-scrollbar overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-[#0D121A] dark:text-slate-400">
                <th className="px-5 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5 text-right">Solar PV</th>
                <th className="px-4 py-2.5 text-right">Battery</th>
                <th className="px-4 py-2.5 text-right">SOC</th>
                <th className="px-4 py-2.5 text-right">Pack V</th>
                <th className="px-4 py-2.5 text-right">Grid</th>
                <th className="px-4 py-2.5 text-right">Home Load</th>
                <th className="px-5 py-2.5 text-right">Heatsink</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums dark:divide-slate-800/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center font-sans text-slate-500 dark:text-slate-400">
                    No telemetry rows match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((p) => (
                  <tr
                    key={`${p.timestampMs}-${p.pvWatts}`}
                    className="h-9 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-1.5 text-slate-700 dark:text-slate-300">
                      {formatClock(p.timestampMs)}
                    </td>
                    <td className="px-4 py-1.5 text-right text-amber-600 dark:text-amber-400">
                      {formatWatts(p.pvWatts)} W
                    </td>
                    <td className="px-4 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                      {formatWatts(p.batteryWatts, true)} W
                    </td>
                    <td className="px-4 py-1.5 text-right text-slate-800 dark:text-slate-200">
                      {p.socPercent.toFixed(1)}%
                    </td>
                    <td className="px-4 py-1.5 text-right text-slate-600 dark:text-slate-400">
                      {p.batteryVoltage.toFixed(2)} V
                    </td>
                    <td
                      className={`px-4 py-1.5 text-right ${
                        p.gridWatts > 25
                          ? 'text-rose-600 dark:text-rose-400'
                          : p.gridWatts < -25
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatWatts(p.gridWatts, true)} W
                    </td>
                    <td className="px-4 py-1.5 text-right text-cyan-600 dark:text-cyan-400">
                      {formatWatts(p.loadWatts)} W
                    </td>
                    <td className="px-5 py-1.5 text-right text-slate-600 dark:text-slate-400">
                      {p.heatsinkTempC.toFixed(1)} °C
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
