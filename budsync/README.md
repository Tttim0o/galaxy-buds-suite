# BudSync

A self-hosted seamless-switch controller for Samsung Galaxy Buds. A phone and a PC
coordinate over a direct Bluetooth link and decide which of them holds the buds' audio —
no Samsung account, no cloud. See `../SEAMLESS_DESIGN.md` for the full design and
`../mockups.html` for the UI.

This workspace is the **shared Rust core** and the **PC daemon** (the recommended first
build). The engine is pure and fully tested; the platform Bluetooth code slots in behind
trait seams without touching it.

## Layout

```
core/   budsync-core — no external dependencies
  spp.rs      Galaxy Buds SPP framing, CRC-16/CCITT, MULTIPOINT_INFO / status decode
  engine.rs   the switching state machine (the heart; pure, unit-tested)
  proto.rs    phone <-> PC wire protocol (hand-rolled binary framing)
  traits.rs   platform seams: PlaybackSensor, AudioRouter, BudsLink, Transport
pc/     budsync-pc — Linux Bluetooth + the arbiter daemon (library + `budsync` CLI)
gui/    budsync-gui — the desktop GUI window (egui), drives the same daemon
```

## The switching rule

> The newest device to **start** playing takes the buds — unless the other is already
> actively playing, in which case it keeps them. Calls always take priority.

Options: *ask before interrupting* (show a prompt instead of staying) and *never switch
during calls*. The rule lives entirely in `engine.rs` and is identical on every platform.

## How the audio actually moves

The buds don't switch themselves — each OS moves its own Bluetooth audio link. With
multipoint both devices stay connected and only the active **stream** changes: "grab" =
start/activate this node's audio, "yield" = stop it so the other takes over. On an
unrooted phone, "yield" is simply pausing your own media — no root needed.

## Build & test

```sh
cd budsync
cargo test        # engine + codec unit tests (offline, no deps)
cargo run -p budsync-gui               # the desktop GUI (dashboard window)
cargo run -p budsync-pc -- --sim       # CLI: watch the engine decide on scripted scenarios
cargo run -p budsync-pc -- --devices   # list paired Bluetooth devices (find your buds' MAC)
cargo run -p budsync-pc -- --playback  # show the playback-detection backend and current state
cargo run -p budsync-pc -- --run --buds <MAC> [--buds-channel N] [--sink NAME] [--ask] [--dry-run]
```

`--run` makes the PC the arbiter: it listens on RFCOMM channel 23 for the phone app, reads
local playback (via pactl) and the phone's reported state, and moves the buds with
`bluetoothctl`/`wpctl`. The Bluetooth socket code is pure libc — no bluer/D-Bus/tokio.

## Status

- [x] SPP codec + CRC, validated against a real Buds2 Pro capture
- [x] Switching engine + tests
- [x] phone↔PC wire protocol
- [x] PC simulation driver
- [x] Linux Bluetooth layer: RFCOMM sockets (libc), BlueZ `AudioRouter`/`BudsLink`, phone `Transport`
- [x] PC playback sensor: pw-dump / pactl / /proc-asound backends, debounced, tested
- [x] Desktop GUI (egui/eframe): live dashboard, device cards, toggles, interrupt prompt, activity log
- [x] Android app (Kotlin + Compose; wire protocol byte-matched to Rust, pause-to-yield) — see android/
- [ ] Cloud relay as an alternate `Transport`
