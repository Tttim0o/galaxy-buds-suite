# BudSync — Android app

The phone half of BudSync. A thin, obedient client: it reports this phone's play state to the
PC arbiter over a direct Bluetooth (RFCOMM) link and carries out the arbiter's grab/yield, with
an optional "ask before yielding" prompt. The switching *decision* lives on the PC; the phone
does not run the engine.

Unrooted-friendly: "yield" pauses this phone's own media (so the buds' multipoint hands audio
to the PC); "grab" resumes it. No `BLUETOOTH_PRIVILEGED`, no root.

## Build

Open `budsync/android/` in Android Studio (or `./gradlew :app:assembleDebug` with the Android
SDK installed). minSdk 29 (Android 10), targetSdk 35, Kotlin + Jetpack Compose.

## Use

1. Pair this phone with the PC in Android's Bluetooth settings.
2. On the PC, run `budsync --run --buds <BUDS_MAC>` (it listens on RFCOMM channel 23).
3. In the app, enter the **PC's** Bluetooth MAC, grant the Bluetooth permission, tap **Connect**.
4. Play audio on either device; the buds follow the rule (newest to play wins unless the other
   is actively playing; calls win). If a switch would interrupt what you're playing and
   "Ask before yielding" is on, you get the prompt.

## Files

- `Proto.kt`    — the phone↔PC wire protocol, **byte-identical** to the Rust `budsync_core::proto`
                  (verified by the shared vectors in `core/tests/wire_vectors.rs`).
- `PcLink.kt`   — RFCOMM client + `[len:u16 BE][body]` framing. Connects to channel 23 via the
                  `createRfcommSocket(int)` reflection (the PC binds a bare channel, no SDP record).
- `Playback.kt` — debounced playback/call detection (`AudioManager.isMusicActive`, audio mode);
                  pause/resume via media keys. Same 400 ms / 3 s debounce as the PC sensor.
- `SwitchService.kt` — foreground service: keeps the link up, reports state, executes commands.
- `MainActivity.kt`  — Compose UI: link status, device cards, auto-switch toggle, interrupt sheet.
- `SwitchState.kt`   — shared observable state between service and UI.

## Known gaps / next steps

- The interrupt prompt is driven by a received `Command{grab:false}` while playing. A cleaner
  design adds an explicit `Prompt` message to the wire protocol so a yield and a *confirm-first*
  yield are distinguished end-to-end; small change on both sides.
- Connecting by a bare RFCOMM channel uses reflection; registering an SDP UUID on the PC and
  connecting by UUID would be the more future-proof path.
- Not yet built/run on a device here (no Android SDK in this environment). The protocol layer is
  verified against the Rust side; the Bluetooth/audio paths need a real phone + buds to exercise.
