# Galaxy Buds Suite

A set of tools for controlling Samsung Galaxy Buds on Linux and from the browser, built by
reverse-engineering the buds' RFCOMM/SPP protocol (based on
[GalaxyBudsClient](https://github.com/timschneeb/GalaxyBudsClient), GPL-3.0).

Two independent pieces share one protocol:

1. **Web controller** (`web/`) — a browser app that talks to the buds over the Web Serial API.
2. **BudSync** (`budsync/`) — a self-hosted "seamless switching" system: a PC app and an Android
   app that coordinate which device holds the buds' audio, replacing Samsung's account-bound feature.

## Repository layout

```
.
├── web/                     Browser controller (Web Serial, no install)
│   ├── index.html           the page
│   ├── app.js               Web Serial transport + UI
│   ├── protocol.js          SPP framing, CRC, status decode, command builders
│   ├── mouse.js             air-mouse: head-tracking → cursor
│   ├── budsmouse.py         Linux helper: virtual mouse via uinput (for the air-mouse)
│   └── README.md            web controller docs
│
├── budsync/                 Rust workspace + Android app (seamless switching)
│   ├── core/                budsync-core: SPP codec + the switching engine (pure, tested)
│   ├── pc/                  budsync-pc: Linux Bluetooth (RFCOMM via libc) + the CLI daemon
│   ├── gui/                 budsync-gui: desktop GUI window (egui)
│   ├── android/             Android app (Kotlin + Compose); protocol byte-matched to Rust
│   └── README.md            BudSync build + usage
│
└── docs/
    ├── COMMANDS.md          full Galaxy Buds SPP command reference
    ├── SEAMLESS_DESIGN.md   the seamless-switching design
    ├── mockups.html         UI design mockups
    └── research/            deep-research report + notes on the tooling & firmware
```

## The web controller

Galaxy Buds use Bluetooth Classic SPP/RFCOMM, which Chrome/Edge 117+ can reach through the Web
Serial API. Pair the buds in your OS, serve `web/` over localhost, and open it in Chrome/Edge:

```sh
cd web
python3 -m http.server 8765
```

Features: battery/wear status, noise control, EQ, touchpad options, Find My Earbuds, an
air-mouse driven by the buds' head-tracking sensor, and a raw-message console. See
[`web/README.md`](web/README.md).

## BudSync (seamless switching)

The newest device to start playing takes the buds, unless the other is actively playing; calls
win. The switching engine is pure Rust and fully unit-tested; the Linux Bluetooth code and the
Android app plug in behind trait seams.

```sh
cd budsync
cargo test                 # engine + codec tests (offline, no deps)
cargo run -p budsync-gui   # the desktop GUI
```

The Android app lives in `budsync/android/` (open in Android Studio). Its wire protocol is a
byte-for-byte match of the Rust side, verified by shared test vectors. See
[`budsync/README.md`](budsync/README.md).

## Status

Working: the web controller (verified against real buds), the Rust core + Linux daemon + GUI
(installed and running), and the Android app (builds; end-to-end switching still being debugged
against a specific phone). The buds' firmware itself is a closed RTOS — see `docs/research/`.

## License

Protocol work derives from GalaxyBudsClient, so this project follows **GPL-3.0**.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
