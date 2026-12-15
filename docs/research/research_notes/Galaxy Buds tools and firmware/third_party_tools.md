# Third-party tools for controlling Samsung Galaxy Buds

## GalaxyBudsClient (timschneeb / ThePBone): architecture, platforms, models, features, connection, scripting, license, status

### Takeaway
GalaxyBudsClient is the flagship unofficial, reverse-engineered Galaxy Buds manager by Tim Schneeberger (GitHub: timschneeb, formerly ThePBone). It is a C#/.NET cross-platform app (Windows, macOS, Linux, plus a separate paid Android build), GPL-3.0, connects over Samsung's proprietary RFCOMM/SPP serial protocol, and as of 2026 is at v5.2.1 (June 2026) supporting essentially the entire Galaxy Buds lineup. It is actively maintained (~5.4k stars, ~2,210 commits).

### Cited Findings
- Describes itself as an unofficial manager for Samsung Galaxy Buds, not affiliated with Samsung — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Platforms: Windows (Releases + winget), macOS, Linux (Flatpak on Flathub, AUR package), and Android (separate **paid** app on Google Play) — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Primary language C#; license GPL-3.0 — [awesome.ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Ftimschneeb%2FGalaxyBudsClient); [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Supported models named in README/releases: Galaxy Buds (2019 1st-gen), Buds+, Buds Live, Buds Pro, Buds2, Buds2 Pro, Buds FE, Buds3, Buds3 Pro, Buds Core, Buds3 FE, Buds4, Buds4 Pro; description claims support for "any Samsung Galaxy Buds device" — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient); [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- Feature set: standard official-app controls, detailed battery statistics, diagnostics and factory self-tests, hidden debugging information, customizable long-press touch actions, firmware flashing and downgrading (Buds+, Buds Pro), multi-device support, earbud renaming, battery statistics graphs, custom earbud color override, auto-pause when buds removed — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient); [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- Connection: Buds use A2DP for audio and SPP over RFCOMM for configuration/firmware/commands; the binary data format is proprietary and reverse-engineered by the author (who analyzed the binary stream and disassembled the official Android app) — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient); [XDA Developers](https://www.xda-developers.com/samsung-galaxy-buds-manager-open-source-unofficial-windows-client/)
- Bundled libraries acknowledged in the README: `InTheHand.Net.Personal.Core` (Windows Bluetooth), `ThePBone.BlueZNet` (Linux BlueZ bindings), and `ThePBone.MprisClient` (MPRIS media-player D-Bus client) — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Project stats: ~5.4k stars, 351 forks, 43 watchers, ~2,210 commits, 118 open issues, 2 open PRs; many community translations — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Windows installers are unsigned (may trigger SmartScreen); Cloudflare secures backend APIs and provided a Pro license — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient); search summary [GitHub search](https://github.com/timschneeb/GalaxyBudsClient)
- A Homebrew cask (`galaxybudsclient`) exists but is marked disabled — [formulae.brew.sh](https://formulae.brew.sh/cask/galaxybudsclient)

### Version history / current status (2026)
- v5.2.1 (7 Jun 2026): fixed false-positive model mismatch on Buds2/Buds3 Pro during firmware updates; macOS minimize-to-tray; Slovak added — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v5.2.0 (Mar): added Buds Core, Buds3 FE, Buds4 (untested), Buds4 Pro; moved to .NET 10 — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v5.1.2 (Feb): custom earbud color override; pause on removal — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v5.1.1 (Dec): hidden commands, serial/device ID editing, power menu for 1st-gen/Buds+/Live/Pro; per-earbud firmware versions — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v5.1.0 (Jul): untested Buds3/Buds3 Pro support — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v5.0.0 (15 Jun): major FluentUI redesign, multi-device support, earbud renaming, battery graphs — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v4.6.0 (13 Mar): **macOS port**, **Linux X11 global hotkeys**, **CLI and D-Bus scripting interface**, Galaxy Buds FE support (mostly untested) — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v4.5.4: Flatpak packaging — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- v4.5.3: Buds Pro 2 support — [Releases](https://github.com/timschneeb/GalaxyBudsClient/releases)
- (Note: exact calendar years for most pre-5.2.1 releases are not stated on the releases page; only v5.2.1 is confirmed as 2026. v5.x line is current as of late 2026.)

### Inferences
- There is **no formal plugin/extension architecture**; the README does not advertise a plugin system. What exists as "scripting" is the Linux CLI + D-Bus interface (added v4.6.0) and X11 global hotkey actions, used to drive the app externally. (Inference from README + release notes.)
- The original repo lived under the `ThePBone` account and was renamed/moved to `timschneeb`; older ThePBone/* URLs are the same project. (ThePBone profile now shows only a profile repo and links to timschneeb.) — [ThePBone profile](https://github.com/ThePBone)

### Gaps
- Could not independently locate standalone public repos for `ThePBone.BlueZNet`, `ThePBone.MprisClient`, or a "GalaxyBudsAndroid" repo via search; they appear as bundled/acknowledged libraries in the README but their individual repo pages were not surfaced. The author has ~142 repos (not all listed).
- No detailed description of the Android app internals (it is closed, paid).

## Related projects by the same author and the protocol-documentation repos

### Takeaway
Tim Schneeberger maintains a cluster of firmware/audio tooling around GalaxyBudsClient, and the repo itself ships detailed reverse-engineered protocol documentation.

### Cited Findings
- `galaxy-buds-firmware-archive`: archive of Galaxy Buds firmware images, flashable with GalaxyBudsClient — [timschneeb repos](https://github.com/timschneeb?tab=repositories)
- `FirmwareProviderAPI`: unofficial firmware distribution API for the Galaxy Buds family — [timschneeb repos](https://github.com/timschneeb?tab=repositories)
- `SamsungFumoClient`: OMA-DM/FUMO client for retrieving firmware updates and metadata from Samsung's official servers — [timschneeb repos](https://github.com/timschneeb?tab=repositories)
- `BudsPro-Headtracking`: a Buds Pro head-tracking script (the project's only "scripting" offshoot) — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)
- Other author projects (audio, pinned): `RootlessJamesDSP` (system-wide JamesDSP for non-rooted Android), `JDSP4Linux`/`Audio4Linux`, `DDCToolbox` (DDC headset correction files) — [timschneeb repos](https://github.com/timschneeb?tab=repositories); [timschneeb search](https://github.com/timschneeb)
- Protocol docs shipped in the repo: `GalaxyBudsRFCommProtocol.md` (packet structure and message IDs for Buds 2019 / Buds+) and `GalaxyBudsPlus_HiddenDebugFeatures.md` — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient)

### RFCOMM protocol documentation (GalaxyBudsRFCommProtocol.md)
- Packet: Preamble `FE` (start) → Type byte (0=request,1=response) → payload size (1 byte) → Message ID (1 byte) → payload → 2-byte CRC16-CCITT over ID+payload → Postamble `EE` (end) — [GalaxyBudsRFCommProtocol.md](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsRFCommProtocol.md)
- Fragmented frames exist for large transfers (firmware); frame/extended-frame type depends on whether payload exceeds 250 bytes — [GalaxyBudsRFCommProtocol.md](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsRFCommProtocol.md)
- Example message IDs documented: UPDATE_TIME, MANAGER_INFO (Samsung flag + Android SDK version), EQUALIZER (presets 0-10, 0-4 Dolby variants), SET_AMBIENT_MODE/VOICE_FOCUS/VOLUME, LOCK_TOUCHPAD, SET_TOUCHPAD_OPTION, MUTE_EARBUD (Find My Gear), MAIN_CHANGE; inbound EXTENDED_STATUS_UPDATED / STATUS_UPDATED / RESP — [GalaxyBudsRFCommProtocol.md](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsRFCommProtocol.md)

### Gaps
- The README's "scripting" references point only to the external head-tracking script and the CLI/D-Bus interface — no scripting language embedded in the app itself was documented.

## Hidden/debug features the official app does not expose

### Takeaway
GalaxyBudsClient and its docs expose a large set of undocumented Buds+ debug commands via a data-stream inspector, including crash/shutdown triggers, firmware debug mode, and dumps of bonded devices with link keys and MAC addresses — none available in Samsung's app.

### Cited Findings (GalaxyBudsPlus_HiddenDebugFeatures.md)
- Disconnect (0x27); forced CPU-assertion crash/reboot (0x3D, 0x52), increments `EAST` counter in USAGE_REPORT; forced shutdown (0x53) — [HiddenDebugFeatures](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- Firmware debug mode (0x56): renames device `Popcorn_RF_Test`, enables unknown dev mode ("Try this at your own risk. Not recommended.") — [HiddenDebugFeatures](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- Unused pairing mode (0x72), believed a leftover from original Buds; close A2DP channel (0xBB) keeps RFCOMM open — [HiddenDebugFeatures](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- **Bonded-device / link-key dump**: 0xD4 dumps build info; 0xD6 dumps bonded device list including link keys and MAC addresses as ASCII — [HiddenDebugFeatures](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- Debug info commands: 0xA9 returns firmware version + both earbuds' MACs; 0xB6/0xCE/0xD1/0xE0-0xE5 return unidentified debug data — [HiddenDebugFeatures](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- Also exposed in-app: factory self-tests/diagnostics, serial number and device ID editing, coredump retrieval, custom EQ beyond presets — [GitHub README](https://github.com/timschneeb/GalaxyBudsClient); [pygalaxybuds writeup](https://tommie.github.io/a/2022/02/pygalaxybuds)

## Other third-party Galaxy Buds tools (Rust, Python, Linux, cross-platform)

### Takeaway
A varied ecosystem exists beyond GalaxyBudsClient: Rust libraries and a Rust CLI (LiveBudsCli/`earbuds`), a Python library (pygalaxybuds), the newer multi-brand BudsLink Linux app, and Galaxy Buds support inside Gadgetbridge.

### Cited Findings
- **LiveBudsCli** (JojiiOfficial/livebudscli, crate `earbuds`): Rust CLI for Linux; GPL-3.0; supports Buds Live, Buds+, Buds Pro, Buds2, Buds2 Pro; EQ, touchpad lock, ANC/ambient, battery/voltage/temp status, tap-action changes, MPRIS auto play/pause, PulseAudio sink switching, low-battery notifications, JSON output, background daemon; connects via BlueZ + D-Bus — [livebudscli](https://github.com/JojiiOfficial/livebudscli)
- **galaxy_buds_rs** (Rust crate): "reverse engineered rust wrapper for the GalaxyBuds bluetooth protocol"; send-side lock/unlock touchpad, noise reduction, EQ, sound sync, mute, find-my-earbuds; latest 0.2.10 (Aug 2021); GPL-3.0; uses `bluetooth-serial-port-async` (RFCOMM) — [lib.rs/galaxy_buds_rs](https://lib.rs/crates/galaxy_buds_rs); [docs.rs](https://docs.rs/galaxy_buds_rs/0.2.7/galaxy_buds_rs)
- **galaxy_buds_live_rs / GalaxyBudsLive-rs** (JojiiOfficial): separate Rust crate targeting the Buds Live protocol — [GalaxyBudsLive-rs](https://github.com/JojiiOfficial/GalaxyBudsLive-rs)
- **pygalaxybuds** (Tommie, 2022): Python library + `galaxybudsctl` CLI, reverse-engineered from the Buds Pro APK; Linux-only (PyBluez); insecure RFCOMM socket, no request-response IDs, supports coredump retrieval; notes closing case lid resets BT connection — [pygalaxybuds writeup](https://tommie.github.io/a/2022/02/pygalaxybuds)
- **BudsLink** (maniacx/BudsLink): newer multi-brand Linux Flatpak app (2026), GPL-3.0, ~289 stars; supports AirPods/Sony/Samsung/Bose etc.; reads Buds battery, ambient and ANC settings; uses Linux Bluetooth protocols (L2CAP and RFCOMM sockets); notes Buds BT socket is single-app-at-a-time (conflicts with other Buds apps) — [BudsLink repo](https://github.com/maniacx/BudsLink); [OMG! Ubuntu](https://www.omgubuntu.co.uk/2026/06/budslink-airpods-galaxy-buds-linux); [Linuxiac](https://linuxiac.com/budslink-brings-airpods-and-galaxy-buds-controls-to-linux/)
- **Gadgetbridge** has a documented Galaxy Buds protocol implementation (open-source) — [gadgetbridge.org Galaxy Buds protocol](https://gadgetbridge.org/internals/specifics/galaxy-buds-protocol/)

### Inferences
- The Rust and Python tools are Linux-only and model-limited compared to GalaxyBudsClient, which remains the most complete and cross-platform. (Inference from feature comparison across sources.)

### Gaps
- No dedicated Home Assistant Galaxy Buds integration or official Tasker/Buds API was found; the only paths are indirect (Samsung's own widgets, or Tasker bridging a BudsLink-type tool). No verified working chain. — [HA/Tasker search](https://home-assistant-guide.com/2021/06/02/how-to-easily-integrate-tasker-with-home-assistant/)
- "GearBudsClient" was not found as a real project name in searches (likely a confusion with GalaxyBudsClient); flag as unverified.

## Community spaces where protocol work happens

### Takeaway
Protocol work happens mostly on GitHub (issues/discussions in GalaxyBudsClient and the Rust/Python repos) and was publicized on XDA; dedicated subreddits exist but direct protocol-development threads were not pinned down.

### Cited Findings
- XDA Developers published the original coverage of the reverse-engineering work and the RFCOMM protocol structure — [XDA Developers](https://www.xda-developers.com/samsung-galaxy-buds-manager-open-source-unofficial-windows-client/)
- GalaxyBudsClient GitHub issues (118 open) and the repo's protocol markdown files are the primary venue for protocol discussion — [GitHub issues](https://github.com/timschneeb/GalaxyBudsClient/issues)
- OMG! Linux covered GalaxyBudsClient for Linux desktop users — [OMG! Linux](https://www.omglinux.com/manage-galaxy-buds-on-linux-with-this-open-source-app/)

### Gaps
- Could not confirm specific active XDA forum threads, a project Discord, or precise subreddit protocol threads (r/galaxybuds, r/GalaxyBudsPro exist but no specific protocol-dev thread was verified). Flag as uncertain.
