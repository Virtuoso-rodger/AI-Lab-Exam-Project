import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, RefreshCw, Trash2, ZapOff } from 'lucide-react';
import { ADAPTER_ORDER, ADAPTER_REGISTRY } from '../adapters/remoteAdapters';
import {
  AdapterConfig,
  AdapterKind,
  InverterIdentity,
  LogEntry,
  PollingSettings,
  SolarScenario,
} from '../types/inverter';
import { formatClock } from '../utils/formatters';

interface SettingsViewProps {
  identity: InverterIdentity;
  adapterKind: AdapterKind;
  adapterConfig: AdapterConfig;
  settings: PollingSettings;
  logs: LogEntry[];
  isPaused: boolean;
  simulateDrop: boolean;
  onUpdateIdentity: (patch: Partial<InverterIdentity>) => void;
  onSelectAdapter: (kind: AdapterKind) => void;
  onUpdateConfig: (patch: Partial<AdapterConfig>) => void;
  onUpdateSettings: (patch: Partial<PollingSettings>) => void;
  onScenarioChange: (scenario: SolarScenario) => void;
  onTogglePause: () => void;
  onToggleSimulateDrop: () => void;
  onForcePoll: () => void;
  onInjectJson: (rawJson: string) => { ok: true } | { ok: false; error: string };
  onClearLogs: () => void;
}

const BRAND_PRESETS: InverterIdentity[] = [
  { manufacturer: 'Deye', model: 'SUN-6K-SG03LP1-EU' },
  { manufacturer: 'Sunsynk', model: 'SYNK-6K-SG03LP1' },
  { manufacturer: 'Growatt', model: 'SPH 6000TL BL-UP' },
  { manufacturer: 'Solis', model: 'S6-EH1P6K-L-PLUS' },
  { manufacturer: 'GoodWe', model: 'GW6000-ES-20' },
  { manufacturer: 'Inverex', model: 'Nitrox 6kW Hybrid' },
];

const SCENARIO_LABELS: Record<SolarScenario, string> = {
  clear_midday: 'Clear Midday',
  passing_clouds: 'Passing Clouds',
  evening_peak: 'Evening Peak',
  grid_outage: 'Grid Outage (OFF)',
  night_idle: 'Night Idle',
};

const SAMPLE_FLAT_JSON = `{
  "pv_watts": 3840,
  "battery_watts": 1420,
  "soc_percent": 68.5,
  "grid_watts": -410,
  "load_watts": 2010
}`;

