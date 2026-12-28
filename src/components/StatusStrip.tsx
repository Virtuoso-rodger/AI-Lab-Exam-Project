import React from 'react';
import { AlertTriangle, Moon, Sun, WifiOff } from 'lucide-react';
import {
  ConnectionStatus,
  InverterIdentity,
  PollingSettings,
} from '../types/inverter';
import { formatClock, formatRelativeAge } from '../utils/formatters';

interface StatusStripProps {
  identity: InverterIdentity;
  status: ConnectionStatus;
  lastUpdatedMs: number | null;
  dataAgeSeconds: number | null;
  lastError: string | null;
  retryAttempt: number;
  nextRetryInSec: number | null;
  isPaused: boolean;
  simulateDrop: boolean;
  settings: PollingSettings;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onToggleSimulateDrop: () => void;
  onReconnect: () => void;
}

export const StatusStrip: React.FC<StatusStripProps> = ({
  identity,
  status,
  lastUpdatedMs,
  dataAgeSeconds,
  lastError,
  retryAttempt,
  nextRetryInSec,
  isPaused,
  simulateDrop,
  settings,
  darkMode,
  onToggleDarkMode,
  onToggleSimulateDrop,
  onReconnect,
}) => {
  const statusConfig = (() => {
    if (isPaused) {
      return { label: 'Paused', tone: 'text-slate-600 dark:text-slate-400', dot: 'bg-slate-400' };
    }
    switch (status) {
      case 'connected':
        return { label: 'Live', tone: 'text-emerald-700 dark:text-emerald-400', dot: 'bg-emerald-500' };
      case 'stale':
        return { label: 'Stale', tone: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500' };
      case 'reconnecting':
        return {
          label: `Reconnecting (${retryAttempt}/${settings.maxRetries})`,
          tone: 'text-amber-700 dark:text-amber-400',
          dot: 'bg-amber-500',
        };
      case 'disconnected':
        return { label: 'Disconnected', tone: 'text-rose-700 dark:text-rose-400', dot: 'bg-rose-500' };
      default:
        return { label: 'Connecting', tone: 'text-sky-700 dark:text-sky-400', dot: 'bg-sky-500' };
    }
  })();

  const showWarningBanner =
    status === 'stale' || status === 'reconnecting' || status === 'disconnected';

  return (
    <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1219]">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        {/* Prominent Inverter Company & Model */}
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h1 className="text-xl font-light tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            <span className="font-semibold">{identity.manufacturer}</span>{' '}
            <span>{identity.model}</span>
          </h1>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            6 kW Hybrid Inverter
          </span>
        </div>

        {/* Calm Live Status + Theme Toggle */}
        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-2 tabular-nums">
            <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${statusConfig.tone}`}>
              <span className={`inline-block h-2 w-2 rounded-full ${statusConfig.dot}`} aria-hidden="true" />
              {statusConfig.label}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
              Updated {formatRelativeAge(dataAgeSeconds)}
              <span className="hidden sm:inline"> ({formatClock(lastUpdatedMs)})</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Warning Banner (only shown when stale / reconnecting / disconnected) */}
      {showWarningBanner && (
        <div
          role="alert"
          className={`border-t px-4 py-2.5 sm:px-6 ${
            status === 'disconnected'
              ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {status === 'disconnected' ? (
                <WifiOff className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="font-medium">
                {status === 'disconnected'
                  ? 'Disconnected — showing last saved reading.'
                  : status === 'reconnecting'
                  ? `Connection lost — retrying${
                      nextRetryInSec !== null ? ` in ${nextRetryInSec}s` : ''
                    } (attempt ${retryAttempt}/${settings.maxRetries}).`
                  : `Data is stale — last update was ${formatRelativeAge(dataAgeSeconds)}.`}
              </span>
              {lastError && (
                <span className="hidden truncate opacity-75 md:inline">({lastError})</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {simulateDrop && (
                <button
                  type="button"
                  onClick={onToggleSimulateDrop}
                  className="border border-current/25 px-3 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Restore
                </button>
              )}
              <button
                type="button"
                onClick={onReconnect}
                className="bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                Reconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
