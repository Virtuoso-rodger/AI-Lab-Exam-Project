export type TimeRange = 'live' | '1h' | '24h';

export type ConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'stale'
  | 'reconnecting'
  | 'disconnected';

export type AdapterKind =
  | 'mock_json'
  | 'http_logger'
  | 'mqtt_ws'
  | 'solarman_v5'
  | 'modbus_tcp';

export type SolarScenario =
  | 'clear_midday'
  | 'passing_clouds'
  | 'evening_peak'
  | 'grid_outage'
  | 'night_idle';

export type InverterMode = 'Self-Use' | 'Time-of-Use' | 'Backup (EPS)' | 'Feed-In First';

export type GridState = 'importing' | 'exporting' | 'idle' | 'islanded';

export type BatteryState = 'charging' | 'discharging' | 'idle';

export type NavTab = 'dashboard' | 'graphs' | 'settings' | 'android';

export interface InverterIdentity {
  manufacturer: string;
  model: string;
}

export type LogSeverity = 'info' | 'warn' | 'error' | 'success';

export interface PvStringTelemetry {
  id: string;
  label: string;
  watts: number;
  voltage: number;
  current: number;
}

export interface InverterSnapshot {
  /** Unix epoch milliseconds when the inverter produced this reading */
  timestampMs: number;
  /** Source adapter identifier */
  source: AdapterKind;
  /** Inverter manufacturer & model name */
  manufacturer: string;
  model: string;
  /** Rated inverter capacity in watts (6000W for 6kW hybrid) */
  ratedWatts: number;
  mode: InverterMode;
  /** Solar PV generation */
  pv: {
    totalWatts: number;
    strings: [PvStringTelemetry, PvStringTelemetry];
    dailyKwh: number;
    peakWattsToday: number;
  };
  /** Battery storage (positive watts = charging, negative watts = discharging) */
  battery: {
    powerWatts: number;
    socPercent: number;
    voltage: number;
    current: number;
    temperatureC: number;
    cellDeltaMv: number;
    capacityKwh: number;
    state: BatteryState;
    dailyChargeKwh: number;
    dailyDischargeKwh: number;
    estMinutesToTarget: number | null;
  };
  /** Utility grid (positive watts = importing, negative watts = exporting) */
  grid: {
    powerWatts: number;
    voltage: number;
    frequencyHz: number;
    powerFactor: number;
    state: GridState;
    dailyImportKwh: number;
    dailyExportKwh: number;
  };
  /** Home AC consumption */
  load: {
    totalWatts: number;
    essentialWatts: number;
    nonEssentialWatts: number;
    dailyKwh: number;
    peakWattsToday: number;
  };
  /** Inverter internal health */
  inverter: {
    efficiencyPercent: number;
    heatsinkTempC: number;
    ambientTempC: number;
    dcBusVoltage: number;
    firmwareVersion: string;
    serialMasked: string;
    uptimeHours: number;
    faultCode: number;
  };
  /** Read-only raw JSON payload received from adapter */
  rawJson: string;
}

export interface HistoryPoint {
  timestampMs: number;
  pvWatts: number;
  /** Signed: positive = charging, negative = discharging */
  batteryWatts: number;
  /** Signed: positive = importing, negative = exporting */
  gridWatts: number;
  loadWatts: number;
  socPercent: number;
  batteryVoltage: number;
  heatsinkTempC: number;
  source: AdapterKind;
}

export interface AdapterMetadata {
  kind: AdapterKind;
  name: string;
  protocol: string;
  transport: string;
  readOnly: true;
  description: string;
  defaultEndpoint: string;
  pollMode: 'polling' | 'push_or_poll';
  notes: string[];
  registerSummary?: string;
}

export interface AdapterConfig {
  endpointUrl: string;
  timeoutMs: number;
  unitId: number;
  serialNumber: string;
  topicPrefix: string;
  scenario: SolarScenario;
}

export interface PollingSettings {
  pollIntervalSec: 5 | 7 | 10;
  staleThresholdSec: number;
  initialBackoffSec: number;
  maxBackoffSec: number;
  maxRetries: number;
}

export interface LogEntry {
  id: string;
  timestampMs: number;
  severity: LogSeverity;
  event: string;
  detail: string;
}

/**
 * Read-only data adapter contract.
 * Swap mock JSON for local logger HTTP polling, MQTT WebSocket,
 * Solarman V5, or Modbus TCP FC03 without modifying any UI code.
 * Write/control methods are intentionally excluded by design.
 */
export interface InverterDataAdapter {
  readonly metadata: AdapterMetadata;
  readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot>;
  getHistory(range: TimeRange, config: AdapterConfig): Promise<HistoryPoint[]>;
  validatePayload(rawJson: string): { ok: true; snapshot: InverterSnapshot } | { ok: false; error: string };
}

export interface ParsedDailyTotals {
  pvKwh: number;
  loadKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
  battChargeKwh: number;
  battDischargeKwh: number;
  selfSufficiencyPercent: number;
  selfConsumptionPercent: number;
}

export const RATED_INVERTER_WATTS = 6000;
export const BATTERY_CAPACITY_KWH = 10.24;
