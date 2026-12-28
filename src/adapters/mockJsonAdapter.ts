import {
  AdapterConfig,
  AdapterKind,
  AdapterMetadata,
  BATTERY_CAPACITY_KWH,
  BatteryState,
  GridState,
  HistoryPoint,
  InverterDataAdapter,
  InverterMode,
  InverterSnapshot,
  RATED_INVERTER_WATTS,
  SolarScenario,
  TimeRange,
} from '../types/inverter';

interface MockJsonWirePayload {
  schema: 'helios.telemetry.v1';
  readOnly: true;
  ts: string;
  tsMs: number;
  device: {
    manufacturer?: string;
    model: string;
    ratedW: number;
    serial: string;
    fw: string;
    mode: InverterMode;
    uptimeH: number;
    faultCode: number;
  };
  pv: {
    pv1: { w: number; v: number; a: number };
    pv2: { w: number; v: number; a: number };
    dailyKwh: number;
    peakW: number;
  };
  battery: {
    powerW: number; // + charging, - discharging
    socPct: number;
    voltageV: number;
    currentA: number;
    tempC: number;
    cellDeltaMv: number;
    capacityKwh: number;
    dailyChargeKwh: number;
    dailyDischargeKwh: number;
  };
  grid: {
    powerW: number; // + importing, - exporting
    voltageV: number;
    freqHz: number;
    pf: number;
    islanded: boolean;
    dailyImportKwh: number;
    dailyExportKwh: number;
  };
  load: {
    essentialW: number;
    nonEssentialW: number;
    dailyKwh: number;
    peakW: number;
  };
  thermals: {
    heatsinkC: number;
    ambientC: number;
    dcBusV: number;
    efficiencyPct: number;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function deriveBatteryState(powerWatts: number): BatteryState {
  if (powerWatts > 30) return 'charging';
  if (powerWatts < -30) return 'discharging';
  return 'idle';
}

function deriveGridState(powerWatts: number, islanded: boolean): GridState {
  if (islanded) return 'islanded';
  if (powerWatts > 25) return 'importing';
  if (powerWatts < -25) return 'exporting';
  return 'idle';
}

function estimateMinutesToTarget(
  socPercent: number,
  powerWatts: number,
  capacityKwh: number
): number | null {
  if (Math.abs(powerWatts) < 120) return null;
  if (powerWatts > 0) {
    const remainingKwh = ((100 - socPercent) / 100) * capacityKwh;
    if (remainingKwh <= 0.05) return 0;
    return Math.round((remainingKwh / (powerWatts / 1000)) * 60);
  }
  const reserveSoc = 15;
  const usableKwh = ((socPercent - reserveSoc) / 100) * capacityKwh;
  if (usableKwh <= 0.05) return 0;
  return Math.round((usableKwh / (Math.abs(powerWatts) / 1000)) * 60);
}

function wireToSnapshot(
  wire: MockJsonWirePayload,
  source: AdapterKind,
  rawJson: string
): InverterSnapshot {
  const pvTotal = Math.round(wire.pv.pv1.w + wire.pv.pv2.w);
  const loadTotal = Math.round(wire.load.essentialW + wire.load.nonEssentialW);
  const battPower = Math.round(wire.battery.powerW);
  const gridPower = wire.grid.islanded ? 0 : Math.round(wire.grid.powerW);

  return {
    timestampMs: wire.tsMs,
    source,
    manufacturer: wire.device.manufacturer || 'Deye',
    model: wire.device.model || 'SUN-6K-SG03LP1-EU',
    ratedWatts: wire.device.ratedW || RATED_INVERTER_WATTS,
    mode: wire.device.mode,
    pv: {
      totalWatts: pvTotal,
      strings: [
        {
          id: 'pv1',
          label: 'PV1 South',
          watts: Math.round(wire.pv.pv1.w),
          voltage: round1(wire.pv.pv1.v),
          current: round2(wire.pv.pv1.a),
        },
        {
          id: 'pv2',
          label: 'PV2 West',
          watts: Math.round(wire.pv.pv2.w),
          voltage: round1(wire.pv.pv2.v),
          current: round2(wire.pv.pv2.a),
        },
      ],
      dailyKwh: round2(wire.pv.dailyKwh),
      peakWattsToday: Math.round(wire.pv.peakW),
    },
    battery: {
      powerWatts: battPower,
      socPercent: round1(clamp(wire.battery.socPct, 0, 100)),
      voltage: round2(wire.battery.voltageV),
      current: round1(wire.battery.currentA),
      temperatureC: round1(wire.battery.tempC),
      cellDeltaMv: Math.round(wire.battery.cellDeltaMv),
      capacityKwh: wire.battery.capacityKwh || BATTERY_CAPACITY_KWH,
      state: deriveBatteryState(battPower),
      dailyChargeKwh: round2(wire.battery.dailyChargeKwh),
      dailyDischargeKwh: round2(wire.battery.dailyDischargeKwh),
      estMinutesToTarget: estimateMinutesToTarget(
        wire.battery.socPct,
        battPower,
        wire.battery.capacityKwh || BATTERY_CAPACITY_KWH
      ),
    },
    grid: {
      powerWatts: gridPower,
      voltage: wire.grid.islanded ? 0 : round1(wire.grid.voltageV),
      frequencyHz: wire.grid.islanded ? 0 : round2(wire.grid.freqHz),
      powerFactor: wire.grid.islanded ? 0 : round2(wire.grid.pf),
      state: deriveGridState(gridPower, wire.grid.islanded),
      dailyImportKwh: round2(wire.grid.dailyImportKwh),
      dailyExportKwh: round2(wire.grid.dailyExportKwh),
    },
    load: {
      totalWatts: loadTotal,
      essentialWatts: Math.round(wire.load.essentialW),
      nonEssentialWatts: Math.round(wire.load.nonEssentialW),
      dailyKwh: round2(wire.load.dailyKwh),
      peakWattsToday: Math.round(wire.load.peakW),
    },
    inverter: {
      efficiencyPercent: round1(wire.thermals.efficiencyPct),
      heatsinkTempC: round1(wire.thermals.heatsinkC),
      ambientTempC: round1(wire.thermals.ambientC),
      dcBusVoltage: round1(wire.thermals.dcBusV),
      firmwareVersion: wire.device.fw,
      serialMasked: wire.device.serial,
      uptimeHours: round1(wire.device.uptimeH),
      faultCode: wire.device.faultCode,
    },
    rawJson,
  };
}

/**
 * Validates and converts arbitrary JSON (either the native Helios wire schema
 * or a simplified flat snapshot) into an immutable InverterSnapshot.
 */
export function parseInverterJson(
  rawJson: string,
  source: AdapterKind = 'mock_json'
): { ok: true; snapshot: InverterSnapshot } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<MockJsonWirePayload> & Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Payload must be a JSON object.' };
    }

