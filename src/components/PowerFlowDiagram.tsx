import React from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Cpu,
  Home,
  Sun,
  UtilityPole,
} from 'lucide-react';
import { ConnectionStatus, InverterIdentity, InverterSnapshot } from '../types/inverter';
import { formatKw } from '../utils/formatters';

export type FlowNodeId = 'pv' | 'battery' | 'grid' | 'load' | 'inverter';

interface PowerFlowDiagramProps {
  snapshot: InverterSnapshot | null;
  identity: InverterIdentity;
  status: ConnectionStatus;
  isStale: boolean;
  onSelectNode: (node: FlowNodeId) => void;
}

function flowDurationSec(watts: number): string {
  const abs = Math.abs(watts);
  if (abs < 30) return '0s';
  const normalized = Math.min(1, abs / 4800);
  return `${(2.4 - normalized * 1.75).toFixed(2)}s`;
}

function strokeWidthForWatts(watts: number): number {
  const abs = Math.abs(watts);
  if (abs < 30) return 1.75;
  return Math.min(4.5, 2.25 + (abs / 5000) * 2.25);
}

export const PowerFlowDiagram: React.FC<PowerFlowDiagramProps> = ({
  snapshot,
  identity,
  status,
  isStale,
  onSelectNode,
}) => {
  const degraded = isStale || status === 'disconnected';

  const pvWatts = snapshot?.pv.totalWatts ?? 0;
  const battWatts = snapshot?.battery.powerWatts ?? 0;
  const gridWatts = snapshot?.grid.powerWatts ?? 0;
  const loadWatts = snapshot?.load.totalWatts ?? 0;
  const soc = snapshot?.battery.socPercent ?? 0;

  const pvActive = pvWatts > 25 && !degraded;
  const battCharging = battWatts > 30;
  const battDischarging = battWatts < -30;
  const battActive = (battCharging || battDischarging) && !degraded;
  const gridImporting = gridWatts > 25;
  const gridExporting = gridWatts < -25;
  const gridIslanded = snapshot?.grid.state === 'islanded';
  const gridActive = (gridImporting || gridExporting) && !gridIslanded && !degraded;
  const loadActive = loadWatts > 25 && !degraded;

  const BatteryIcon =
    soc >= 80
      ? BatteryFull
      : battCharging
      ? BatteryCharging
      : soc >= 35
      ? BatteryMedium
      : BatteryLow;

  if (!snapshot) {
    return (
      <div className="flex h-[340px] flex-col items-center justify-center border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#111720]">
        <Cpu className="mb-3 h-7 w-7 text-slate-400" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Waiting for inverter data…
        </p>
      </div>
    );
  }

  return (
    <div className="border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111720]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-3.5 dark:border-slate-800/80">
        <h2 className="text-base font-normal text-slate-900 dark:text-slate-100">
          Live Power Flow
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Tap any section for graphs & details
        </span>
      </div>

      <div className={`px-3 py-5 sm:px-6 transition-opacity duration-200 ${degraded ? 'opacity-65' : 'opacity-100'}`}>
        <div className="relative mx-auto w-full max-w-[760px]">
          <svg
            viewBox="0 0 760 360"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
            preserveAspectRatio="xMidYMid meet"
          >
            {/* PV -> Inverter */}
            <line
              x1="380"
              y1="88"
              x2="380"
              y2="138"
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="4"
            />
            <line
              x1="380"
              y1="88"
              x2="380"
              y2="138"
              stroke={pvWatts > 25 ? '#F59E0B' : 'transparent'}
              strokeWidth={strokeWidthForWatts(pvWatts)}
              strokeDasharray={pvActive ? '8 6' : 'none'}
              className={pvActive ? 'flow-animate-forward' : ''}
              style={pvActive ? { animationDuration: flowDurationSec(pvWatts) } : undefined}
            />
            {pvWatts > 25 && <polygon points="374,132 386,132 380,141" fill="#F59E0B" />}

            {/* Inverter <-> Battery */}
            <line
              x1="380"
              y1="222"
              x2="380"
              y2="272"
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="4"
            />
            <line
              x1="380"
              y1="222"
              x2="380"
              y2="272"
              stroke={battCharging || battDischarging ? '#10B981' : 'transparent'}
              strokeWidth={strokeWidthForWatts(battWatts)}
              strokeDasharray={battActive ? '8 6' : 'none'}
              className={
                battActive
                  ? battCharging
                    ? 'flow-animate-forward'
                    : 'flow-animate-reverse'
                  : ''
              }
              style={battActive ? { animationDuration: flowDurationSec(battWatts) } : undefined}
            />
            {battCharging && <polygon points="374,265 386,265 380,274" fill="#10B981" />}
            {battDischarging && <polygon points="374,229 386,229 380,220" fill="#10B981" />}

            {/* Grid <-> Inverter */}
            <line
              x1="196"
              y1="180"
              x2="294"
              y2="180"
              className={gridIslanded ? 'stroke-rose-500/40' : 'stroke-slate-200 dark:stroke-slate-800'}
              strokeWidth="4"
              strokeDasharray={gridIslanded ? '5 6' : 'none'}
            />
            {!gridIslanded && (
              <>
                <line
                  x1="196"
                  y1="180"
                  x2="294"
                  y2="180"
                  stroke={gridImporting ? '#F43F5E' : gridExporting ? '#0EA5E9' : 'transparent'}
                  strokeWidth={strokeWidthForWatts(gridWatts)}
                  strokeDasharray={gridActive ? '8 6' : 'none'}
                  className={
                    gridActive
                      ? gridImporting
                        ? 'flow-animate-forward'
                        : 'flow-animate-reverse'
                      : ''
                  }
                  style={gridActive ? { animationDuration: flowDurationSec(gridWatts) } : undefined}
                />
                {gridImporting && <polygon points="287,174 287,186 296,180" fill="#F43F5E" />}
                {gridExporting && <polygon points="203,174 203,186 194,180" fill="#0EA5E9" />}
              </>
            )}

            {/* Inverter -> Home Load */}
            <line
              x1="466"
              y1="180"
              x2="564"
              y2="180"
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="4"
            />
            <line
              x1="466"
              y1="180"
              x2="564"
              y2="180"
              stroke={loadWatts > 25 ? '#06B6D4' : 'transparent'}
              strokeWidth={strokeWidthForWatts(loadWatts)}
              strokeDasharray={loadActive ? '8 6' : 'none'}
              className={loadActive ? 'flow-animate-forward' : ''}
              style={loadActive ? { animationDuration: flowDurationSec(loadWatts) } : undefined}
            />
            {loadWatts > 25 && <polygon points="557,174 557,186 566,180" fill="#06B6D4" />}
          </svg>

          {/* Metro Tile Nodes */}
          <div className="relative grid h-[360px] grid-cols-3 grid-rows-3 items-center justify-items-center">
            {/* Solar PV */}
            <div className="col-start-2 row-start-1 flex w-full justify-center self-start">
              <button
                type="button"
                onClick={() => onSelectNode('pv')}
                className="group flex w-full max-w-[190px] flex-col border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-amber-500 hover:bg-amber-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-slate-800 dark:bg-[#151C27] dark:hover:border-amber-500/70 dark:hover:bg-amber-500/10"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    Solar PV
                  </span>
                  <Sun className="h-4 w-4 shrink-0 text-amber-500" />
                </div>
                <div className="mt-0.5 flex items-baseline gap-1 tabular-nums">
                  <span className="text-xl font-light text-slate-900 sm:text-2xl dark:text-slate-50">
                    {formatKw(pvWatts)}
                  </span>
                  <span className="text-xs text-slate-500">kW</span>
                </div>
                <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                  {pvWatts > 25 ? 'Generating' : 'Idle'}
                </div>
              </button>
            </div>

            {/* Grid */}
            <div className="col-start-1 row-start-2 flex w-full justify-start">
              <button
                type="button"
                onClick={() => onSelectNode('grid')}
                className={`group flex w-full max-w-[190px] flex-col border px-3.5 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  gridIslanded
                    ? 'border-rose-300 bg-rose-50/60 hover:border-rose-500 dark:border-rose-900 dark:bg-rose-950/30'
                    : 'border-slate-200 bg-slate-50/70 hover:border-sky-500 hover:bg-sky-50/40 dark:border-slate-800 dark:bg-[#151C27] dark:hover:border-sky-500/70 dark:hover:bg-sky-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    Grid
                  </span>
                  <UtilityPole
                    className={`h-4 w-4 shrink-0 ${
                      gridIslanded || gridImporting ? 'text-rose-500' : 'text-sky-500'
                    }`}
                  />
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span
                    className={`text-xl font-semibold sm:text-2xl ${
                      gridIslanded
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {gridIslanded ? 'OFF' : 'ON'}
                  </span>
                  {!gridIslanded && (
                    <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                      {formatKw(Math.abs(gridWatts))} kW
                    </span>
                  )}
                </div>
                <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                  {gridIslanded
                    ? 'Grid outage'
                    : gridImporting
                    ? 'Importing'
                    : gridExporting
                    ? 'Exporting'
                    : 'Balanced'}
                </div>
              </button>
            </div>

            {/* Center Inverter Hub */}
            <div className="col-start-2 row-start-2 flex w-full justify-center px-1">
              <button
                type="button"
                onClick={() => onSelectNode('inverter')}
                className="flex h-[84px] w-full max-w-[172px] flex-col items-center justify-center border border-slate-300 bg-white px-2 text-center transition-colors hover:border-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:border-slate-700 dark:bg-[#18212E] dark:hover:border-slate-400"
              >
                <span className="truncate text-[11px] font-semibold text-slate-900 sm:text-xs dark:text-slate-50">
                  {identity.manufacturer}
                </span>
                <span className="mt-0.5 w-full truncate text-[10px] text-slate-500 sm:text-[11px] dark:text-slate-400">
                  {identity.model}
                </span>
                <span className="mt-1 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                  {degraded ? 'Stale' : `${snapshot.inverter.efficiencyPercent.toFixed(0)}% eff`}
                </span>
              </button>
            </div>

            {/* Home Load */}
            <div className="col-start-3 row-start-2 flex w-full justify-end">
              <button
                type="button"
                onClick={() => onSelectNode('load')}
                className="group flex w-full max-w-[190px] flex-col border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-cyan-500 hover:bg-cyan-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-800 dark:bg-[#151C27] dark:hover:border-cyan-500/70 dark:hover:bg-cyan-500/10"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    Home
                  </span>
                  <Home className="h-4 w-4 shrink-0 text-cyan-500" />
                </div>
                <div className="mt-0.5 flex items-baseline gap-1 tabular-nums">
                  <span className="text-xl font-light text-slate-900 sm:text-2xl dark:text-slate-50">
                    {formatKw(loadWatts)}
                  </span>
                  <span className="text-xs text-slate-500">kW</span>
                </div>
                <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                  {Math.round((loadWatts / snapshot.ratedWatts) * 100)}% of 6 kW
                </div>
              </button>
            </div>

            {/* Battery */}
            <div className="col-start-2 row-start-3 flex w-full justify-center self-end">
              <button
                type="button"
                onClick={() => onSelectNode('battery')}
                className="group flex w-full max-w-[190px] flex-col border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-emerald-500 hover:bg-emerald-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-[#151C27] dark:hover:border-emerald-500/70 dark:hover:bg-emerald-500/10"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    Battery
                  </span>
                  <BatteryIcon className="h-4 w-4 shrink-0 text-emerald-500" />
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1 tabular-nums">
                  <span className="text-xl font-light text-slate-900 sm:text-2xl dark:text-slate-50">
                    {soc.toFixed(0)}%
                  </span>
                  <span className="hidden text-[11px] font-medium text-emerald-600 sm:inline dark:text-emerald-400">
                    {battCharging ? 'Charging' : battDischarging ? 'Discharging' : 'Idle'}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full transition-all duration-300 ${
                      soc <= 20 ? 'bg-rose-500' : soc <= 40 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, soc))}%` }}
                  />
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
