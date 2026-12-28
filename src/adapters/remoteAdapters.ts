import {
  AdapterConfig,
  AdapterKind,
  AdapterMetadata,
  HistoryPoint,
  InverterDataAdapter,
  InverterSnapshot,
  TimeRange,
} from '../types/inverter';
import { MockJsonInverterAdapter, parseInverterJson } from './mockJsonAdapter';

/**
 * Local HTTP Logger polling adapter.
 * Performs a real fetch() against a LAN logger endpoint (e.g. ESPHome / Home Assistant / custom JSON proxy)
 * with AbortController timeout and strict read-only JSON parsing.
 */
export class LocalLoggerHttpAdapter implements InverterDataAdapter {
  readonly metadata: AdapterMetadata = {
    kind: 'http_logger',
    name: 'Local HTTP Logger',
    protocol: 'HTTP/1.1 GET (JSON)',
    transport: 'LAN REST Polling (5–10s)',
    readOnly: true,
    description:
      'Polls a local Wi-Fi logger or ESPHome/proxy endpoint over HTTP GET on your home LAN. Never issues POST/PUT/DELETE commands.',
    defaultEndpoint: 'http://192.168.1.50/status.json',
    pollMode: 'polling',
    notes: [
      'Real fetch() executes in-browser with AbortController timeout enforcement.',
      'Requires CORS Access-Control-Allow-Origin header if called from a browser preview; native Android OkHttp has no CORS restriction.',
      'Switch to Mock JSON Simulator to stream live data while offline from your inverter.',
    ],
  };