    // Native Helios wire format
    if (parsed.schema === 'helios.telemetry.v1' && parsed.pv && parsed.battery && parsed.grid && parsed.load) {
      const wire = parsed as MockJsonWirePayload;
      if (
        typeof wire.pv.pv1?.w !== 'number' ||
        typeof wire.battery.socPct !== 'number' ||
        typeof wire.load.essentialW !== 'number'
      ) {
        return { ok: false, error: 'Missing required numeric telemetry fields (pv1.w, socPct, essentialW).' };
      }
      return { ok: true, snapshot: wireToSnapshot(wire, source, rawJson) };
    }

    // Flexible flat JSON format (helpful for users testing custom HTTP/MQTT logger payloads)
    if (typeof parsed.pv_watts === 'number' || typeof parsed.pvWatts === 'number') {
      const pvW = Number(parsed.pv_watts ?? parsed.pvWatts ?? 0);
      const battW = Number(parsed.battery_watts ?? parsed.batteryWatts ?? 0);
      const soc = Number(parsed.soc_percent ?? parsed.socPercent ?? parsed.soc ?? 65);
      const gridW = Number(parsed.grid_watts ?? parsed.gridWatts ?? 0);
      const loadW = Number(
        parsed.load_watts ?? parsed.loadWatts ?? Math.max(0, pvW + gridW - battW)
      );
      const nowMs = typeof parsed.timestampMs === 'number' ? parsed.timestampMs : Date.now();
      const synthWire: MockJsonWirePayload = {
        schema: 'helios.telemetry.v1',
        readOnly: true,
        ts: new Date(nowMs).toISOString(),
        tsMs: nowMs,
        device: {
          manufacturer: String(parsed.manufacturer ?? 'Deye'),
          model: String(parsed.model ?? 'SUN-6K-SG03LP1-EU'),
          ratedW: RATED_INVERTER_WATTS,
          serial: 'HL26••••4829',
          fw: '2.4.18-local',
          mode: 'Self-Use',
          uptimeH: 412.5,
          faultCode: 0,
        },
        pv: {
          pv1: { w: pvW * 0.56, v: pvW > 20 ? 318 : 0, a: pvW > 20 ? (pvW * 0.56) / 318 : 0 },
          pv2: { w: pvW * 0.44, v: pvW > 20 ? 286 : 0, a: pvW > 20 ? (pvW * 0.44) / 286 : 0 },
          dailyKwh: Number(parsed.pv_daily_kwh ?? 18.4),
          peakW: Math.max(pvW, 4920),
        },
        battery: {
          powerW: battW,
          socPct: soc,
          voltageV: 50.8 + (soc / 100) * 3.6,
          currentA: battW / 52.4,
          tempC: 27.5,
          cellDeltaMv: 14,
          capacityKwh: BATTERY_CAPACITY_KWH,
          dailyChargeKwh: 6.2,
          dailyDischargeKwh: 4.1,
        },
        grid: {
          powerW: gridW,
          voltageV: 231.4,
          freqHz: 50.01,
          pf: 0.99,
          islanded: Boolean(parsed.islanded),
          dailyImportKwh: 3.1,
          dailyExportKwh: 7.6,
        },
        load: {
          essentialW: loadW * 0.62,
          nonEssentialW: loadW * 0.38,
          dailyKwh: 14.2,
          peakW: Math.max(loadW, 3840),
        },
        thermals: {
          heatsinkC: 38.4,
          ambientC: 24.2,
          dcBusV: 394.0,
          efficiencyPct: 96.4,
        },
      };
      return { ok: true, snapshot: wireToSnapshot(synthWire, source, JSON.stringify(parsed, null, 2)) };
    }