export const SettingsView: React.FC<SettingsViewProps> = ({
  identity,
  adapterKind,
  adapterConfig,
  settings,
  logs,
  isPaused,
  simulateDrop,
  onUpdateIdentity,
  onSelectAdapter,
  onUpdateConfig,
  onUpdateSettings,
  onScenarioChange,
  onTogglePause,
  onToggleSimulateDrop,
  onForcePoll,
  onInjectJson,
  onClearLogs,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customJson, setCustomJson] = useState(SAMPLE_FLAT_JSON);
  const [injectMsg, setInjectMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const activeMeta = ADAPTER_REGISTRY[adapterKind].metadata;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {/* Inverter Company & Model */}
      <section className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111720]">
        <h2 className="text-xl font-light text-slate-900 dark:text-slate-50">
          Inverter Details
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Displayed on the main dashboard header and power-flow hub.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Company / Brand
            </span>
            <input
              type="text"
              value={identity.manufacturer}
              onChange={(e) => onUpdateIdentity({ manufacturer: e.target.value })}
              placeholder="e.g. Deye, Sunsynk, Growatt"
              className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
          <label>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Model Name
            </span>
            <input
              type="text"
              value={identity.model}
              onChange={(e) => onUpdateIdentity({ model: e.target.value })}
              placeholder="e.g. SUN-6K-SG03LP1-EU"
              className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {BRAND_PRESETS.map((preset) => (
            <button
              key={preset.model}
              type="button"
              onClick={() => onUpdateIdentity(preset)}
              className={`border px-2.5 py-1 text-xs transition-colors ${
                identity.manufacturer === preset.manufacturer && identity.model === preset.model
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {preset.manufacturer}
            </button>
          ))}
        </div>
      </section>

      {/* Live Updates & Connection */}
      <section className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111720]">
        <h2 className="text-xl font-light text-slate-900 dark:text-slate-50">
          Updates & Data Source
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Refresh Speed
            </span>
            <div className="mt-1.5 flex items-center bg-slate-100 p-0.5 dark:bg-slate-800">
              {([5, 7, 10] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateSettings({ pollIntervalSec: sec })}
                  className={`flex-1 py-2 text-xs font-medium tabular-nums transition-colors ${
                    settings.pollIntervalSec === sec
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1A2432] dark:text-slate-50'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <label>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Data Source (Read-only)
            </span>
            <select
              value={adapterKind}
              onChange={(e) => onSelectAdapter(e.target.value as AdapterKind)}
              className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {ADAPTER_ORDER.map((k) => (
                <option key={k} value={k}>
                  {ADAPTER_REGISTRY[k].metadata.name}
                </option>
              ))}
            </select>
          </label>

          {adapterKind === 'mock_json' ? (
            <label className="sm:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Test Scenario
              </span>
              <select
                value={adapterConfig.scenario}
                onChange={(e) => onScenarioChange(e.target.value as SolarScenario)}
                className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {(Object.keys(SCENARIO_LABELS) as SolarScenario[]).map((s) => (
                  <option key={s} value={s}>
                    {SCENARIO_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="sm:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Local Endpoint ({activeMeta.protocol})
              </span>
              <input
                type="text"
                value={adapterConfig.endpointUrl}
                onChange={(e) => onUpdateConfig({ endpointUrl: e.target.value })}
                className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          )}
        </div>

        {/* Quick diagnostic actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onForcePoll}
            className="inline-flex items-center gap-1.5 border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Now
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-1.5 border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {isPaused ? 'Resume Updates' : 'Pause Updates'}
          </button>
          <button
            type="button"
            onClick={onToggleSimulateDrop}
            className={`inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-medium ${
              simulateDrop
                ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <ZapOff className="h-3.5 w-3.5" />
            {simulateDrop ? 'Restore Connection' : 'Test Disconnect Warning'}
          </button>
        </div>
      </section>

      {/* Collapsible Advanced Options */}
      <section className="border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111720]">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/40"
        >
          <span>Advanced settings & connection log</span>
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showAdvanced && (
          <div className="space-y-6 border-t border-slate-200 p-6 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Stale warning (sec)
                </span>
                <input
                  type="number"
                  min={10}
                  max={120}
                  value={settings.staleThresholdSec}
                  onChange={(e) =>
                    onUpdateSettings({ staleThresholdSec: Number(e.target.value) || 15 })
                  }
                  className="mt-1 w-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Initial backoff (sec)
                </span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={settings.initialBackoffSec}
                  onChange={(e) =>
                    onUpdateSettings({ initialBackoffSec: Number(e.target.value) || 2 })
                  }
                  className="mt-1 w-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Max auto-retries
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={settings.maxRetries}
                  onChange={(e) =>
                    onUpdateSettings({ maxRetries: Number(e.target.value) || 5 })
                  }
                  className="mt-1 w-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>

            {/* Custom JSON Test */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Test custom JSON reading
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const r = onInjectJson(customJson);
                    setInjectMsg(
                      r.ok
                        ? { ok: true, text: 'Applied to dashboard.' }
                        : { ok: false, text: r.error }
                    );
                  }}
                  className="bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950"
                >
                  Apply JSON
                </button>
              </div>
              <textarea
                value={customJson}
                onChange={(e) => {
                  setCustomJson(e.target.value);
                  setInjectMsg(null);
                }}
                rows={6}
                spellCheck={false}
                className="w-full border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F16]"
              />
              {injectMsg && (
                <p
                  className={`mt-1.5 text-xs ${
                    injectMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {injectMsg.text}
                </p>
              )}
            </div>

            {/* Compact Recent Log */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Recent connection events
                </span>
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>
              <div className="thin-scrollbar max-h-48 divide-y divide-slate-100 overflow-y-auto border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {logs.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">No events logged.</div>
                ) : (
                  logs.slice(0, 15).map((entry) => (
                    <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {entry.event}
                        </span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">{entry.detail}</span>
                      </div>
                      <span className="shrink-0 tabular-nums text-slate-400">
                        {formatClock(entry.timestampMs)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
