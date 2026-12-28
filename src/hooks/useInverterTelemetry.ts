import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ADAPTER_REGISTRY } from '../adapters/remoteAdapters';
import {
  AdapterConfig,
  AdapterKind,
  ConnectionStatus,
  HistoryPoint,
  InverterIdentity,
  InverterSnapshot,
  LogEntry,
  LogSeverity,
  PollingSettings,
  SolarScenario,
  TimeRange,
} from '../types/inverter';

const STORAGE_KEY_SETTINGS = 'helios_local_settings_v1';
const STORAGE_KEY_ADAPTER = 'helios_local_adapter_v1';
const STORAGE_KEY_IDENTITY = 'helios_local_identity_v1';

const DEFAULT_IDENTITY: InverterIdentity = {
  manufacturer: 'Deye',
  model: 'SUN-6K-SG03LP1-EU',
};

const DEFAULT_SETTINGS: PollingSettings = {
  pollIntervalSec: 5,
  staleThresholdSec: 15,
  initialBackoffSec: 2,
  maxBackoffSec: 30,
  maxRetries: 5,
};

const DEFAULT_CONFIG: AdapterConfig = {
  endpointUrl: ADAPTER_REGISTRY.mock_json.metadata.defaultEndpoint,
  timeoutMs: 4000,
  unitId: 1,
  serialNumber: 'HL26048291',
  topicPrefix: 'solar/inverter/6kw',
  scenario: 'clear_midday',
};

function loadSettings(): PollingSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PollingSettings>;
    const validInterval =
      parsed.pollIntervalSec === 5 || parsed.pollIntervalSec === 7 || parsed.pollIntervalSec === 10
        ? parsed.pollIntervalSec
        : DEFAULT_SETTINGS.pollIntervalSec;
    return {
      pollIntervalSec: validInterval,
      staleThresholdSec: Math.max(10, Math.min(120, Number(parsed.staleThresholdSec) || 15)),
      initialBackoffSec: Math.max(1, Math.min(15, Number(parsed.initialBackoffSec) || 2)),
      maxBackoffSec: Math.max(5, Math.min(120, Number(parsed.maxBackoffSec) || 30)),
      maxRetries: Math.max(1, Math.min(20, Number(parsed.maxRetries) || 5)),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadAdapterKind(): AdapterKind {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ADAPTER) as AdapterKind | null;
    if (raw && raw in ADAPTER_REGISTRY) return raw;
  } catch {
    // ignore storage errors
  }
  return 'mock_json';
}

function loadIdentity(): InverterIdentity {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_IDENTITY);
    if (!raw) return DEFAULT_IDENTITY;
    const parsed = JSON.parse(raw) as Partial<InverterIdentity>;
    return {
      manufacturer: parsed.manufacturer?.trim() || DEFAULT_IDENTITY.manufacturer,
      model: parsed.model?.trim() || DEFAULT_IDENTITY.model,
    };
  } catch {
    return DEFAULT_IDENTITY;
  }
}

function snapshotToHistoryPoint(s: InverterSnapshot): HistoryPoint {
  return {
    timestampMs: s.timestampMs,
    pvWatts: s.pv.totalWatts,
    batteryWatts: s.battery.powerWatts,
    gridWatts: s.grid.powerWatts,
    loadWatts: s.load.totalWatts,
    socPercent: s.battery.socPercent,
    batteryVoltage: s.battery.voltage,
    heatsinkTempC: s.inverter.heatsinkTempC,
    source: s.source,
  };
}

function makeLogId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface TelemetryControllerState {
  snapshot: InverterSnapshot | null;
  history: Record<TimeRange, HistoryPoint[]>;
  status: ConnectionStatus;
  lastUpdatedMs: number | null;
  lastError: string | null;
  dataAgeSeconds: number | null;
  isStale: boolean;
  lastLatencyMs: number | null;
  retryAttempt: number;
  nextRetryInSec: number | null;
  nextPollInSec: number | null;
  isPaused: boolean;
  simulateDrop: boolean;
  adapterKind: AdapterKind;
  adapterConfig: AdapterConfig;
  settings: PollingSettings;
  identity: InverterIdentity;
  logs: LogEntry[];
  consecutiveOk: number;
  setAdapterKind: (kind: AdapterKind) => void;
  updateAdapterConfig: (patch: Partial<AdapterConfig>) => void;
  updateSettings: (patch: Partial<PollingSettings>) => void;
  updateIdentity: (patch: Partial<InverterIdentity>) => void;
  setScenario: (scenario: SolarScenario) => void;
  togglePause: () => void;
  toggleSimulateDrop: () => void;
  reconnectNow: () => void;
  forcePollNow: () => void;
  injectJsonSnapshot: (rawJson: string) => { ok: true } | { ok: false; error: string };
  clearLogs: () => void;
}