    return {
      ok: false,
      error: 'Unrecognized JSON schema. Expected "helios.telemetry.v1" or flat fields (pv_watts, battery_watts, soc_percent, grid_watts, load_watts).',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Failed to parse JSON.',
    };
  }
}

export class MockJsonInverterAdapter implements InverterDataAdapter {
  readonly metadata: AdapterMetadata = {
    kind: 'mock_json',
    name: 'Mock JSON Simulator',
    protocol: 'In-Memory JSON v1',
    transport: 'Simulated 5–10s Local Poll',
    readOnly: true,
    description:
      'Deterministic 6kW hybrid solar inverter telemetry generator emitting realistic dual-MPPT, LFP BMS, grid, and load JSON payloads.',
    defaultEndpoint: 'mock://local/helios-6kw.json',
    pollMode: 'polling',
    notes: [
      'Generates physically balanced power flows (PV + Grid Import + Batt Discharge ≈ Load + Grid Export + Batt Charge).',
      'Matches the exact wire format expected by the Kotlin MockJsonInverterAdapter.',
      'Zero external network requests; ideal for offline UI testing and fault simulation.',
    ],
  };

  private tick = 0;
  private socByScenario: Record<SolarScenario, number> = {
    clear_midday: 74.2,
    passing_clouds: 58.6,
    evening_peak: 68.4,
    grid_outage: 82.0,
    night_idle: 44.5,
  };
  private dailyPvKwh = 19.42;
  private dailyLoadKwh = 13.85;
  private dailyImportKwh = 2.64;
  private dailyExportKwh = 6.18;
  private dailyBattChargeKwh = 5.84;
  private dailyBattDischargeKwh = 3.79;
  private peakPvW = 5140;
  private peakLoadW = 4280;

