import { HistoryPoint, InverterSnapshot, ParsedDailyTotals } from '../types/inverter';

export function formatWatts(watts: number, showSign = false): string {
  const abs = Math.abs(Math.round(watts));
  const prefix = showSign ? (watts > 0 ? '+' : watts < 0 ? '−' : '') : watts < 0 ? '−' : '';
  return `${prefix}${abs.toLocaleString('en-US')}`;
}

export function formatKw(watts: number, decimals = 2): string {
  return (watts / 1000).toFixed(decimals);
}

export function formatClock(tsMs: number | null, withMs = false): string {
  if (!tsMs) return '--:--:--';
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  if (!withMs) return `${hh}:${mm}:${ss}`;
  const tenths = Math.floor(d.getMilliseconds() / 100);
  return `${hh}:${mm}:${ss}.${tenths}`;
}

export function formatShortTime(tsMs: number, includeSeconds = false): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!includeSeconds) return `${hh}:${mm}`;
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatRelativeAge(ageSeconds: number | null): string {
  if (ageSeconds === null || ageSeconds < 0) return 'never';
  if (ageSeconds < 2) return 'just now';
  if (ageSeconds < 60) return `${Math.floor(ageSeconds)}s ago`;
  const mins = Math.floor(ageSeconds / 60);
  const secs = Math.floor(ageSeconds % 60);
  if (mins < 60) return `${mins}m ${secs}s ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes <= 0) return 'At target';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function computeDailyTotals(snapshot: InverterSnapshot | null): ParsedDailyTotals {
  if (!snapshot) {
    return {
      pvKwh: 0,
      loadKwh: 0,
      gridImportKwh: 0,
      gridExportKwh: 0,
      battChargeKwh: 0,
      battDischargeKwh: 0,
      selfSufficiencyPercent: 0,
      selfConsumptionPercent: 0,
    };
  }
  const loadKwh = Math.max(0.01, snapshot.load.dailyKwh);
  const pvKwh = Math.max(0, snapshot.pv.dailyKwh);
  const selfSufficiency = Math.max(
    0,
    Math.min(100, ((loadKwh - snapshot.grid.dailyImportKwh) / loadKwh) * 100)
  );
  const selfConsumption =
    pvKwh <= 0.01
      ? 0
      : Math.max(0, Math.min(100, ((pvKwh - snapshot.grid.dailyExportKwh) / pvKwh) * 100));

  return {
    pvKwh,
    loadKwh,
    gridImportKwh: snapshot.grid.dailyImportKwh,
    gridExportKwh: snapshot.grid.dailyExportKwh,
    battChargeKwh: snapshot.battery.dailyChargeKwh,
    battDischargeKwh: snapshot.battery.dailyDischargeKwh,
    selfSufficiencyPercent: Math.round(selfSufficiency * 10) / 10,
    selfConsumptionPercent: Math.round(selfConsumption * 10) / 10,
  };
}

export function exportHistoryToCsv(points: HistoryPoint[], rangeLabel: string): void {
  const header = [
    'timestamp_iso',
    'pv_watts',
    'battery_watts_signed',
    'grid_watts_signed',
    'load_watts',
    'soc_percent',
    'battery_voltage',
    'heatsink_temp_c',
    'adapter_source',
  ].join(',');

  const rows = points.map((p) =>
    [
      new Date(p.timestampMs).toISOString(),
      p.pvWatts,
      p.batteryWatts,
      p.gridWatts,
      p.loadWatts,
      p.socPercent,
      p.batteryVoltage,
      p.heatsinkTempC,
      p.source,
    ].join(',')
  );

  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `helios-6kw-${rangeLabel}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
