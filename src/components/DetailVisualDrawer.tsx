import React, { useEffect, useMemo } from 'react';
import {
  BatteryCharging,
  Cpu,
  Home,
  Sun,
  UtilityPole,
  X,
} from 'lucide-react';
import {
  HistoryPoint,
  InverterIdentity,
  InverterSnapshot,
  TimeRange,
} from '../types/inverter';
import {
  formatDurationMinutes,
  formatKw,
  formatShortTime,
  formatWatts,
} from '../utils/formatters';
import { FlowNodeId } from './PowerFlowDiagram';

interface DetailVisualDrawerProps {
  node: FlowNodeId | null;
  snapshot: InverterSnapshot | null;
  identity: InverterIdentity;
  history: Record<TimeRange, HistoryPoint[]>;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
  onClose: () => void;
}

const ACCENT_MAP: Record<FlowNodeId, string> = {
  pv: '#F59E0B',
  battery: '#10B981',
  grid: '#0284C7',
  load: '#06B6D4',
  inverter: '#64748B',
};

export const DetailVisualDrawer: React.FC<DetailVisualDrawerProps> = ({
  node,
  snapshot,
  identity,
  history,
  range,
  onRangeChange,
  onClose,
}) => {
  useEffect(() => {
    if (!node) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [node, onClose]);

  const points = history[range];

  const meta = useMemo(() => {
    if (!node || !snapshot) return null;
    switch (node) {
      case 'pv':
        return {
          title: 'Solar PV',
          subtitle: 'Dual MPPT arrays',
          icon: Sun,
          iconClass: 'text-amber-500',
          accent: ACCENT_MAP.pv,
        };
      case 'battery':
        return {
          title: 'Battery Storage',
          subtitle: `${snapshot.battery.capacityKwh} kWh LFP Pack`,
          icon: BatteryCharging,
          iconClass: 'text-emerald-500',
          accent: ACCENT_MAP.battery,
        };
      case 'grid':
        return {
          title: 'Utility Grid',
          subtitle: snapshot.grid.state === 'islanded' ? 'Backup / Off-grid' : 'AC Utility Tie',
          icon: UtilityPole,
          iconClass: snapshot.grid.state === 'islanded' ? 'text-rose-500' : 'text-sky-500',
          accent: snapshot.grid.state === 'islanded' || snapshot.grid.state === 'importing' ? '#F43F5E' : '#0EA5E9',
        };
      case 'load':
        return {
          title: 'Home Load',
          subtitle: 'Household AC usage',
          icon: Home,
          iconClass: 'text-cyan-500',
          accent: ACCENT_MAP.load,
        };
      case 'inverter':
        return {
          title: `${identity.manufacturer} ${identity.model}`,
          subtitle: `${(snapshot.ratedWatts / 1000).toFixed(0)} kW Hybrid · ${snapshot.mode}`,
          icon: Cpu,
          iconClass: 'text-slate-600 dark:text-slate-300',
          accent: ACCENT_MAP.inverter,
        };
    }
  }, [node, snapshot, identity]);

  if (!node || !snapshot || !meta) return null;

  const HeaderIcon = meta.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[2px] dark:bg-black/55"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.title} details`}
    >
      <aside
        className="drawer-enter thin-scrollbar flex h-full w-full max-w-[460px] flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F141C]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-xs dark:border-slate-800 dark:bg-[#0F141C]/95">
          <div className="flex min-w-0 items-center gap-3">
            <HeaderIcon className={`h-5 w-5 shrink-0 ${meta.iconClass}`} />
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold leading-tight text-slate-900 dark:text-slate-50">
                {meta.title}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {meta.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="flex h-9 w-9 shrink-0 items-center justify-center text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-6 p-6">
          {/* Range Picker for embedded graphs */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Detail timeframe
            </span>
            <div className="flex items-center bg-slate-100 p-0.5 dark:bg-slate-800/80">
              {(['live', '1h', '24h'] as TimeRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRangeChange(r)}
                  className={`px-3 py-1 text-xs font-medium transition-colors ${
                    range === r
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A2330] dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {r === 'live' ? 'Live' : r}
                </button>
              ))}
            </div>
          </div>

          {node === 'pv' && (
            <>
              <RadialGauge
                value={snapshot.pv.totalWatts}
                max={snapshot.ratedWatts}
                displayValue={formatKw(snapshot.pv.totalWatts)}
                unit="kW"
                caption={`${Math.round((snapshot.pv.totalWatts / snapshot.ratedWatts) * 100)}% of 6 kW capacity`}
                color="#F59E0B"
              />

              <SparklineCard
                title="Solar Output Trend"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.pvWatts }))}
                color="#F59E0B"
                unit="W"
                range={range}
                minZero
              />

              <SplitBarCard
                title="String Split"
                leftLabel={snapshot.pv.strings[0].label}
                leftValue={`${formatWatts(snapshot.pv.strings[0].watts)} W`}
                leftSub={`${snapshot.pv.strings[0].voltage.toFixed(0)} V · ${snapshot.pv.strings[0].current.toFixed(1)} A`}
                leftAmount={snapshot.pv.strings[0].watts}
                leftColor="#F59E0B"
                rightLabel={snapshot.pv.strings[1].label}
                rightValue={`${formatWatts(snapshot.pv.strings[1].watts)} W`}
                rightSub={`${snapshot.pv.strings[1].voltage.toFixed(0)} V · ${snapshot.pv.strings[1].current.toFixed(1)} A`}
                rightAmount={snapshot.pv.strings[1].watts}
                rightColor="#FCD34D"
              />

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <RangeMeter
                  label="Today's Peak"
                  valueLabel={`${formatKw(snapshot.pv.peakWattsToday)} kW`}
                  value={snapshot.pv.peakWattsToday}
                  min={0}
                  max={snapshot.ratedWatts}
                  color="#F59E0B"
                />
                <RangeMeter
                  label="Daily Energy Yield"
                  valueLabel={`${snapshot.pv.dailyKwh.toFixed(2)} kWh`}
                  value={snapshot.pv.dailyKwh}
                  min={0}
                  max={36}
                  color="#F59E0B"
                />
              </div>
            </>
          )}

          {node === 'battery' && (
            <>
              <RadialGauge
                value={snapshot.battery.socPercent}
                max={100}
                displayValue={snapshot.battery.socPercent.toFixed(0)}
                unit="%"
                caption={
                  snapshot.battery.state === 'charging'
                    ? `Charging at ${formatKw(Math.abs(snapshot.battery.powerWatts))} kW`
                    : snapshot.battery.state === 'discharging'
                    ? `Discharging at ${formatKw(Math.abs(snapshot.battery.powerWatts))} kW`
                    : 'Idle / Standby'
                }
                color={
                  snapshot.battery.socPercent <= 20
                    ? '#F43F5E'
                    : snapshot.battery.socPercent <= 40
                    ? '#F59E0B'
                    : '#10B981'
                }
              />

              <SparklineCard
                title="State of Charge Trend"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.socPercent }))}
                color="#10B981"
                unit="%"
                range={range}
                fixedMin={0}
                fixedMax={100}
              />

              <SparklineCard
                title="Charge / Discharge Power"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.batteryWatts }))}
                color="#34D399"
                unit="W"
                range={range}
                showZeroLine
              />

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <RangeMeter
                  label="Pack Voltage"
                  valueLabel={`${snapshot.battery.voltage.toFixed(2)} V`}
                  value={snapshot.battery.voltage}
                  min={47}
                  max={56}
                  color="#10B981"
                />
                <RangeMeter
                  label="Temperature"
                  valueLabel={`${snapshot.battery.temperatureC.toFixed(1)} °C`}
                  value={snapshot.battery.temperatureC}
                  min={10}
                  max={50}
                  color={snapshot.battery.temperatureC > 40 ? '#F59E0B' : '#10B981'}
                />
                <RangeMeter
                  label="Cell Balance Drift"
                  valueLabel={`${snapshot.battery.cellDeltaMv} mV`}
                  value={snapshot.battery.cellDeltaMv}
                  min={0}
                  max={60}
                  color={snapshot.battery.cellDeltaMv > 35 ? '#F59E0B' : '#10B981'}
                />
              </div>

              <SplitBarCard
                title="Today's Battery Cycle"
                leftLabel="Charged"
                leftValue={`${snapshot.battery.dailyChargeKwh.toFixed(1)} kWh`}
                leftSub={
                  snapshot.battery.state === 'charging'
                    ? `Full in ${formatDurationMinutes(snapshot.battery.estMinutesToTarget)}`
                    : 'Into pack'
                }
                leftAmount={snapshot.battery.dailyChargeKwh}
                leftColor="#10B981"
                rightLabel="Discharged"
                rightValue={`${snapshot.battery.dailyDischargeKwh.toFixed(1)} kWh`}
                rightSub={
                  snapshot.battery.state === 'discharging'
                    ? `15% in ${formatDurationMinutes(snapshot.battery.estMinutesToTarget)}`
                    : 'To home'
                }
                rightAmount={snapshot.battery.dailyDischargeKwh}
                rightColor="#6EE7B7"
              />
            </>
          )}

          {node === 'grid' && (
            <>
              <div
                className={`flex items-center justify-between px-5 py-4 ${
                  snapshot.grid.state === 'islanded'
                    ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200'
                }`}
              >
                <div>
                  <div className="text-xs font-medium opacity-80">Grid Status</div>
                  <div className="text-4xl font-light tracking-tight">
                    {snapshot.grid.state === 'islanded' ? 'OFF' : 'ON'}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-2xl font-light">
                    {snapshot.grid.state === 'islanded'
                      ? 'Backup Mode'
                      : `${formatKw(Math.abs(snapshot.grid.powerWatts))} kW`}
                  </div>
                  <div className="text-xs opacity-80">
                    {snapshot.grid.state === 'islanded'
                      ? 'Running on Solar & Battery'
                      : snapshot.grid.state === 'importing'
                      ? 'Importing from utility'
                      : snapshot.grid.state === 'exporting'
                      ? 'Exporting surplus'
                      : 'Balanced'}
                  </div>
                </div>
              </div>

              <SparklineCard
                title="Grid Import (+) / Export (−)"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.gridWatts }))}
                color="#0EA5E9"
                unit="W"
                range={range}
                showZeroLine
              />

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <RangeMeter
                  label="Line Voltage"
                  valueLabel={`${snapshot.grid.voltage.toFixed(1)} V`}
                  value={snapshot.grid.voltage}
                  min={190}
                  max={260}
                  color={snapshot.grid.state === 'islanded' ? '#F43F5E' : '#0EA5E9'}
                />
                <RangeMeter
                  label="Frequency"
                  valueLabel={`${snapshot.grid.frequencyHz.toFixed(2)} Hz`}
                  value={snapshot.grid.frequencyHz}
                  min={48.5}
                  max={51.5}
                  color={snapshot.grid.state === 'islanded' ? '#F43F5E' : '#0EA5E9'}
                />
                <RangeMeter
                  label="Power Factor"
                  valueLabel={snapshot.grid.powerFactor.toFixed(2)}
                  value={snapshot.grid.powerFactor}
                  min={0.7}
                  max={1.0}
                  color="#0EA5E9"
                />
              </div>

              <SplitBarCard
                title="Today's Grid Exchange"
                leftLabel="Imported"
                leftValue={`${snapshot.grid.dailyImportKwh.toFixed(2)} kWh`}
                leftSub="Utility → Home"
                leftAmount={snapshot.grid.dailyImportKwh}
                leftColor="#F43F5E"
                rightLabel="Exported"
                rightValue={`${snapshot.grid.dailyExportKwh.toFixed(2)} kWh`}
                rightSub="Solar → Utility"
                rightAmount={snapshot.grid.dailyExportKwh}
                rightColor="#38BDF8"
              />
            </>
          )}

          {node === 'load' && (
            <>
              <RadialGauge
                value={snapshot.load.totalWatts}
                max={snapshot.ratedWatts}
                displayValue={formatKw(snapshot.load.totalWatts)}
                unit="kW"
                caption={`${Math.round((snapshot.load.totalWatts / snapshot.ratedWatts) * 100)}% of 6 kW inverter rating`}
                color="#06B6D4"
              />

              <SparklineCard
                title="Home Consumption Trend"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.loadWatts }))}
                color="#06B6D4"
                unit="W"
                range={range}
                minZero
              />

              <SplitBarCard
                title="Circuit Split"
                leftLabel="Essential (EPS)"
                leftValue={`${formatWatts(snapshot.load.essentialWatts)} W`}
                leftSub="Backed up on outage"
                leftAmount={snapshot.load.essentialWatts}
                leftColor="#06B6D4"
                rightLabel="Non-Essential"
                rightValue={`${formatWatts(snapshot.load.nonEssentialWatts)} W`}
                rightSub="Grid-tied only"
                rightAmount={snapshot.load.nonEssentialWatts}
                rightColor="#67E8F9"
              />

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <RangeMeter
                  label="Peak Demand Today"
                  valueLabel={`${formatKw(snapshot.load.peakWattsToday)} kW`}
                  value={snapshot.load.peakWattsToday}
                  min={0}
                  max={snapshot.ratedWatts}
                  color="#06B6D4"
                />
                <RangeMeter
                  label="Daily Consumption"
                  valueLabel={`${snapshot.load.dailyKwh.toFixed(2)} kWh`}
                  value={snapshot.load.dailyKwh}
                  min={0}
                  max={36}
                  color="#06B6D4"
                />
              </div>
            </>
          )}

          {node === 'inverter' && (
            <>
              <RadialGauge
                value={snapshot.inverter.efficiencyPercent}
                max={100}
                displayValue={snapshot.inverter.efficiencyPercent.toFixed(1)}
                unit="%"
                caption="Conversion efficiency"
                color="#10B981"
              />

              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <RangeMeter
                  label="Heatsink Temperature"
                  valueLabel={`${snapshot.inverter.heatsinkTempC.toFixed(1)} °C`}
                  value={snapshot.inverter.heatsinkTempC}
                  min={20}
                  max={75}
                  color={snapshot.inverter.heatsinkTempC > 55 ? '#F59E0B' : '#0EA5E9'}
                />
                <RangeMeter
                  label="Ambient Temperature"
                  valueLabel={`${snapshot.inverter.ambientTempC.toFixed(1)} °C`}
                  value={snapshot.inverter.ambientTempC}
                  min={10}
                  max={50}
                  color="#64748B"
                />
                <RangeMeter
                  label="DC Bus Voltage"
                  valueLabel={`${snapshot.inverter.dcBusVoltage.toFixed(0)} V`}
                  value={snapshot.inverter.dcBusVoltage}
                  min={300}
                  max={500}
                  color="#64748B"
                />
              </div>

              <SparklineCard
                title="Heatsink Temperature Trend"
                points={points.map((p) => ({ ts: p.timestampMs, val: p.heatsinkTempC }))}
                color="#F59E0B"
                unit="°C"
                range={range}
                fixedMin={20}
                fixedMax={70}
              />

              <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-sm dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Company</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{identity.manufacturer}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Model</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{identity.model}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Firmware</div>
                  <div className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {snapshot.inverter.firmwareVersion}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Fault Status</div>
                  <div className="font-medium text-emerald-600 dark:text-emerald-400">
                    {snapshot.inverter.faultCode === 0 ? 'Normal (No faults)' : `Code ${snapshot.inverter.faultCode}`}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

/* --- Reusable visual building blocks --- */

interface RadialGaugeProps {
  value: number;
  max: number;
  displayValue: string;
  unit: string;
  caption: string;
  color: string;
}

const RadialGauge: React.FC<RadialGaugeProps> = ({
  value,
  max,
  displayValue,
  unit,
  caption,
  color,
}) => {
  const pct = Math.max(0, Math.min(1, value / (max || 1)));
  const r = 64;
  const cx = 90;
  const cy = 84;
  const circumference = Math.PI * r; // semicircle
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="flex flex-col items-center py-2">
      <svg viewBox="0 0 180 100" className="w-56 overflow-visible" aria-hidden="true">
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="12"
          strokeLinecap="butt"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeLinecap="butt"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 300ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        <text
          x={cx}
          y={cy - 10}
          textAnchor="middle"
          className="fill-slate-900 text-4xl font-light tabular-nums dark:fill-slate-50"
        >
          {displayValue}
          <tspan className="fill-slate-500 text-sm font-normal dark:fill-slate-400"> {unit}</tspan>
        </text>
      </svg>
      <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">{caption}</span>
    </div>
  );
};

interface SparklineCardProps {
  title: string;
  points: { ts: number; val: number }[];
  color: string;
  unit: string;
  range: TimeRange;
  minZero?: boolean;
  showZeroLine?: boolean;
  fixedMin?: number;
  fixedMax?: number;
}

const SparklineCard: React.FC<SparklineCardProps> = ({
  title,
  points,
  color,
  unit,
  range,
  minZero,
  showZeroLine,
  fixedMin,
  fixedMax,
}) => {
  const w = 390;
  const h = 116;
  const padL = 6;
  const padR = 6;
  const padT = 10;
  const padB = 22;

  const stats = useMemo(() => {
    if (points.length < 2) return null;
    const vals = points.map((p) => p.val);
    let min = fixedMin ?? Math.min(...vals);
    let max = fixedMax ?? Math.max(...vals);
    if (minZero && min > 0) min = 0;
    if (showZeroLine) {
      min = Math.min(0, min);
      max = Math.max(0, max);
    }
    if (max === min) max = min + 1;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const xOf = (i: number) => padL + (i / (points.length - 1)) * innerW;
    const yOf = (v: number) => padT + innerH - ((v - min) / (max - min)) * innerH;
    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.val).toFixed(1)}`)
      .join(' ');
    const baseY = showZeroLine ? yOf(0) : padT + innerH;
    const areaPath = `${linePath} L ${xOf(points.length - 1).toFixed(1)} ${baseY.toFixed(1)} L ${xOf(0).toFixed(1)} ${baseY.toFixed(1)} Z`;
    const latest = points[points.length - 1].val;
    return { linePath, areaPath, zeroY: yOf(0), latest, min, max };
  }, [points, fixedMin, fixedMax, minZero, showZeroLine]);

  return (
    <div className="bg-slate-50/80 p-4 dark:bg-[#141B26]">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{title}</span>
        {stats && (
          <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.latest > 0 && showZeroLine ? '+' : ''}
            {unit === '%' || unit === '°C' ? stats.latest.toFixed(1) : Math.round(stats.latest)}{' '}
            {unit}
          </span>
        )}
      </div>
      {stats ? (
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" aria-hidden="true">
          <defs>
            <linearGradient id={`spark-${title.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={color} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {showZeroLine && (
            <line
              x1={padL}
              y1={stats.zeroY}
              x2={w - padR}
              y2={stats.zeroY}
              className="stroke-slate-300 dark:stroke-slate-600"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}
          <path d={stats.areaPath} fill={`url(#spark-${title.replace(/\W/g, '')})`} />
          <path
            d={stats.linePath}
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <text
            x={padL}
            y={h - 4}
            className="fill-slate-400 text-[10px] tabular-nums"
          >
            {formatShortTime(points[0].ts, range === 'live')}
          </text>
          <text
            x={w - padR}
            y={h - 4}
            textAnchor="end"
            className="fill-slate-400 text-[10px] tabular-nums"
          >
            {formatShortTime(points[points.length - 1].ts, range === 'live')}
          </text>
        </svg>
      ) : (
        <div className="flex h-[100px] items-center justify-center text-xs text-slate-400">
          Collecting data points…
        </div>
      )}
    </div>
  );
};

interface SplitBarCardProps {
  title: string;
  leftLabel: string;
  leftValue: string;
  leftSub: string;
  leftAmount: number;
  leftColor: string;
  rightLabel: string;
  rightValue: string;
  rightSub: string;
  rightAmount: number;
  rightColor: string;
}

const SplitBarCard: React.FC<SplitBarCardProps> = ({
  title,
  leftLabel,
  leftValue,
  leftSub,
  leftAmount,
  leftColor,
  rightLabel,
  rightValue,
  rightSub,
  rightAmount,
  rightColor,
}) => {
  const total = Math.max(0.01, Math.abs(leftAmount) + Math.abs(rightAmount));
  const leftPct = (Math.abs(leftAmount) / total) * 100;
  const rightPct = 100 - leftPct;

  return (
    <div>
      <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{title}</div>
      <div className="flex h-3 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${leftPct}%`, backgroundColor: leftColor }}
        />
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${rightPct}%`, backgroundColor: rightColor }}
        />
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-4 tabular-nums">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-block h-2 w-2" style={{ backgroundColor: leftColor }} />
            {leftLabel}
          </div>
          <div className="mt-0.5 text-xl font-light text-slate-900 dark:text-slate-50">{leftValue}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{leftSub}</div>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {rightLabel}
            <span className="inline-block h-2 w-2" style={{ backgroundColor: rightColor }} />
          </div>
          <div className="mt-0.5 text-xl font-light text-slate-900 dark:text-slate-50">{rightValue}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{rightSub}</div>
        </div>
      </div>
    </div>
  );
};

interface RangeMeterProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  color: string;
}

const RangeMeter: React.FC<RangeMeterProps> = ({
  label,
  valueLabel,
  value,
  min,
  max,
  color,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100));
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-slate-500 dark:text-slate-400">{label}</span>
        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {valueLabel}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};