export function useInverterTelemetry(): TelemetryControllerState {
  const [settings, setSettings] = useState<PollingSettings>(loadSettings);
  const [identity, setIdentity] = useState<InverterIdentity>(loadIdentity);
  const [adapterKind, setAdapterKindState] = useState<AdapterKind>(loadAdapterKind);
  const [adapterConfig, setAdapterConfig] = useState<AdapterConfig>(() => {
    const kind = loadAdapterKind();
    return {
      ...DEFAULT_CONFIG,
      endpointUrl: ADAPTER_REGISTRY[kind].metadata.defaultEndpoint,
    };
  });

  const [snapshot, setSnapshot] = useState<InverterSnapshot | null>(null);
  const [history, setHistory] = useState<Record<TimeRange, HistoryPoint[]>>({
    live: [],
    '1h': [],
    '24h': [],
  });
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [retryAttempt, setRetryAttempt] = useState<number>(0);
  const [nextRetryAtMs, setNextRetryAtMs] = useState<number | null>(null);
  const [nextPollAtMs, setNextPollAtMs] = useState<number | null>(null);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simulateDrop, setSimulateDrop] = useState<boolean>(false);
  const [consecutiveOk, setConsecutiveOk] = useState<number>(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Refs for stable async polling loop without stale closures
  const settingsRef = useRef(settings);
  const adapterKindRef = useRef(adapterKind);
  const configRef = useRef(adapterConfig);
  const pausedRef = useRef(isPaused);
  const simulateDropRef = useRef(simulateDrop);
  const lastUpdatedRef = useRef<number | null>(lastUpdatedMs);
  const retryAttemptRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);
  const staleLoggedRef = useRef<boolean>(false);
  const executePollRef = useRef<(manual?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    settingsRef.current = settings;
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    adapterKindRef.current = adapterKind;
    try {
      localStorage.setItem(STORAGE_KEY_ADAPTER, adapterKind);
    } catch {
      // ignore storage errors
    }
  }, [adapterKind]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_IDENTITY, JSON.stringify(identity));
    } catch {
      // ignore storage errors
    }
  }, [identity]);

  useEffect(() => {
    configRef.current = adapterConfig;
  }, [adapterConfig]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    simulateDropRef.current = simulateDrop;
  }, [simulateDrop]);

  useEffect(() => {
    lastUpdatedRef.current = lastUpdatedMs;
  }, [lastUpdatedMs]);

  const appendLog = useCallback((severity: LogSeverity, event: string, detail: string) => {
    if (!mountedRef.current) return;
    setLogs((prev) => [
      {
        id: makeLogId(),
        timestampMs: Date.now(),
        severity,
        event,
        detail,
      },
      ...prev.slice(0, 59),
    ]);
  }, []);

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Pre-seed history curves for active scenario when mock_json is initialized or scenario changes
  const seedHistory = useCallback(async (kind: AdapterKind, cfg: AdapterConfig) => {
    const adapter = ADAPTER_REGISTRY[kind];
    if (kind === 'mock_json') {
      const [live, h1, h24] = await Promise.all([
        adapter.getHistory('live', cfg),
        adapter.getHistory('1h', cfg),
        adapter.getHistory('24h', cfg),
      ]);
      if (mountedRef.current) {
        setHistory({ live, '1h': h1, '24h': h24 });
      }
    }
  }, []);

  const scheduleNextPoll = useCallback(
    (delayMs: number, isBackoff: boolean) => {
      clearScheduledTimer();
      if (pausedRef.current || !mountedRef.current) {
        setNextPollAtMs(null);
        setNextRetryAtMs(null);
        return;
      }
      const targetAt = Date.now() + delayMs;
      if (isBackoff) {
        setNextRetryAtMs(targetAt);
        setNextPollAtMs(null);
      } else {
        setNextPollAtMs(targetAt);
        setNextRetryAtMs(null);
      }
      timerRef.current = setTimeout(() => {
        void executePollRef.current(false);
      }, delayMs);
    },
    [clearScheduledTimer]
  );

  const executePoll = useCallback(
    async (manual = false) => {
      if (!mountedRef.current) return;
      if (pausedRef.current && !manual) return;

      activeAbortRef.current?.abort();
      const abortController = new AbortController();
      activeAbortRef.current = abortController;
      clearScheduledTimer();

      const kind = adapterKindRef.current;
      const adapter = ADAPTER_REGISTRY[kind];
      const cfg = configRef.current;
      const s = settingsRef.current;
      const startedAt = performance.now();

      if (retryAttemptRef.current === 0 && !lastUpdatedRef.current) {
        setStatus('connecting');
      }

      try {
        if (simulateDropRef.current) {
          await new Promise((r) => setTimeout(r, 260));
          throw new Error(
            `Simulated LAN link failure: socket timeout reaching ${adapter.metadata.defaultEndpoint}`
          );
        }

        const nextSnapshot = await adapter.readSnapshot(cfg, abortController.signal);
        if (!mountedRef.current || abortController.signal.aborted) return;

        const latency = Math.max(1, Math.round(performance.now() - startedAt));
        const wasRecovering = retryAttemptRef.current > 0 || status === 'reconnecting' || status === 'disconnected';
        retryAttemptRef.current = 0;
        staleLoggedRef.current = false;

        setSnapshot(nextSnapshot);
        setLastUpdatedMs(nextSnapshot.timestampMs);
        lastUpdatedRef.current = nextSnapshot.timestampMs;
        setLastLatencyMs(latency);
        setLastError(null);
        setRetryAttempt(0);
        setNextRetryAtMs(null);
        setStatus('connected');
        setConsecutiveOk((c) => c + 1);

        const pt = snapshotToHistoryPoint(nextSnapshot);
        setHistory((prev) => {
          const nextLive = [...prev.live.slice(-59), pt];
          const last1h = prev['1h'][prev['1h'].length - 1];
          const shouldAppend1h = !last1h || pt.timestampMs - last1h.timestampMs >= 55_000;
          const next1h = shouldAppend1h ? [...prev['1h'].slice(-59), pt] : [...prev['1h'].slice(0, -1), pt];
          const last24h = prev['24h'][prev['24h'].length - 1];
          const next24h =
            !last24h || pt.timestampMs - last24h.timestampMs >= 900_000
              ? [...prev['24h'].slice(-95), pt]
              : [...prev['24h'].slice(0, -1), pt];
          return { live: nextLive, '1h': next1h, '24h': next24h };
        });

        if (wasRecovering || manual) {
          appendLog(
            'success',
            wasRecovering ? 'Connection restored' : 'Manual poll succeeded',
            `${adapter.metadata.name} · PV ${nextSnapshot.pv.totalWatts}W · Batt ${nextSnapshot.battery.socPercent}% · ${latency}ms`
          );
        } else {
          appendLog(
            'info',
            'Snapshot received',
            `PV ${nextSnapshot.pv.totalWatts}W · Load ${nextSnapshot.load.totalWatts}W · SOC ${nextSnapshot.battery.socPercent}% · ${latency}ms`
          );
        }

        scheduleNextPoll(s.pollIntervalSec * 1000, false);
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;

        const message = err instanceof Error ? err.message : 'Unknown adapter error';
        setLastError(message);
        setConsecutiveOk(0);

        const nextAttempt = retryAttemptRef.current + 1;
        retryAttemptRef.current = nextAttempt;
        setRetryAttempt(nextAttempt);

        if (nextAttempt <= s.maxRetries) {
          // Exponential backoff with tiny jitter (±10%)
          const expDelay = Math.min(
            s.maxBackoffSec,
            s.initialBackoffSec * Math.pow(2, nextAttempt - 1)
          );
          const jitteredSec = Math.max(1, Math.round(expDelay * (0.9 + Math.random() * 0.2)));
          setStatus('reconnecting');
          appendLog(
            'warn',
            `Poll failed (retry ${nextAttempt}/${s.maxRetries})`,
            `${message} · Retrying in ${jitteredSec}s`
          );
          scheduleNextPoll(jitteredSec * 1000, true);
        } else {
          setStatus('disconnected');
          setNextRetryAtMs(null);
          setNextPollAtMs(null);
          appendLog(
            'error',
            'Auto-reconnect exhausted',
            `${message} · Stopped after ${s.maxRetries} attempts. Click Reconnect to retry.`
          );
        }
      }
    },
    [appendLog, clearScheduledTimer, scheduleNextPoll, status]
  );

  useEffect(() => {
    executePollRef.current = executePoll;
  }, [executePoll]);

  // 1-second watchdog clock for stale-data indicator & countdown displays
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setNowTickMs(now);

      if (lastUpdatedRef.current !== null && !pausedRef.current) {
        const ageSec = (now - lastUpdatedRef.current) / 1000;
        if (ageSec > settingsRef.current.staleThresholdSec) {
          setStatus((curr) => (curr === 'connected' ? 'stale' : curr));
          if (!staleLoggedRef.current) {
            staleLoggedRef.current = true;
            appendLog(
              'warn',
              'Data marked stale',
              `Last valid snapshot is ${Math.floor(ageSec)}s old (threshold: ${settingsRef.current.staleThresholdSec}s).`
            );
          }
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [appendLog]);

  // Initial mount: seed history and start first poll
  useEffect(() => {
    mountedRef.current = true;
    const initKind = adapterKindRef.current;
    const initCfg = configRef.current;
    appendLog('info', 'Adapter initialized', `${ADAPTER_REGISTRY[initKind].metadata.name} (read-only)`);
    void seedHistory(initKind, initCfg).then(() => {
      if (mountedRef.current) void executePollRef.current(false);
    });

    return () => {
      mountedRef.current = false;
      activeAbortRef.current?.abort();
      clearScheduledTimer();
    };
  }, [appendLog, clearScheduledTimer, seedHistory]);

  const setAdapterKind = useCallback(
    (kind: AdapterKind) => {
      if (kind === adapterKindRef.current) return;
      adapterKindRef.current = kind;
      setAdapterKindState(kind);
      const nextCfg: AdapterConfig = {
        ...configRef.current,
        endpointUrl: ADAPTER_REGISTRY[kind].metadata.defaultEndpoint,
      };
      configRef.current = nextCfg;
      setAdapterConfig(nextCfg);
      retryAttemptRef.current = 0;
      setRetryAttempt(0);
      setLastError(null);
      staleLoggedRef.current = false;
      setIsPaused(false);
      pausedRef.current = false;

      appendLog(
        'info',
        'Adapter swapped',
        `Switched read-only source to ${ADAPTER_REGISTRY[kind].metadata.name}`
      );
      if (kind === 'mock_json') {
        void seedHistory(kind, nextCfg);
      }
      void executePollRef.current(true);
    },
    [appendLog, seedHistory]
  );

  const updateAdapterConfig = useCallback((patch: Partial<AdapterConfig>) => {
    setAdapterConfig((prev) => {
      const next = { ...prev, ...patch };
      configRef.current = next;
      return next;
    });
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<PollingSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        settingsRef.current = next;
        if (patch.pollIntervalSec && !pausedRef.current && status === 'connected') {
          scheduleNextPoll(next.pollIntervalSec * 1000, false);
        }
        return next;
      });
      if (patch.pollIntervalSec) {
        appendLog('info', 'Poll interval updated', `Polling every ${patch.pollIntervalSec}s`);
      }
    },
    [appendLog, scheduleNextPoll, status]
  );

  const updateIdentity = useCallback((patch: Partial<InverterIdentity>) => {
    setIdentity((prev) => ({
      manufacturer: patch.manufacturer !== undefined ? patch.manufacturer : prev.manufacturer,
      model: patch.model !== undefined ? patch.model : prev.model,
    }));
  }, []);

  const setScenario = useCallback(
    (scenario: SolarScenario) => {
      setAdapterConfig((prev) => {
        const next = { ...prev, scenario };
        configRef.current = next;
        return next;
      });
      if (adapterKindRef.current === 'mock_json') {
        appendLog('info', 'Simulation scenario changed', scenario.replace(/_/g, ' '));
        void seedHistory('mock_json', { ...configRef.current, scenario }).then(() => {
          void executePollRef.current(true);
        });
      }
    },
    [appendLog, seedHistory]
  );

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      if (next) {
        clearScheduledTimer();
        setNextPollAtMs(null);
        setNextRetryAtMs(null);
        appendLog('info', 'Polling paused', 'Live readings held; stale timer will reflect age.');
      } else {
        appendLog('info', 'Polling resumed', `Resuming ${settingsRef.current.pollIntervalSec}s cycle`);
        retryAttemptRef.current = 0;
        setRetryAttempt(0);
        void executePollRef.current(true);
      }
      return next;
    });
  }, [appendLog, clearScheduledTimer]);

  const toggleSimulateDrop = useCallback(() => {
    setSimulateDrop((prev) => {
      const next = !prev;
      simulateDropRef.current = next;
      if (next) {
        appendLog(
          'warn',
          'Fault simulation armed',
          'Injecting LAN timeouts to test stale detection and exponential backoff.'
        );
        // Trigger a failure promptly so the user sees immediate response
        retryAttemptRef.current = 0;
        void executePollRef.current(true);
      } else {
        appendLog('success', 'Fault simulation cleared', 'Restoring adapter link...');
        retryAttemptRef.current = 0;
        setRetryAttempt(0);
        void executePollRef.current(true);
      }
      return next;
    });
  }, [appendLog]);

  const reconnectNow = useCallback(() => {
    retryAttemptRef.current = 0;
    setRetryAttempt(0);
    setLastError(null);
    setIsPaused(false);
    pausedRef.current = false;
    setStatus('connecting');
    appendLog('info', 'Manual reconnect', 'Resetting backoff counter and polling immediately.');
    void executePollRef.current(true);
  }, [appendLog]);

  const forcePollNow = useCallback(() => {
    appendLog('info', 'Manual poll requested', ADAPTER_REGISTRY[adapterKindRef.current].metadata.name);
    void executePollRef.current(true);
  }, [appendLog]);

  const injectJsonSnapshot = useCallback(
    (rawJson: string): { ok: true } | { ok: false; error: string } => {
      const adapter = ADAPTER_REGISTRY[adapterKindRef.current];
      const result = adapter.validatePayload(rawJson);
      if (!result.ok) {
        appendLog('error', 'JSON injection rejected', result.error);
        return result;
      }
      const next = { ...result.snapshot, timestampMs: Date.now() };
      setSnapshot(next);
      setLastUpdatedMs(next.timestampMs);
      lastUpdatedRef.current = next.timestampMs;
      setLastError(null);
      setStatus('connected');
      staleLoggedRef.current = false;
      const pt = snapshotToHistoryPoint(next);
      setHistory((prev) => ({
        ...prev,
        live: [...prev.live.slice(-59), pt],
      }));
      appendLog(
        'success',
        'Custom JSON injected',
        `PV ${next.pv.totalWatts}W · Batt ${next.battery.socPercent}% · Load ${next.load.totalWatts}W`
      );
      return { ok: true };
    },
    [appendLog]
  );

  const clearLogs = useCallback(() => setLogs([]), []);

  const dataAgeSeconds = useMemo(() => {
    if (lastUpdatedMs === null) return null;
    return Math.max(0, (nowTickMs - lastUpdatedMs) / 1000);
  }, [lastUpdatedMs, nowTickMs]);

  const isStale = dataAgeSeconds !== null && dataAgeSeconds > settings.staleThresholdSec;

  const nextRetryInSec = useMemo(() => {
    if (nextRetryAtMs === null) return null;
    return Math.max(0, Math.ceil((nextRetryAtMs - nowTickMs) / 1000));
  }, [nextRetryAtMs, nowTickMs]);

  const nextPollInSec = useMemo(() => {
    if (nextPollAtMs === null || isPaused) return null;
    return Math.max(0, Math.ceil((nextPollAtMs - nowTickMs) / 1000));
  }, [nextPollAtMs, nowTickMs, isPaused]);

  return {
    snapshot,
    history,
    status: isStale && status === 'connected' ? 'stale' : status,
    lastUpdatedMs,
    lastError,
    dataAgeSeconds,
    isStale,
    lastLatencyMs,
    retryAttempt,
    nextRetryInSec,
    nextPollInSec,
    isPaused,
    simulateDrop,
    adapterKind,
    adapterConfig,
    settings,
    identity,
    logs,
    consecutiveOk,
    setAdapterKind,
    updateAdapterConfig,
    updateSettings,
    updateIdentity,
    setScenario,
    togglePause,
    toggleSimulateDrop,
    reconnectNow,
    forcePollNow,
    injectJsonSnapshot,
    clearLogs,
  };
}