  async readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot> {
    // Realistic LAN polling round-trip latency (90-240ms)
    const latencyMs = 95 + Math.round(Math.random() * 145);
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(resolve, latencyMs);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timeout);
          reject(new DOMException('Polling request aborted', 'AbortError'));
        },
        { once: true }
      );
    });

    this.tick += 1;
    const scenario = config.scenario;
    const nowMs = Date.now();
    const wave = Math.sin(this.tick * 0.45);
    const wave2 = Math.cos(this.tick * 0.27);
    const jitter = (amp: number) => (Math.random() - 0.5) * 2 * amp;

    let pvTotal = 0;
    let loadTotal = 1650;
    let islanded = false;
    let mode: InverterMode = 'Self-Use';

    switch (scenario) {
      case 'clear_midday':
        pvTotal = clamp(4680 + wave * 240 + jitter(95), 3900, 5650);
        loadTotal = clamp(1820 + wave2 * 260 + jitter(85), 1150, 3100);
        mode = 'Self-Use';
        break;
      case 'passing_clouds': {
        const cloudDip = Math.sin(this.tick * 0.35) > 0.3 ? 0.38 : 1.0;
        pvTotal = clamp((3850 * cloudDip) + wave * 320 + jitter(140), 750, 5100);
        loadTotal = clamp(2380 + wave2 * 380 + jitter(120), 1400, 3900);
        mode = 'Self-Use';
        break;
      }
      case 'evening_peak':
        pvTotal = clamp(420 + wave * 90 + jitter(35), 110, 820);
        loadTotal = clamp(3460 + wave2 * 410 + jitter(130), 2400, 4800);
        mode = 'Time-of-Use';
        break;
      case 'grid_outage':
        pvTotal = clamp(2950 + wave * 210 + jitter(90), 2100, 3900);
        loadTotal = clamp(1540 + wave2 * 220 + jitter(65), 980, 2400);
        islanded = true;
        mode = 'Backup (EPS)';
        break;
      case 'night_idle':
        pvTotal = 0;
        loadTotal = clamp(680 + wave2 * 95 + jitter(40), 420, 1080);
        mode = 'Self-Use';
        break;
    }

    // Power-balance solver: pv + grid(+import/-export) - batt(+charge/-discharge) = load
    let soc = this.socByScenario[scenario];
    const netSurplus = pvTotal - loadTotal;
    let battPower = 0;
    let gridPower = 0;

    if (islanded) {
      // Off-grid: battery must absorb surplus or cover deficit completely
      battPower = clamp(netSurplus, -3800, 3800);
      if (battPower > 0 && soc >= 98.5) {
        pvTotal = loadTotal;
        battPower = 0;
      }
      gridPower = 0;
    } else if (netSurplus > 0) {
      // Charge battery first up to 2800W (or less near full), export excess
      const maxCharge = soc > 94 ? 650 : soc > 85 ? 1650 : 2850;
      if (soc < 98.8) {
        battPower = Math.min(netSurplus, maxCharge);
        gridPower = -(netSurplus - battPower); // negative = export
      } else {
        battPower = 0;
        gridPower = -netSurplus;
      }
    } else {
      // Deficit: discharge battery down to reserve (15%), then pull from grid
      const deficit = -netSurplus;
      const maxDischarge = soc > 25 ? 3200 : soc > 16 ? 1200 : 0;
      if (soc > 15.5) {
        const discharge = Math.min(deficit, maxDischarge);
        battPower = -discharge;
        gridPower = Math.max(0, deficit - discharge);
      } else {
        battPower = 0;
        gridPower = deficit;
      }
    }

    // Tiny realistic grid regulation trickle (~15-35W) unless islanded
    if (!islanded && Math.abs(gridPower) < 10) {
      gridPower = Math.round(jitter(28));
    }

    // Evolve SOC gently (~6 seconds simulated step)
    const dtHours = 6 / 3600;
    const deltaSoc = ((battPower * 0.96) / 1000 * dtHours / BATTERY_CAPACITY_KWH) * 100;
    soc = clamp(soc + deltaSoc, 12, 99.6);
    this.socByScenario[scenario] = soc;

    // Accumulate daily totals smoothly
    this.dailyPvKwh += (pvTotal / 1000) * dtHours;
    this.dailyLoadKwh += (loadTotal / 1000) * dtHours;
    if (gridPower > 0) this.dailyImportKwh += (gridPower / 1000) * dtHours;
    if (gridPower < 0) this.dailyExportKwh += (Math.abs(gridPower) / 1000) * dtHours;
    if (battPower > 0) this.dailyBattChargeKwh += (battPower / 1000) * dtHours;
    if (battPower < 0) this.dailyBattDischargeKwh += (Math.abs(battPower) / 1000) * dtHours;
    if (pvTotal > this.peakPvW) this.peakPvW = pvTotal;
    if (loadTotal > this.peakLoadW) this.peakLoadW = loadTotal;

    const pv1Share = 0.56 + wave * 0.02;
    const pv1W = pvTotal > 0 ? pvTotal * pv1Share : 0;
    const pv2W = pvTotal > 0 ? pvTotal - pv1W : 0;
    const pv1V = pv1W > 15 ? clamp(314 + pv1W * 0.008 + jitter(2.5), 180, 385) : 0;
    const pv2V = pv2W > 15 ? clamp(282 + pv2W * 0.009 + jitter(2.5), 175, 365) : 0;

    // LFP 16S voltage curve (49.6V..54.4V plus internal resistance IR shift)
    const ocv = 50.1 + (soc / 100) * 3.45;
    const packV = clamp(ocv + (battPower / 3000) * 0.85 + jitter(0.08), 47.2, 56.2);
    const packA = battPower / packV;
    const battTemp = clamp(25.2 + Math.abs(battPower) * 0.0014 + jitter(0.2), 20, 44);
    const inverterLoad = Math.max(pvTotal, loadTotal);
    const efficiency = inverterLoad < 100 ? 0 : clamp(94.1 + (inverterLoad / 6000) * 3.2 - Math.abs(wave) * 0.25, 89.5, 97.6);
    const heatsink = clamp(27.5 + (inverterLoad / 6000) * 24.5 + jitter(0.3), 24, 64);

    const essentialRatio = islanded ? 1.0 : 0.62;
    const essentialW = Math.round(loadTotal * essentialRatio);
    const nonEssentialW = Math.max(0, Math.round(loadTotal - essentialW));

    const wire: MockJsonWirePayload = {
      schema: 'helios.telemetry.v1',
      readOnly: true,
      ts: new Date(nowMs).toISOString(),
      tsMs: nowMs,
      device: {
        manufacturer: 'Deye',
        model: 'SUN-6K-SG03LP1-EU',
        ratedW: RATED_INVERTER_WATTS,
        serial: config.serialNumber || 'HL26••••4829',
        fw: '2.4.18-local',
        mode,
        uptimeH: round1(412.6 + this.tick * 0.002),
        faultCode: 0,
      },
      pv: {
        pv1: {
          w: Math.round(pv1W),
          v: round1(pv1V),
          a: pv1V > 0 ? round2(pv1W / pv1V) : 0,
        },
        pv2: {
          w: Math.round(pv2W),
          v: round1(pv2V),
          a: pv2V > 0 ? round2(pv2W / pv2V) : 0,
        },
        dailyKwh: round2(this.dailyPvKwh),
        peakW: Math.round(this.peakPvW),
      },
      battery: {
        powerW: Math.round(battPower),
        socPct: round1(soc),
        voltageV: round2(packV),
        currentA: round1(packA),
        tempC: round1(battTemp),
        cellDeltaMv: Math.round(clamp(10 + Math.abs(packA) * 0.25 + jitter(2), 6, 38)),
        capacityKwh: BATTERY_CAPACITY_KWH,
        dailyChargeKwh: round2(this.dailyBattChargeKwh),
        dailyDischargeKwh: round2(this.dailyBattDischargeKwh),
      },
      grid: {
        powerW: Math.round(gridPower),
        voltageV: islanded ? 0 : round1(230.6 + jitter(1.9)),
        freqHz: islanded ? 0 : round2(50.0 + jitter(0.04)),
        pf: islanded ? 0 : round2(clamp(0.985 + jitter(0.012), 0.94, 1.0)),
        islanded,
        dailyImportKwh: round2(this.dailyImportKwh),
        dailyExportKwh: round2(this.dailyExportKwh),
      },
      load: {
        essentialW,
        nonEssentialW,
        dailyKwh: round2(this.dailyLoadKwh),
        peakW: Math.round(this.peakLoadW),
      },
      thermals: {
        heatsinkC: round1(heatsink),
        ambientC: round1(23.8 + jitter(0.25)),
        dcBusV: round1(392.4 + (pvTotal / 6000) * 14.5 + jitter(1.2)),
        efficiencyPct: round1(efficiency),
      },
    };

    return wireToSnapshot(wire, 'mock_json', JSON.stringify(wire, null, 2));
  }

  async getHistory(range: TimeRange, config: AdapterConfig): Promise<HistoryPoint[]> {
    const nowMs = Date.now();
    const scenario = config.scenario;
    const points: HistoryPoint[] = [];

    if (range === 'live') {
      // Seed 30 points spanning ~3 minutes at 6s intervals
      const count = 30;
      const stepMs = 6000;
      for (let i = count - 1; i >= 0; i--) {
        const ts = nowMs - i * stepMs;
        const p = synthesizePointAt(ts, scenario, i * 0.28, 'mock_json');
        points.push(p);
      }
      return points;
    }

    if (range === '1h') {
      const count = 60;
      const stepMs = 60_000;
      for (let i = count - 1; i >= 0; i--) {
        const ts = nowMs - i * stepMs;
        const phase = i / 60;
        const solarFactor =
          scenario === 'night_idle'
            ? 0
            : scenario === 'evening_peak'
            ? clamp(0.14 + phase * 0.16, 0.04, 0.35)
            : scenario === 'passing_clouds'
            ? clamp(0.68 + Math.sin(i * 0.42) * 0.32, 0.2, 0.96)
            : 0.84 + Math.sin(phase * Math.PI) * 0.14;
        const pv = Math.round(solarFactor * 5100 + Math.sin(i * 0.9) * 110);
        const load = Math.round(
          (scenario === 'evening_peak' ? 3200 : scenario === 'night_idle' ? 680 : 1850) +
            Math.sin(i * 0.35) * 420 +
            Math.cos(i * 0.8) * 140
        );
        const net = pv - load;
        const batt =
          scenario === 'grid_outage'
            ? clamp(net, -3500, 3500)
            : net > 0
            ? Math.min(net, 2600)
            : -Math.min(-net, 2400);
        const grid = scenario === 'grid_outage' ? 0 : Math.round(load + batt - pv);
        const soc = clamp(
          (scenario === 'night_idle' ? 48 : scenario === 'grid_outage' ? 76 : 64) +
            (1 - phase) * (batt > 0 ? 11 : -8),
          16,
          98
        );
        points.push({
          timestampMs: ts,
          pvWatts: Math.max(0, pv),
          batteryWatts: Math.round(batt),
          gridWatts: grid,
          loadWatts: Math.max(300, load),
          socPercent: round1(soc),
          batteryVoltage: round2(50.3 + (soc / 100) * 3.4),
          heatsinkTempC: round1(28 + (Math.max(pv, load) / 6000) * 23),
          source: 'mock_json',
        });
      }
      return points;
    }

    // 24h: 96 points at 15-minute resolution showing realistic full solar bell curve
    const count = 96;
    const stepMs = 15 * 60_000;
    let soc = 46;
    for (let i = count - 1; i >= 0; i--) {
      const ts = nowMs - i * stepMs;
      const d = new Date(ts);
      const hour = d.getHours() + d.getMinutes() / 60;
      const daylight = hour >= 6.0 && hour <= 19.2;
      const solarBell = daylight
        ? Math.pow(Math.sin(((hour - 6.0) / 13.2) * Math.PI), 1.45)
        : 0;
      const cloudNoise =
        scenario === 'passing_clouds'
          ? clamp(0.75 + Math.sin(i * 0.65) * 0.35, 0.25, 1.0)
          : 0.96 + Math.sin(i * 0.3) * 0.04;
      const pv = Math.max(0, Math.round(solarBell * 5450 * cloudNoise));

      // Residential double-peak load curve (morning + evening)
      const morningPeak = Math.exp(-Math.pow((hour - 7.8) / 1.5, 2)) * 1650;
      const middayBase = Math.exp(-Math.pow((hour - 13.0) / 3.0, 2)) * 1150;
      const eveningPeak = Math.exp(-Math.pow((hour - 19.5) / 2.4, 2)) * 2750;
      const load = Math.round(520 + morningPeak + middayBase + eveningPeak + Math.sin(i * 1.1) * 90);

      const net = pv - load;
      let batt = 0;
      let grid = 0;
      if (net > 0) {
        batt = soc < 98 ? Math.min(net, 2900) : 0;
        grid = -(net - batt);
      } else {
        const def = -net;
        batt = soc > 16 ? -Math.min(def, 2800) : 0;
        grid = Math.max(0, def + batt);
      }
      soc = clamp(soc + ((batt * 0.25) / 1000 / BATTERY_CAPACITY_KWH) * 100, 15, 99);
      points.push({
        timestampMs: ts,
        pvWatts: pv,
        batteryWatts: Math.round(batt),
        gridWatts: Math.round(grid),
        loadWatts: Math.max(300, load),
        socPercent: round1(soc),
        batteryVoltage: round2(50.2 + (soc / 100) * 3.45),
        heatsinkTempC: round1(25 + (Math.max(pv, load) / 6000) * 26),
        source: 'mock_json',
      });
    }
    return points;
  }

  validatePayload(rawJson: string) {
    return parseInverterJson(rawJson, 'mock_json');
  }
}