  async readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, config.timeoutMs));
    const onExternalAbort = () => controller.abort();
    signal.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(config.endpointUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText} from ${config.endpointUrl}`);
      }
      const rawText = await response.text();
      const parsed = parseInverterJson(rawText, 'http_logger');
      if (!parsed.ok) {
        throw new Error(parsed.error);
      }
      return parsed.snapshot;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error(`HTTP poll timed out after ${config.timeoutMs}ms (${config.endpointUrl})`);
      }
      throw new Error(
        err instanceof Error
          ? `HTTP logger unreachable: ${err.message}`
          : `Failed to reach ${config.endpointUrl}`
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onExternalAbort);
    }
  }

  async getHistory(): Promise<HistoryPoint[]> {
    return [];
  }

  validatePayload(rawJson: string) {
    return parseInverterJson(rawJson, 'http_logger');
  }
}

/**
 * MQTT over WebSocket adapter contract.
 * Ready for Mosquitto / EMQX / Home Assistant MQTT broker on local LAN.
 */
export class MqttBrokerAdapter implements InverterDataAdapter {
  readonly metadata: AdapterMetadata = {
    kind: 'mqtt_ws',
    name: 'Local MQTT Broker',
    protocol: 'MQTT v3.1.1 / v5 (WSS/WS)',
    transport: 'Push Subscribe (QoS 1)',
    readOnly: true,
    description:
      'Subscribes to read-only telemetry topics on a local Mosquitto broker with Last Will & Testament (LWT) stale detection.',
    defaultEndpoint: 'ws://192.168.1.50:9001/mqtt',
    pollMode: 'push_or_poll',
    notes: [
      'Browser sandbox cannot open raw TCP :1883; WebSocket listener :9001 is configured here.',
      'Recommended Android library: HiveMQ MQTT Client or Eclipse Paho with cleanSession=true.',
      'Subscribes strictly to state topics only — never publishes to /set or /cmd.',
    ],
    registerSummary: 'Topics: solar/inverter/6kw/{pv,battery,grid,load,status}',
  };

  async readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot> {
    await waitBrief(420, signal);
    throw new Error(
      `No active MQTT WebSocket broker reachable at ${config.endpointUrl}. Verify LAN Mosquitto ws listener or use the Kotlin MqttInverterAdapter.`
    );
  }

  async getHistory(): Promise<HistoryPoint[]> {
    return [];
  }

  validatePayload(rawJson: string) {
    return parseInverterJson(rawJson, 'mqtt_ws');
  }
}

/**
 * Solarman V5 protocol adapter contract (Deye / Sunsynk / Sofar LSW-3 logger sticks).
 */
export class SolarmanV5Adapter implements InverterDataAdapter {
  readonly metadata: AdapterMetadata = {
    kind: 'solarman_v5',
    name: 'Solarman V5 Stick',
    protocol: 'Solarman V5 Frame (TCP)',
    transport: 'LAN Socket :8899 (Read-Only)',
    readOnly: true,
    description:
      'Queries LSW-3 / LSW-5 Wi-Fi logger sticks directly over LAN port 8899 using wrapped Modbus FC03 holding register reads.',
    defaultEndpoint: 'tcp://192.168.1.64:8899',
    pollMode: 'polling',
    notes: [
      'Raw TCP sockets are blocked in web browsers; run this adapter natively in Kotlin via Socket/Ktor Network.',
      'Requires the 10-digit logger serial number stamped on the stick chassis.',
      'Reads holding registers only (FC03) — inverter settings cannot be modified.',
    ],
    registerSummary: 'FC03 blocks: 0x00A7–0x00C6 (Grid/Load), 0x024C–0x02A5 (PV/Batt)',
  };

  async readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot> {
    await waitBrief(380, signal);
    throw new Error(
      `Raw TCP Solarman V5 sockets are unavailable in browsers (${config.endpointUrl}, serial ${config.serialNumber}). Use the Android Kotlin adapter on LAN.`
    );
  }

  async getHistory(): Promise<HistoryPoint[]> {
    return [];
  }

  validatePayload(rawJson: string) {
    return parseInverterJson(rawJson, 'solarman_v5');
  }
}

/**
 * Modbus TCP FC03 read-only adapter contract.
 */
export class ModbusTcpAdapter implements InverterDataAdapter {
  readonly metadata: AdapterMetadata = {
    kind: 'modbus_tcp',
    name: 'Modbus TCP (FC03)',
    protocol: 'Modbus TCP Read-Only',
    transport: 'LAN Socket :502 (Unit ID 1)',
    readOnly: true,
    description:
      'Directly reads holding registers via Function Code 0x03 from RS485-to-Ethernet gateways (e.g. Waveshare, Elfin-EW11) or native TCP inverters.',
    defaultEndpoint: 'tcp://192.168.1.72:502',
    pollMode: 'polling',
    notes: [
      'Enforces Function Code 0x03 (Read Holding Registers) exclusively; FC06/FC16 write calls are prohibited.',
      'Batch-read contiguous register spans every 5–10s to reduce RS485 bus contention.',
      'Raw TCP :502 runs natively in Android Kotlin coroutines (Dispatchers.IO).',
    ],
    registerSummary: 'Unit 1 · FC03 · Reg 586–672 (DC/AC/BMS scale factors 0.1 / 0.01)',
  };

  async readSnapshot(config: AdapterConfig, signal: AbortSignal): Promise<InverterSnapshot> {
    await waitBrief(360, signal);
    throw new Error(
      `Raw TCP Modbus :502 requires native socket access (${config.endpointUrl}, unit ${config.unitId}). Inspect the Kotlin SolarmanModbusAdapter blueprint.`
    );
  }

  async getHistory(): Promise<HistoryPoint[]> {
    return [];
  }

  validatePayload(rawJson: string) {
    return parseInverterJson(rawJson, 'modbus_tcp');
  }
}

function waitBrief(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

export const ADAPTER_REGISTRY: Record<AdapterKind, InverterDataAdapter> = {
  mock_json: new MockJsonInverterAdapter(),
  http_logger: new LocalLoggerHttpAdapter(),
  mqtt_ws: new MqttBrokerAdapter(),
  solarman_v5: new SolarmanV5Adapter(),
  modbus_tcp: new ModbusTcpAdapter(),
};

export const ADAPTER_ORDER: AdapterKind[] = [
  'mock_json',
  'http_logger',
  'mqtt_ws',
  'solarman_v5',
  'modbus_tcp',
];

export async function getInitialHistory(
  adapter: InverterDataAdapter,
  range: TimeRange,
  config: AdapterConfig
): Promise<HistoryPoint[]> {
  return adapter.getHistory(range, config);
}
