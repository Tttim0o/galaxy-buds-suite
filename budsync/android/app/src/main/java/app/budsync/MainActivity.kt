package app.budsync

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat

/**
 * BudSync phone UI. Enter the PC's Bluetooth MAC, start the service, and watch the link.
 * The interrupt prompt (bottom sheet) appears when the PC asks us to yield mid-playback.
 */
class MainActivity : ComponentActivity() {

    private val permLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { /* result handled by re-checking at use time */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestNeededPermissions()
        setContent { BudSyncApp() }
    }

    private fun requestNeededPermissions() {
        val perms = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms += Manifest.permission.BLUETOOTH_CONNECT
            perms += Manifest.permission.BLUETOOTH_SCAN
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms += Manifest.permission.POST_NOTIFICATIONS
        }
        val missing = perms.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) permLauncher.launch(missing.toTypedArray())
    }
}

private val Bg = Color(0xFF090A0C)
private val Surface = Color(0xFF15171C)
private val Accent = Color(0xFF6B84FF)
private val Muted = Color(0xFF878B95)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BudSyncApp() {
    val colors = darkColorScheme(primary = Accent, background = Bg, surface = Surface)
    MaterialTheme(colorScheme = colors) {
        val ctx = LocalContextSafe()
        var mac by remember { mutableStateOf("") }

        val link by SwitchState.link.collectAsState()
        val playing by SwitchState.phonePlaying.collectAsState()
        val holds by SwitchState.phoneHoldsAudio.collectAsState()
        val ask by SwitchState.askBeforeYield.collectAsState()
        val prompt by SwitchState.pendingPrompt.collectAsState()

        Surface(color = Bg) {
            Column(Modifier.fillMaxSize().padding(20.dp)) {
                Text("BudSync", fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                Spacer(Modifier.height(4.dp))
                Text(
                    when (link) {
                        SwitchState.Link.Connected -> "Connected to PC"
                        SwitchState.Link.Connecting -> "Connecting…"
                        SwitchState.Link.Disconnected -> "Not connected"
                    },
                    color = if (link == SwitchState.Link.Connected) Accent else Muted, fontSize = 13.sp
                )
                Spacer(Modifier.height(20.dp))

                DeviceCard("This phone", if (playing) "Playing" else "Idle", holder = holds, active = playing)
                Spacer(Modifier.height(8.dp))
                DeviceCard("Desktop", if (link == SwitchState.Link.Connected) "Connected" else "—", holder = !holds, active = false)

                Spacer(Modifier.height(16.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Switch(checked = ask, onCheckedChange = { SwitchState.askBeforeYield.value = it })
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("Ask before yielding", color = Color.White, fontSize = 14.sp)
                        Text("Confirm before the PC takes the buds mid-playback", color = Muted, fontSize = 11.sp)
                    }
                }

                Spacer(Modifier.height(24.dp))
                OutlinedTextField(
                    value = mac, onValueChange = { mac = it.uppercase() },
                    label = { Text("PC Bluetooth MAC (AA:BB:CC:DD:EE:FF)") },
                    singleLine = true, modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(12.dp))
                Row {
                    Button(
                        onClick = { SwitchService.start(ctx, mac.trim()) },
                        enabled = mac.trim().length == 17,
                        modifier = Modifier.weight(1f)
                    ) { Text("Connect") }
                    Spacer(Modifier.width(10.dp))
                    OutlinedButton(onClick = { SwitchService.stop(ctx) }, modifier = Modifier.weight(1f)) {
                        Text("Stop")
                    }
                }
            }

            if (prompt) InterruptSheet()
        }
    }
}

@Composable
private fun DeviceCard(name: String, sub: String, holder: Boolean, active: Boolean) {
    Surface(
        color = Surface,
        shape = RoundedCornerShape(14.dp),
        border = if (holder) androidx.compose.foundation.BorderStroke(1.dp, Accent) else null,
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(name, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Text(sub, color = Muted, fontSize = 12.sp)
            }
            if (holder) Text("Active", color = Accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            else if (active) Text("●", color = Accent)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun InterruptSheet() {
    ModalBottomSheet(onDismissRequest = { SwitchService.instance?.answerPrompt(false) }, containerColor = Surface) {
        Column(Modifier.padding(20.dp)) {
            Text("Desktop wants to play", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text("You're playing audio on this phone", color = Muted, fontSize = 12.sp)
            Spacer(Modifier.height(12.dp))
            Text("Move Buds to Desktop?", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            Text("Audio on this phone will pause and the buds will switch over.", color = Muted, fontSize = 13.sp)
            Spacer(Modifier.height(20.dp))
            Row {
                Button(onClick = { SwitchService.instance?.answerPrompt(true) }, modifier = Modifier.weight(1f)) {
                    Text("Move")
                }
                Spacer(Modifier.width(10.dp))
                OutlinedButton(onClick = { SwitchService.instance?.answerPrompt(false) }, modifier = Modifier.weight(1f)) {
                    Text("Keep here")
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

/** Small helper so previews/tests don't crash when no Activity context is present. */
@Composable
private fun LocalContextSafe() = androidx.compose.ui.platform.LocalContext.current