function synthesizePointAt(
  ts: number,
  scenario: SolarScenario,
  phase: number,
  source: AdapterKind
): HistoryPoint {
  const w1 = Math.sin(phase);
  const w2 = Math.cos(phase * 0.7);
  let pv = 4600 + w1 * 210;
  let load = 1850 + w2 * 220;
  let islanded = false;
  let baseSoc = 73.5;

  if (scenario === 'passing_clouds') {
    const dip = Math.sin(phase * 0.8) > 0.25 ? 0.42 : 1.0;
    pv = 3800 * dip + w1 * 240;
    load = 2350 + w2 * 310;
    baseSoc = 58.5;
  } else if (scenario === 'evening_peak') {
    pv = Math.max(0, 460 + w1 * 90);
    load = 3400 + w2 * 350;
    baseSoc = 69.0;
  } else if (scenario === 'grid_outage') {
    pv = 2900 + w1 * 180;
    load = 1520 + w2 * 190;
    islanded = true;
    baseSoc = 81.5;
  } else if (scenario === 'night_idle') {
    pv = 0;
    load = 680 + w2 * 90;
    baseSoc = 45.0;
  }

  const net = pv - load;
  const batt = islanded
    ? clamp(net, -3600, 3600)
    : net > 0
    ? Math.min(net, 2750)
    : -Math.min(-net, 2900);
  const grid = islanded ? 0 : Math.round(load + batt - pv);

  return {
    timestampMs: ts,
    pvWatts: Math.max(0, Math.round(pv)),
    batteryWatts: Math.round(batt),
    gridWatts: grid,
    loadWatts: Math.max(250, Math.round(load)),
    socPercent: round1(baseSoc - phase * 0.08),
    batteryVoltage: round2(50.3 + (baseSoc / 100) * 3.4),
    heatsinkTempC: round1(28 + (Math.max(pv, load) / 6000) * 23),
    source,
  };
}
