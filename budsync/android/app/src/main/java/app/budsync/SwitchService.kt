package app.budsync

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.IBinder
import kotlinx.coroutines.*

/**
 * Foreground service: keeps the RFCOMM link to the PC alive, reports this phone's play state,
 * and carries out the arbiter's grab/yield. The PC runs the switching engine; the phone is a
 * thin, obedient client (plus the optional confirm-before-yield prompt).
 *
 * NODE id 0 = phone (matches the PC's PHONE constant).
 */
class SwitchService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var playback: Playback
    private var link: PcLink? = null

    private val phoneNode = 0

    override fun onCreate() {
        super.onCreate()
        instance = this
        playback = Playback(this)
        startForeground(1, buildNotification("Starting…"))
    }

    @SuppressLint("MissingPermission")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val pcMac = intent?.getStringExtra(EXTRA_PC_MAC) ?: run {
            stopSelf(); return START_NOT_STICKY
        }
        scope.launch { runLink(pcMac) }
        return START_STICKY
    }

    @SuppressLint("MissingPermission")
    private suspend fun runLink(pcMac: String) {
        val adapter = BluetoothAdapter.getDefaultAdapter() ?: return
        while (scope.isActive) {
            try {
                SwitchState.link.value = SwitchState.Link.Connecting
                val device = adapter.getRemoteDevice(pcMac)
                val l = PcLink.connect(device)
                link = l
                SwitchState.link.value = SwitchState.Link.Connected
                notify("Connected to PC")
                l.send(WireMsg.Hello(phoneNode, deviceName()))

                // Two jobs: report state outward, handle commands inward.
                val reporter = scope.launch { reportLoop(l) }
                l.receiveLoop { msg -> handle(l, msg) }   // blocks until closed
                reporter.cancel()
            } catch (e: Exception) {
                notify("PC link lost; retrying…")
            } finally {
                link = null
                SwitchState.link.value = SwitchState.Link.Disconnected
            }
            delay(3_000) // backoff before reconnect
        }
    }

    private suspend fun reportLoop(l: PcLink) {
        var lastPlaying: Boolean? = null
        var lastCall: Boolean? = null
        while (scope.isActive) {
            val playing = playback.pollPlaying()
            val call = playback.inCall()
            SwitchState.phonePlaying.value = playing
            SwitchState.inCall.value = call
            if (playing != lastPlaying || call != lastCall) {
                l.send(
                    WireMsg.State(
                        node = phoneNode,
                        playing = playing,
                        call = call,
                        holder = SwitchState.phoneHoldsAudio.value,
                        battery = batteryPct(),
                    )
                )
                lastPlaying = playing; lastCall = call
            }
            delay(300)
        }
    }

    private fun handle(l: PcLink, msg: WireMsg) {
        when (msg) {
            is WireMsg.Command -> {
                if (msg.grab) {
                    // PC hands the buds to us.
                    playback.resumeSelf()
                    SwitchState.phoneHoldsAudio.value = true
                } else {
                    // PC wants the buds. If we're playing and confirmation is on, ask first;
                    // otherwise yield now by pausing our media.
                    if (playback.pollPlaying() && SwitchState.askBeforeYield.value) {
                        SwitchState.pendingPrompt.value = true
                        notify("PC wants the buds — tap to choose")
                    } else {
                        yieldNow()
                    }
                }
            }
            is WireMsg.Decision -> { /* decisions originate here, not inbound */ }
            is WireMsg.Hello, is WireMsg.State, WireMsg.Ping -> {}
        }
    }

    /** Called by the UI when the user answers the interrupt prompt. */
    fun answerPrompt(allow: Boolean) {
        SwitchState.pendingPrompt.value = false
        link?.send(WireMsg.Decision(allow))
        if (allow) yieldNow()
    }

    private fun yieldNow() {
        playback.pauseSelf()
        SwitchState.phoneHoldsAudio.value = false
    }

    private fun batteryPct(): Int {
        val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).coerceIn(0, 100)
    }

    @SuppressLint("MissingPermission", "HardwareIds")
    private fun deviceName(): String =
        BluetoothAdapter.getDefaultAdapter()?.name ?: "Phone"

    // ---- notification plumbing ----
    private fun notify(text: String) {
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .notify(1, buildNotification(text))
    }

    private fun buildNotification(text: String): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "BudSync", NotificationManager.IMPORTANCE_LOW)
            )
        }
        return Notification.Builder(this, CHANNEL)
            .setContentTitle("BudSync")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_headset)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        scope.cancel()
        link?.close()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val CHANNEL = "budsync"
        const val EXTRA_PC_MAC = "pc_mac"

        /** Live instance, so the UI can relay the prompt answer. Null when the service is down. */
        @Volatile
        var instance: SwitchService? = null
            private set

        fun start(context: Context, pcMac: String) {
            val i = Intent(context, SwitchService::class.java).putExtra(EXTRA_PC_MAC, pcMac)
            context.startForegroundService(i)
        }
        fun stop(context: Context) {
            context.stopService(Intent(context, SwitchService::class.java))
        }
    }
}
