# Custom seamless switching — design

A self-hosted replacement for Samsung's Seamless connection: a phone and a PC coordinate
over a direct Bluetooth link and decide which of them holds the Galaxy Buds' audio. No Samsung
account, no cloud (a cloud relay can be added later). Rust core shared across both platforms.

## Switching logic

State we track per node (phone, pc):
- **connected** — node is bonded to the buds and the control link is up
- **playing** — node is actively producing audio to the buds (music/video/call)
- **holder** — the buds' audio is currently routed to this node

Rule (your spec, generalized):
> The most recent node to **start** playing takes the buds — **unless** another node is
> already actively playing, in which case the current one keeps them.

```
on node X raises `playing` (silence → sound):
    if no other node is currently playing:
        grant buds to X          # X grabs, others yield
    else:
        ignore                   # don't interrupt active playback

on holder stops playing:
    keep the buds where they are  # no ping-pong; stay until someone else starts

priority: an incoming/active CALL outranks media and always grabs.
```

Debounce (tunable, avoids flapping):
- `PLAY_DEBOUNCE = 400 ms` sound must be continuous before it counts as "playing"
- `SILENCE_HOLD = 3 s` must be quiet this long before "playing" drops to false
- ignore events while a bud is in the case / not worn, if you want (optional gate)

Who decides: **the PC is the arbiter** (always-on, no OS restrictions). The phone reports its
own `playing`/`connected` state over the link and executes grab/yield commands. Symmetric
peer-to-peer is possible but needs tie-breaking; arbiter is simpler and deterministic.

## How "grab" and "yield" actually happen

The buds don't move the audio — each OS moves its own Bluetooth audio link. With **multipoint**
(Buds2 Pro / Buds3 and newer) both nodes stay connected and only the *active stream* changes:
- **grab** = start/activate this node's A2DP stream (+ make buds the default sink)
- **yield** = stop this node's stream; multipoint hands the audio to whoever is streaming

Without multipoint, a switch is a full disconnect→reconnect (slower, a few seconds).

| Platform | grab | yield | needs |
|----------|------|-------|-------|
| Linux PC | `bluer` Connect A2DP + PipeWire default sink | stop stream, or Disconnect A2DP | nothing (user bus) |
| Windows PC | Windows.Devices.Bluetooth setActive | stop stream | `windows` crate |
| Android (rooted) | `setActiveDevice` / `service call bluetooth` | setActive to none / disconnect A2DP | root or BLUETOOTH_PRIVILEGED |
| Android (unrooted) | start playback (claims multipoint) | **pause own media** so buds yield | just media + BT permissions |

The unrooted phone path is the important trick: you can't *force* the route without a system
permission, but you **can** pause your own media, and on multipoint buds that makes the PC's
stream become active automatically. "Pause to yield, play to grab" needs no root.

## Shared Rust core (one workspace)

```
budsync/
  core/          # no_std-friendly where possible; platform-agnostic
    buds_spp     # SPP framing + CRC16 + MULTIPOINT_INFO / status decode (port of the JS)
    protocol     # phone<->pc wire messages (serde + CBOR)
    engine       # the state machine above; pure, fully unit-testable
    traits       # AudioRouter, PlaybackSensor, Transport, BudsLink
  pc/            # binary: implements traits with bluer + pipewire + rfcomm
  android/       # cdylib via UniFFI; Kotlin shell implements the Android trait calls
```

Core traits the platforms implement:
```rust
trait PlaybackSensor { fn is_playing(&self) -> bool; }       // this node's audio
trait AudioRouter    { fn grab(&self); fn yield_now(&self); } // move buds audio
trait BudsLink       { fn multipoint_info(&self) -> MpInfo; } // SPP control channel
trait Transport      { fn send(&self, Msg); fn recv(&self) -> Msg; } // phone<->pc
```

Engine is a pure function of (events) → (commands), so the same tested logic runs on both
sides. Reuse the existing `galaxy_buds_rs` crate for SPP, or port our JS codec.

## Phone ↔ PC Bluetooth link

Tiny CBOR messages, ~100 bytes, a few per second at most:
```rust
enum Msg {
  Hello { node: NodeId, caps: Caps },
  State { playing: bool, call: bool, holder: bool, battery: u8 },
  Command(Grab | Yield),      // arbiter → node
  Ping,
}
```
Transport options:
- **RFCOMM/SPP socket** (recommended): phone and PC paired to each other; a custom service
  UUID. Bidirectional, either side can reconnect. Android `BluetoothServerSocket`; PC `bluer` Profile.
- **BLE GATT**: phone advertises a characteristic, PC subscribes. Lower power, fiddlier, fine
  for this traffic. Use if RFCOMM pairing is annoying.

The phone keeps two Bluetooth links at once (buds + PC); that's normal and low-bandwidth.

---

## PC designs (pick one)

**P1 — Pure-Rust BlueZ daemon (recommended, Linux).**
Headless `systemd --user` service. `bluer` for both the buds' SPP link and A2DP connect/disconnect,
and the RFCOMM link to the phone; PipeWire for default-sink. All logic in-process. Cleanest,
no shelling out. Linux only.

**P2 — Rust core + shell-out.**
Rust engine, but grab/yield call `bluetoothctl` and `pactl`/`wpctl`, and the phone link via
`rfcomm`. Fastest to build, most portable across distros, less elegant; good for a prototype.

**P3 — Cross-platform Rust (Linux + Windows + macOS).**
`btleplug` for a BLE phone link, OS-native audio routing behind the `AudioRouter` trait
(PipeWire / `windows` crate / CoreAudio). Most reach, most work — Windows/macOS audio routing
is the extra effort. Do this after P1 proves the logic.

## Mobile designs (pick one)

**M1 — Kotlin shell + Rust core via UniFFI (recommended, unrooted).**
Android app: foreground service, runtime BT permissions, A2DP/media APIs, and the buds + PC
sockets in Kotlin; the state machine, SPP codec and wire protocol in the shared Rust `core`
exposed through UniFFI. Yield = pause own media (`AudioManager`/`MediaController`); grab =
resume/claim. Works with no root on multipoint buds. Best default.

**M2 — Rust-first with root.**
Rust daemon (JNI or a Termux/`su` binary) that force-switches via `setActiveDevice` /
`service call bluetooth`. Crisp, instant switching even without multipoint, but needs a rooted
phone. Can ship as an optional "root mode" on top of M1.

**M3 — Phone as BLE peripheral node.**
Phone advertises its state over BLE GATT and the PC is central; phone also runs the buds SPP
link. Useful if you want the phone to be the always-discoverable node and keep the PC code
simple. Pair with M1's Kotlin/Rust split.

## Recommended first build

**P1 (Linux daemon) + M1 (Kotlin+Rust, unrooted), RFCOMM link, PC as arbiter, pause-to-yield.**
It needs no root, reuses the SPP work, and the `engine` crate is identical and testable on both
sides. Add M2 root mode and P3/Windows later; add the cloud relay as a third `Transport` once
the Bluetooth link works.

## Open questions / risks
- Confirm each target model's **multipoint** support (`MULTIPOINT_INFO`); without it, unrooted
  switching degrades to slow reconnects.
- Android 13+ tightens background BT; the foreground service + `BLUETOOTH_CONNECT`/`_SCAN` must
  be handled carefully.
- Detecting "call" vs "media" reliably on each OS (HFP vs A2DP) for the priority rule.
- Pause-to-yield assumes the phone's player honors media pause; most do.
