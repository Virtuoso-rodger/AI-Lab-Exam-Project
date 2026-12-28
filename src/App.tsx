import { useEffect, useState } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  ChevronRight,
  Home,
  Sun,
  UtilityPole,
} from 'lucide-react';
import { AndroidCodeView } from './components/AndroidCodeView';
import { DetailVisualDrawer } from './components/DetailVisualDrawer';
import { HistoryView } from './components/HistoryView';
import { FlowNodeId, PowerFlowDiagram } from './components/PowerFlowDiagram';
import { SettingsView } from './components/SettingsView';
import { StatusStrip } from './components/StatusStrip';
import { TelemetryChart } from './components/TelemetryChart';
import { useInverterTelemetry } from './hooks/useInverterTelemetry';
import { NavTab, TimeRange } from './types/inverter';
import { formatKw } from './utils/formatters';

const STORAGE_KEY_THEME = 'helios_local_theme_v1';

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'graphs', label: 'Graphs' },
  { id: 'settings', label: 'Settings' },
  { id: 'android', label: 'Android Code' },
];

export default function App() {
  const telemetry = useInverterTelemetry();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [chartRange, setChartRange] = useState<TimeRange>('live');
  const [detailNode, setDetailNode] = useState<FlowNodeId | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const snap = telemetry.snapshot;
  const gridOff = snap?.grid.state === 'islanded';
  const soc = snap?.battery.socPercent ?? 0;
  const battCharging = (snap?.battery.powerWatts ?? 0) > 30;
  const battDischarging = (snap?.battery.powerWatts ?? 0) < -30;
  const BatteryIcon =
    soc >= 80
      ? BatteryFull
      : battCharging
      ? BatteryCharging
      : soc >= 35
      ? BatteryMedium
      : BatteryLow;

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-slate-900 dark:bg-[#0A0E14] dark:text-slate-100">
      {/* Clean 3-zone Metro Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-[#0B0F16]/95">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="whitespace-nowrap shrink-0 text-base font-semibold tracking-tight text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-slate-50"
          >
            Helios Local
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 overflow-x-auto text-sm font-normal sm:gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative whitespace-nowrap shrink-0 py-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    active
                      ? 'font-semibold text-slate-900 dark:text-slate-50'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-amber-500"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={telemetry.reconnectNow}
            className="whitespace-nowrap shrink-0 bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
          >
            Reconnect
          </button>
        </div>
      </header>

      {/* Inverter Company & Model + Calm Status Bar */}
      <StatusStrip
        identity={telemetry.identity}
        status={telemetry.status}
        lastUpdatedMs={telemetry.lastUpdatedMs}
        dataAgeSeconds={telemetry.dataAgeSeconds}
        lastError={telemetry.lastError}
        retryAttempt={telemetry.retryAttempt}
        nextRetryInSec={telemetry.nextRetryInSec}
        isPaused={telemetry.isPaused}
        simulateDrop={telemetry.simulateDrop}
        settings={telemetry.settings}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onToggleSimulateDrop={telemetry.toggleSimulateDrop}
        onReconnect={telemetry.reconnectNow}
      />

      {/* Main Content */}
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6">
        {activeTab === 'dashboard' && (
          <div className="flex flex-col gap-6">
            {/* 4 Key Metro Summary Tiles (Click any tile for visual graphs & details) */}
            <section
              aria-label="Key inverter readings"
              className="grid grid-cols-2 gap-4 lg:grid-cols-4"
            >
              {/* Grid Status: ON / OFF */}
              <button
                type="button"
                onClick={() => setDetailNode('grid')}
                className="group flex flex-col justify-between border border-slate-200 bg-white p-5 text-left transition-colors hover:border-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-800 dark:bg-[#111720] dark:hover:border-sky-500/70"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Grid Status
                  </span>
                  <UtilityPole
                    className={`h-4 w-4 ${gridOff ? 'text-rose-500' : 'text-sky-500'}`}
                  />
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span
                    className={`text-4xl font-light tracking-tight sm:text-5xl ${
                      snap
                        ? gridOff
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {snap ? (gridOff ? 'OFF' : 'ON') : '—'}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate tabular-nums">
                    {snap
                      ? gridOff
                        ? 'Backup mode'
                        : snap.grid.state === 'importing'
                        ? `Importing ${formatKw(Math.abs(snap.grid.powerWatts))} kW`
                        : snap.grid.state === 'exporting'
                        ? `Exporting ${formatKw(Math.abs(snap.grid.powerWatts))} kW`
                        : 'Balanced'
                      : 'Waiting…'}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                </div>
              </button>

              {/* Battery */}
              <button
                type="button"
                onClick={() => setDetailNode('battery')}
                className="group flex flex-col justify-between border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-800 dark:bg-[#111720] dark:hover:border-emerald-500/70"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Battery
                  </span>
                  <BatteryIcon className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="mt-3 flex items-baseline gap-1 tabular-nums">
                  <span className="text-4xl font-light tracking-tight text-slate-900 sm:text-5xl dark:text-slate-50">
                    {snap ? soc.toFixed(0) : '—'}
                  </span>
                  {snap && <span className="text-lg font-light text-slate-500">%</span>}
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-300 ${
                        soc <= 20 ? 'bg-rose-500' : soc <= 40 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, soc))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate tabular-nums">
                      {snap
                        ? battCharging
                          ? `Charging ${formatKw(Math.abs(snap.battery.powerWatts))} kW`
                          : battDischarging
                          ? `Discharging ${formatKw(Math.abs(snap.battery.powerWatts))} kW`
                          : 'Idle'
                        : 'Waiting…'}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </div>
                </div>
              </button>

              {/* Solar PV */}
              <button
                type="button"
                onClick={() => setDetailNode('pv')}
                className="group flex flex-col justify-between border border-slate-200 bg-white p-5 text-left transition-colors hover:border-amber-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-slate-800 dark:bg-[#111720] dark:hover:border-amber-500/70"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Solar PV
                  </span>
                  <Sun className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-3 flex items-baseline gap-1 tabular-nums">
                  <span className="text-4xl font-light tracking-tight text-slate-900 sm:text-5xl dark:text-slate-50">
                    {snap ? formatKw(snap.pv.totalWatts) : '—'}
                  </span>
                  {snap && <span className="text-lg font-light text-slate-500">kW</span>}
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{
                        width: `${snap ? Math.min(100, (snap.pv.totalWatts / snap.ratedWatts) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate tabular-nums">
                      {snap ? `${snap.pv.dailyKwh.toFixed(1)} kWh today` : 'Waiting…'}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </div>
                </div>
              </button>

              {/* Home Load */}
              <button
                type="button"
                onClick={() => setDetailNode('load')}
                className="group flex flex-col justify-between border border-slate-200 bg-white p-5 text-left transition-colors hover:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-800 dark:bg-[#111720] dark:hover:border-cyan-500/70"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Home
                  </span>
                  <Home className="h-4 w-4 text-cyan-500" />
                </div>
                <div className="mt-3 flex items-baseline gap-1 tabular-nums">
                  <span className="text-4xl font-light tracking-tight text-slate-900 sm:text-5xl dark:text-slate-50">
                    {snap ? formatKw(snap.load.totalWatts) : '—'}
                  </span>
                  {snap && <span className="text-lg font-light text-slate-500">kW</span>}
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-cyan-500 transition-all duration-300"
                      style={{
                        width: `${snap ? Math.min(100, (snap.load.totalWatts / snap.ratedWatts) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate tabular-nums">
                      {snap ? `${snap.load.dailyKwh.toFixed(1)} kWh today` : 'Waiting…'}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </div>
                </div>
              </button>
            </section>

            {/* Clean Live Power Flow Diagram */}
            <PowerFlowDiagram
              snapshot={snap}
              identity={telemetry.identity}
              status={telemetry.status}
              isStale={telemetry.isStale}
              onSelectNode={setDetailNode}
            />

            {/* Primary Time-Series Power Graph */}
            <TelemetryChart
              history={telemetry.history}
              range={chartRange}
              onRangeChange={setChartRange}
              height={250}
              title="Energy Flow Over Time"
              subtitle="Hover to inspect · Toggle series below"
            />
          </div>
        )}

        {activeTab === 'graphs' && (
          <HistoryView
            history={telemetry.history}
            range={chartRange}
            onRangeChange={setChartRange}
            snapshot={snap}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            identity={telemetry.identity}
            adapterKind={telemetry.adapterKind}
            adapterConfig={telemetry.adapterConfig}
            settings={telemetry.settings}
            logs={telemetry.logs}
            isPaused={telemetry.isPaused}
            simulateDrop={telemetry.simulateDrop}
            onUpdateIdentity={telemetry.updateIdentity}
            onSelectAdapter={telemetry.setAdapterKind}
            onUpdateConfig={telemetry.updateAdapterConfig}
            onUpdateSettings={telemetry.updateSettings}
            onScenarioChange={telemetry.setScenario}
            onTogglePause={telemetry.togglePause}
            onToggleSimulateDrop={telemetry.toggleSimulateDrop}
            onForcePoll={telemetry.forcePollNow}
            onInjectJson={telemetry.injectJsonSnapshot}
            onClearLogs={telemetry.clearLogs}
          />
        )}

        {activeTab === 'android' && <AndroidCodeView />}
      </main>

      {/* Progressive Disclosure Visual Detail Drawer */}
      <DetailVisualDrawer
        node={detailNode}
        snapshot={snap}
        identity={telemetry.identity}
        history={telemetry.history}
        range={chartRange}
        onRangeChange={setChartRange}
        onClose={() => setDetailNode(null)}
      />
    </div>
  );
}
