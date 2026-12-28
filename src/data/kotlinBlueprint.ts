export interface KotlinSourceFile {
  path: string;
  title: string;
  summary: string;
  code: string;
}

export const KOTLIN_BLUEPRINT_FILES: KotlinSourceFile[] = [
  {
    path: 'model/InverterModels.kt',
    title: 'InverterModels.kt',
    summary: 'Immutable telemetry models, connection states, and time range enums.',
    code: `package com.helios.local.model

import kotlinx.serialization.Serializable

enum class TimeRange { LIVE, HOUR_1, HOUR_24 }

enum class ConnectionState {
    CONNECTING,
    CONNECTED,
    STALE,
    RECONNECTING,
    DISCONNECTED
}

enum class BatteryState { CHARGING, DISCHARGING, IDLE }
enum class GridState { IMPORTING, EXPORTING, IDLE, ISLANDED }

@Serializable
data class InverterSnapshot(
    val timestampMs: Long,
    val sourceName: String,
    val ratedWatts: Int = 6000,
    val pvWatts: Int,
    val pv1Watts: Int,
    val pv2Watts: Int,
    val pvDailyKwh: Double,
    val batteryWatts: Int,       // + charging, - discharging
    val batterySocPercent: Float,
    val batteryVoltage: Float,
    val batteryCurrent: Float,
    val batteryTempC: Float,
    val gridWatts: Int,          // + importing, - exporting
    val gridVoltage: Float,
    val gridFrequencyHz: Float,
    val gridIslanded: Boolean = false,
    val loadWatts: Int,
    val essentialLoadWatts: Int,
    val heatsinkTempC: Float,
    val efficiencyPercent: Float,
) {
    val batteryState: BatteryState
        get() = when {
            batteryWatts > 30 -> BatteryState.CHARGING
            batteryWatts < -30 -> BatteryState.DISCHARGING
            else -> BatteryState.IDLE
        }

    val gridState: GridState
        get() = when {
            gridIslanded -> GridState.ISLANDED
            gridWatts > 25 -> GridState.IMPORTING
            gridWatts < -25 -> GridState.EXPORTING
            else -> GridState.IDLE
        }
}

data class HistoryPoint(
    val timestampMs: Long,
    val pvWatts: Int,
    val batteryWatts: Int,
    val gridWatts: Int,
    val loadWatts: Int,
    val socPercent: Float,
)

data class DashboardUiState(
    val snapshot: InverterSnapshot? = null,
    val history: Map<TimeRange, List<HistoryPoint>> = emptyMap(),
    val selectedRange: TimeRange = TimeRange.LIVE,
    val connectionState: ConnectionState = ConnectionState.CONNECTING,
    val lastUpdatedMs: Long? = null,
    val staleThresholdMs: Long = 15_000L,
    val retryAttempt: Int = 0,
    val maxRetries: Int = 5,
    val nextRetryInSec: Int? = null,
    val lastError: String? = null,
    val activeAdapterName: String = "Mock JSON Simulator",
)
`,
  },
  {
    path: 'data/InverterDataAdapter.kt',
    title: 'InverterDataAdapter.kt',
    summary: 'Strict read-only adapter contract decoupling UI from transport.',
    code: `package com.helios.local.data

import com.helios.local.model.HistoryPoint
import com.helios.local.model.InverterSnapshot
import com.helios.local.model.TimeRange
import kotlinx.coroutines.flow.Flow

/**
 * Read-only adapter contract.
 * Implementations MUST NOT expose register-write or inverter control commands.
 * Swap MockJsonInverterAdapter for LocalHttpLoggerAdapter, MqttInverterAdapter,
 * SolarmanV5Adapter, or ModbusTcpAdapter without rewriting any Compose UI.
 */
interface InverterDataAdapter {
    val name: String

    /** Pull a single snapshot (used by 5-10s polling loop & manual refresh). */
    suspend fun fetchSnapshot(): Result<InverterSnapshot>

    /** Optional push stream (used by MQTT adapters). Default: empty flow. */
    fun observeStream(): Flow<InverterSnapshot>? = null

    /** Fetch or seed historical points for LIVE, 1H, or 24H line charts. */
    suspend fun fetchHistory(range: TimeRange): Result<List<HistoryPoint>>

    /** Release sockets or MQTT clients cleanly when swapping adapters. */
    fun close() {}
}
`,
  },
  {
    path: 'data/InverterRepository.kt',
    title: 'InverterRepository.kt',
    summary: '5–10s polling loop, stale watchdog, and exponential backoff auto-reconnect.',
    code: `package com.helios.local.data

import com.helios.local.model.ConnectionState
import com.helios.local.model.DashboardUiState
import com.helios.local.model.HistoryPoint
import com.helios.local.model.InverterSnapshot
import com.helios.local.model.TimeRange
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random

class InverterRepository(
    private var adapter: InverterDataAdapter,
    private val scope: CoroutineScope,
    private val pollIntervalMs: Long = 5_000L,
    private val staleThresholdMs: Long = 15_000L,
    private val initialBackoffMs: Long = 2_000L,
    private val maxBackoffMs: Long = 30_000L,
    private val maxRetries: Int = 5,
) {
    private val _state = MutableStateFlow(
        DashboardUiState(
            staleThresholdMs = staleThresholdMs,
            maxRetries = maxRetries,
            activeAdapterName = adapter.name,
        )
    )
    val state: StateFlow<DashboardUiState> = _state.asStateFlow()

    private var workerJob: Job? = null
    private var watchdogJob: Job? = null
    private var retryAttempt = 0

    fun start() {
        stop()
        startStaleWatchdog()

        workerJob = scope.launch(Dispatchers.IO) {
            seedHistory()
            val pushFlow = adapter.observeStream()
            if (pushFlow != null) {
                collectPushStreamWithReconnect(pushFlow)
            } else {
                pollLoopWithBackoff()
            }
        }
    }

    fun swapAdapter(next: InverterDataAdapter) {
        adapter.close()
        adapter = next
        retryAttempt = 0
        _state.update {
            it.copy(
                activeAdapterName = next.name,
                connectionState = ConnectionState.CONNECTING,
                lastError = null,
                retryAttempt = 0,
            )
        }
        start()
    }

    fun reconnectNow() {
        retryAttempt = 0
        start()
    }

    private suspend fun seedHistory() {
        TimeRange.entries.forEach { range ->
            adapter.fetchHistory(range).onSuccess { pts ->
                _state.update { s ->
                    s.copy(history = s.history + (range to pts))
                }
            }
        }
    }

    private suspend fun pollLoopWithBackoff() {
        while (currentCoroutineContext().isActive) {
            val result = adapter.fetchSnapshot()
            if (result.isSuccess) {
                retryAttempt = 0
                handleSnapshot(result.getOrThrow())
                delay(pollIntervalMs)
            } else {
                val errMsg = result.exceptionOrNull()?.message ?: "Adapter poll failed"
                retryAttempt += 1
                if (retryAttempt <= maxRetries) {
                    val baseDelay = min(
                        maxBackoffMs.toDouble(),
                        initialBackoffMs * 2.0.pow((retryAttempt - 1).toDouble())
                    ).toLong()
                    val jitter = Random.nextDouble(0.9, 1.1)
                    val delayMs = (baseDelay * jitter).toLong().coerceAtLeast(1_000L)

                    _state.update {
                        it.copy(
                            connectionState = ConnectionState.RECONNECTING,
                            retryAttempt = retryAttempt,
                            nextRetryInSec = (delayMs / 1000).toInt(),
                            lastError = errMsg,
                        )
                    }
                    delay(delayMs)
                } else {
                    _state.update {
                        it.copy(
                            connectionState = ConnectionState.DISCONNECTED,
                            retryAttempt = retryAttempt,
                            nextRetryInSec = null,
                            lastError = "$errMsg (stopped after $maxRetries retries)",
                        )
                    }
                    return
                }
            }
        }
    }

    private suspend fun collectPushStreamWithReconnect(flow: kotlinx.coroutines.flow.Flow<InverterSnapshot>) {
        while (currentCoroutineContext().isActive) {
            try {
                flow.collect { snap ->
                    retryAttempt = 0
                    handleSnapshot(snap)
                }
            } catch (t: Throwable) {
                if (t is CancellationException) throw t
                retryAttempt += 1
                val delayMs = min(maxBackoffMs, initialBackoffMs * (1L shl (retryAttempt - 1).coerceAtMost(5)))
                _state.update {
                    it.copy(
                        connectionState = ConnectionState.RECONNECTING,
                        retryAttempt = retryAttempt,
                        nextRetryInSec = (delayMs / 1000).toInt(),
                        lastError = t.message ?: "MQTT stream dropped",
                    )
                }
                delay(delayMs)
            }
        }
    }

    private fun handleSnapshot(snap: InverterSnapshot) {
        val pt = HistoryPoint(
            timestampMs = snap.timestampMs,
            pvWatts = snap.pvWatts,
            batteryWatts = snap.batteryWatts,
            gridWatts = snap.gridWatts,
            loadWatts = snap.loadWatts,
            socPercent = snap.batterySocPercent,
        )
        _state.update { curr ->
            val live = ((curr.history[TimeRange.LIVE] ?: emptyList()) + pt).takeLast(60)
            curr.copy(
                snapshot = snap,
                history = curr.history + (TimeRange.LIVE to live),
                connectionState = ConnectionState.CONNECTED,
                lastUpdatedMs = snap.timestampMs,
                retryAttempt = 0,
                nextRetryInSec = null,
                lastError = null,
            )
        }
    }

    private fun startStaleWatchdog() {
        watchdogJob?.cancel()
        watchdogJob = scope.launch(Dispatchers.Default) {
            while (isActive) {
                delay(1_000L)
                val lastMs = _state.value.lastUpdatedMs ?: continue
                val ageMs = System.currentTimeMillis() - lastMs
                if (ageMs > staleThresholdMs && _state.value.connectionState == ConnectionState.CONNECTED) {
                    _state.update { it.copy(connectionState = ConnectionState.STALE) }
                }
            }
        }
    }

    fun stop() {
        workerJob?.cancel()
        watchdogJob?.cancel()
        adapter.close()
    }
}
`,
  },
  {
    path: 'data/adapters/MockJsonInverterAdapter.kt',
    title: 'MockJsonInverterAdapter.kt',
    summary: 'Drop-in offline JSON adapter for testing Compose UI and fault states.',
    code: `package com.helios.local.data.adapters

import com.helios.local.data.InverterDataAdapter
import com.helios.local.model.HistoryPoint
import com.helios.local.model.InverterSnapshot
import com.helios.local.model.TimeRange
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlin.math.sin

class MockJsonInverterAdapter(
    private val json: Json = Json { ignoreUnknownKeys = true },
    private val simulatedDrop: () -> Boolean = { false },
) : InverterDataAdapter {

    override val name: String = "Mock JSON Simulator"
    private var tick = 0

    override suspend fun fetchSnapshot(): Result<InverterSnapshot> = runCatching {
        delay(140L) // Simulate LAN round-trip latency
        if (simulatedDrop()) {
            error("Simulated LAN socket timeout")
        }
        tick += 1
        val wave = sin(tick * 0.4)
        val pv = (4500 + wave * 320).toInt()
        val load = (1820 - wave * 210).toInt()
        val batt = (pv - load).coerceIn(-2800, 2600)
        val grid = load + batt - pv // + import, - export
        val now = System.currentTimeMillis()

        val rawPayload = """
            {
              "timestampMs": $now,
              "sourceName": "$name",
              "ratedWatts": 6000,
              "pvWatts": $pv,
              "pv1Watts": \${(pv * 0.56).toInt()},
              "pv2Watts": \${(pv * 0.44).toInt()},
              "pvDailyKwh": 19.4,
              "batteryWatts": $batt,
              "batterySocPercent": \${(72.5 + tick * 0.05).coerceAtMost(99.0)},
              "batteryVoltage": 52.8,
              "batteryCurrent": \${batt / 52.8},
              "batteryTempC": 27.1,
              "gridWatts": $grid,
              "gridVoltage": 230.6,
              "gridFrequencyHz": 50.01,
              "loadWatts": $load,
              "essentialLoadWatts": \${(load * 0.62).toInt()},
              "heatsinkTempC": 38.4,
              "efficiencyPercent": 96.5
            }
        """.trimIndent()

        json.decodeFromString<InverterSnapshot>(rawPayload)
    }

    override suspend fun fetchHistory(range: TimeRange): Result<List<HistoryPoint>> = runCatching {
        val now = System.currentTimeMillis()
        val (count, stepMs) = when (range) {
            TimeRange.LIVE -> 30 to 6_000L
            TimeRange.HOUR_1 -> 60 to 60_000L
            TimeRange.HOUR_24 -> 96 to 900_000L
        }
        List(count) { idx ->
            val offset = count - 1 - idx
            val bell = sin((idx.toFloat() / count) * Math.PI).coerceAtLeast(0.0)
            val pv = (bell * 5200).toInt()
            val load = 1400 + (offset % 6) * 140
            val batt = (pv - load).coerceIn(-2500, 2500)
            HistoryPoint(
                timestampMs = now - offset * stepMs,
                pvWatts = pv,
                batteryWatts = batt,
                gridWatts = load + batt - pv,
                loadWatts = load,
                socPercent = (48f + idx * 0.35f).coerceIn(15f, 99f),
            )
        }
    }
}
`,
  },
  {
    path: 'data/adapters/SolarmanModbusAdapter.kt',
    title: 'SolarmanModbusAdapter.kt',
    summary: 'Read-only Modbus TCP (FC03) / Solarman V5 adapter template.',
    code: `package com.helios.local.data.adapters

import com.helios.local.data.InverterDataAdapter
import com.helios.local.model.HistoryPoint
import com.helios.local.model.InverterSnapshot
import com.helios.local.model.TimeRange
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket

/**
 * Read-only Modbus TCP adapter enforcing Function Code 0x03 (Read Holding Registers).
 * Never implements FC06 (Write Single Register) or FC16 (Write Multiple Registers).
 */
class ModbusTcpAdapter(
    private val host: String = "192.168.1.72",
    private val port: Int = 502,
    private val unitId: Int = 1,
    private val timeoutMs: Int = 4_000,
) : InverterDataAdapter {

    override val name: String = "Modbus TCP (FC03)"

    override suspend fun fetchSnapshot(): Result<InverterSnapshot> = runCatching {
        Socket().use { socket ->
            socket.connect(InetSocketAddress(host, port), timeoutMs)
            socket.soTimeout = timeoutMs

            val out = DataOutputStream(socket.getOutputStream())
            val input = DataInputStream(socket.getInputStream())

            // Example: read 16 contiguous registers starting at 0x024C (PV/Batt/Grid/Load)
            val regs = readHoldingRegistersFc03(out, input, startAddress = 0x024C, quantity = 16)

            // Adjust scale factors per your 6kW inverter's register manual (e.g. Deye/Sunsynk)
            val pv1W = regs[0]
            val pv2W = regs[1]
            val battSoc = regs[4].toFloat()
            val battV = regs[5] * 0.01f
            val battW = regs[6].toShort().toInt()
            val gridW = regs[8].toShort().toInt()
            val loadW = regs[10]

            InverterSnapshot(
                timestampMs = System.currentTimeMillis(),
                sourceName = name,
                pvWatts = pv1W + pv2W,
                pv1Watts = pv1W,
                pv2Watts = pv2W,
                pvDailyKwh = 0.0,
                batteryWatts = battW,
                batterySocPercent = battSoc,
                batteryVoltage = battV,
                batteryCurrent = if (battV > 0f) battW / battV else 0f,
                batteryTempC = (regs[7] - 1000) * 0.1f,
                gridWatts = gridW,
                gridVoltage = regs[9] * 0.1f,
                gridFrequencyHz = 50.0f,
                loadWatts = loadW,
                essentialLoadWatts = loadW,
                heatsinkTempC = 0f,
                efficiencyPercent = 0f,
            )
        }
    }

    private fun readHoldingRegistersFc03(
        out: DataOutputStream,
        input: DataInputStream,
        startAddress: Int,
        quantity: Int,
    ): IntArray {
        val frame = ByteArray(12)
        // MBAP Header (Transaction ID=1, Protocol=0, Length=6)
        frame[0] = 0; frame[1] = 1
        frame[2] = 0; frame[3] = 0
        frame[4] = 0; frame[5] = 6
        frame[6] = unitId.toByte()
        frame[7] = 0x03 // Function Code 03: Read Holding Registers ONLY
        frame[8] = (startAddress shr 8).toByte()
        frame[9] = (startAddress and 0xFF).toByte()
        frame[10] = (quantity shr 8).toByte()
        frame[11] = (quantity and 0xFF).toByte()
        out.write(frame)
        out.flush()

        val header = ByteArray(9)
        input.readFully(header)
        val byteCount = header[8].toInt() and 0xFF
        val payload = ByteArray(byteCount)
        input.readFully(payload)

        return IntArray(quantity) { i ->
            ((payload[i * 2].toInt() and 0xFF) shl 8) or (payload[i * 2 + 1].toInt() and 0xFF)
        }
    }

    override suspend fun fetchHistory(range: TimeRange): Result<List<HistoryPoint>> =
        Result.success(emptyList())
}
`,
  },
  {
    path: 'ui/PowerFlowDiagram.kt',
    title: 'PowerFlowDiagram.kt',
    summary: 'Jetpack Compose Canvas power-flow diagram with animated current dashes.',
    code: `package com.helios.local.ui

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.unit.dp
import com.helios.local.model.InverterSnapshot

@Composable
fun PowerFlowDiagram(
    snapshot: InverterSnapshot,
    isStale: Boolean,
    modifier: Modifier = Modifier,
) {
    val infinite = rememberInfiniteTransition(label = "flow")
    val phase by infinite.animateFloat(
        initialValue = 28f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing)),
        label = "dashPhase",
    )

    val lineAlpha = if (isStale) 0.35f else 1f
    val pvColor = Color(0xFFF59E0B).copy(alpha = lineAlpha)
    val battColor = Color(0xFF10B981).copy(alpha = lineAlpha)
    val gridColor = (if (snapshot.gridWatts > 0) Color(0xFFF43F5E) else Color(0xFF38BDF8)).copy(alpha = lineAlpha)
    val loadColor = Color(0xFF06B6D4).copy(alpha = lineAlpha)

    Box(modifier = modifier.fillMaxWidth().height(340.dp)) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val cx = size.width / 2f
            val cy = size.height / 2f
            val dash = if (isStale) null else PathEffect.dashPathEffect(floatArrayOf(14f, 14f), phase)
            val revDash = if (isStale) null else PathEffect.dashPathEffect(floatArrayOf(14f, 14f), -phase)

            // PV -> Inverter
            drawLine(pvColor, Offset(cx, 72f), Offset(cx, cy - 42f), 6f, StrokeCap.Round, dash)
            // Inverter <-> Battery
            val battEffect = if (snapshot.batteryWatts >= 0) dash else revDash
            drawLine(battColor, Offset(cx, cy + 42f), Offset(cx, size.height - 72f), 6f, StrokeCap.Round, battEffect)
            // Grid <-> Inverter
            if (!snapshot.gridIslanded) {
                val gridEffect = if (snapshot.gridWatts >= 0) dash else revDash
                drawLine(gridColor, Offset(110f, cy), Offset(cx - 64f, cy), 6f, StrokeCap.Round, gridEffect)
            }
            // Inverter -> Load
            drawLine(loadColor, Offset(cx + 64f, cy), Offset(size.width - 110f, cy), 6f, StrokeCap.Round, dash)
        }

        // Top: Solar PV
        FlowNode(
            label = "Solar PV",
            value = "\${snapshot.pvWatts} W",
            sub = "\${snapshot.pvDailyKwh} kWh",
            modifier = Modifier.align(Alignment.TopCenter),
        )
        // Left: Grid
        FlowNode(
            label = "Grid",
            value = if (snapshot.gridIslanded) "OFF" else "\${kotlin.math.abs(snapshot.gridWatts)} W",
            sub = snapshot.gridState.name.lowercase(),
            modifier = Modifier.align(Alignment.CenterStart),
        )
        // Center: Inverter Hub
        Surface(
            tonalElevation = 2.dp,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.align(Alignment.Center).size(width = 116.dp, height = 74.dp),
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text("6 kW Hybrid", style = MaterialTheme.typography.labelMedium)
                Text(
                    if (isStale) "Stale" else "\${snapshot.efficiencyPercent}% eff",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        // Right: Home Load
        FlowNode(
            label = "Home Load",
            value = "\${snapshot.loadWatts} W",
            sub = "\${snapshot.heatsinkTempC}°C inv",
            modifier = Modifier.align(Alignment.CenterEnd),
        )
        // Bottom: Battery
        FlowNode(
            label = "Battery \${snapshot.batterySocPercent.toInt()}%",
            value = "\${kotlin.math.abs(snapshot.batteryWatts)} W",
            sub = snapshot.batteryState.name.lowercase(),
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }
}

@Composable
private fun FlowNode(label: String, value: String, sub: String, modifier: Modifier = Modifier) {
    Surface(tonalElevation = 1.dp, shape = MaterialTheme.shapes.medium, modifier = modifier.width(118.dp)) {
        Column(modifier = Modifier.padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, style = MaterialTheme.typography.labelSmall)
            Text(value, style = MaterialTheme.typography.titleMedium)
            Text(sub, style = MaterialTheme.typography.labelSmall)
        }
    }
}
`,
  },
];
