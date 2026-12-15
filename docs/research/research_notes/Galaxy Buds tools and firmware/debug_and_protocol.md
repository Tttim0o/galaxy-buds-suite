# Galaxy Buds Hidden/Debug Features and RFCOMM/SPP Protocol Reverse-Engineering

Scope: undocumented debug/engineering commands on Galaxy Buds (esp. Buds+), the low-level SPP
message protocol, and the community reverse-engineering methodology. Primary source is the
open-source GalaxyBudsClient project (formerly `ThePBone/GalaxyBudsClient`, now
`timschneeb/GalaxyBudsClient`, GPLv3, unaffiliated with Samsung). Numeric message IDs below were
read directly from the repo source as of Dec 2026.

## Q1: Documented hidden debug features (debug mode, coredump, trace, bonded-list/link-key dump, build info, serial, water history, self-test, A2DP disconnect, factory test)

### Takeaway
GalaxyBudsClient documents a large set of undocumented debug/engineering message IDs; the numeric
IDs are enumerated in `MsgIds` (`SppMessageEnums.cs`), and the behavioral notes for Buds+ are in
`GalaxyBudsPlus_HiddenDebugFeatures.md`. Confirmed features include debug data dumps, coredump and
trace-log extraction, a bonded-device/link-key dump (0xD4/212 and 0xD6/214), build info, serial
numbers, a 180-byte water-detection history, self-test, and an A2DP-channel-close command.

### Cited Findings — numeric message IDs from the `MsgIds` enum
All values decimal unless noted. Source: [`SppMessageEnums.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessageEnums.cs)
- `HIDDEN_CMD_MODE = 18`, `HIDDEN_CMD_DATA = 19` — enter hidden/engineering command mode and send command data
- `HIDDEN_FACTORYINFO_MODE1 = 21` (also called `COMMAND_FOR_TEST_HANDLER`), `HIDDEN_FACTORYINFO_MODE2 = 22`, `HIDDEN_FACTORYINFO_MODE3 = 23`
- `SET_DEBUG_MODE = 32` — enable debug mode (unlocks sensor/version data)
- `DEBUG_MODE_LOG = 33`
- `DEBUG_SKU = 34` — returns SKU (often zero-data; "at least four bytes may contain information")
- `READ_WATER_DETECTION_HISTORY = 35`
- `DEBUG_GET_VERSION = 36`
- `DEBUG_GET_ALL_DATA = 38` — returns version data + live sensor measurements
- `DEBUG_BUILD_INFO = 40` — device build strings for both earbuds
- `DEBUG_SERIAL_NUMBER = 41` — serial numbers of both earbuds
- `LOG_COREDUMP_COMMIT_SUICIDE = 48`, `LOG_COREDUMP_DATA_SIZE = 49`, `LOG_COREDUMP_DATA = 50`, `LOG_COREDUMP_COMPLETE = 51`, `LOG_COREDUMP_DATA_DONE = 56` — coredump extraction sequence
- `LOG_TRACE_START = 52`, `LOG_TRACE_DATA = 53`, `LOG_TRACE_COMPLETE = 54`, `LOG_TRACE_ROLE_SWITCH = 55`, `LOG_TRACE_DATA_DONE = 57` — trace-log extraction sequence
- `LOG_SESSION_OPEN = 58`, `LOG_SESSION_CLOSE = 59`, `LOG_GET_CONFIG = 60`, `LOG_SET_CONFIG = 61`
- `AGING_TEST_REPORT = 74`, `ACT_TEST_CMD = 75` — factory aging/activation test
- `RESET = 80`
- `STATUS_ALERT = 87` — on Buds3 Pro, sent when water is detected and charging is stopped
- `VERSION_INFO = 99`, `VERSION_INFO_LONG = 104`
- `SELF_TEST = 171`
- `FOTA_DEVICE_INFO_SW_VERSION = 180`
- `CRADLE_SERIAL_NUMBER = 205`, `RESET_BATTERY_SOC_CYCLE = 207`
- `UNK_DUMP_BONDED_DEVICES = 212` (= 0xD4), `UNK_BONDED_DEVICES = 214` (= 0xD6) — bonded-device/link-key dump (see Q2)
- `DEBUG_ERROR_CODE = 241` (0xF1), `DEBUG_EVENT = 242` (0xF2) — generic engineering event/error channel
- `UNK_SPP_ALT = 1` — wrapper ID for the alternative SMEP protocol (see Q3)

### Cited Findings — Buds+ behavioral notes (`GalaxyBudsPlus_HiddenDebugFeatures.md`)
These are sent via GalaxyBudsClient's data-stream inspector (Settings > developer mode). Source: [`GalaxyBudsPlus_HiddenDebugFeatures.md`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- `0x27 (39)` Disconnect — disconnects with no auto-reconnect; empty request.
- `0x3D (61)` / `0x52 (82)` Manual crash — triggers CPU assertion exception + reboot; increments the `EAST` counter by 1–4; returns one zero byte.
- `0x53 (83)` Forced shutdown — shuts earbuds down (possibly unrecoverable crash); reboot by placing both buds in case; does not increment `EAST`.
- `0x56 (86)` Firmware debug mode — disconnects host and renames device to **"Popcorn_RF_Test"**; author reports it caused a sound freeze requiring factory reset; advises against use.
- `0x72 (114)` Unused pairing mode — plays jingle, disconnects, enters pairing mode.
- `0xBB (187)` **Close A2DP channel** — closes the audio channel while keeping the RFCOMM serial link up; triggers an `0xF2` event and appears to increment `EAST`.
- `0xD4 (212)` and `0xD6 (214)` — bonded/build data (see Q2 for the exact discrepancy).
- `0xA9 (169)` device info — 12-byte ASCII FW version at index 0; L/R MAC addresses (6 bytes each at indexes 20 and 26); main-connection flag at index 27 (0x01=Left, 0x00=Right); paired flag at index 28.
- `0xCE (206)` — 16 bytes (first 8 = left, last 8 = right); purpose unknown.
- `0xE2–0xE5 (226–229)` — echo the first 4–5 bytes of any payload sent.
- `0xF2 (242)` — generic firmware event; returns an error code.

### Cited Findings — payload formats confirmed in decoders
- **Water-detection history**: payload is exactly **180 bytes = 20 records × 9 bytes**; each record = 8-byte little-endian `int64` Unix epoch-millisecond timestamp + 1 byte `detected` flag (non-zero = water detected). A zero timestamp means empty slot. Source: [`WaterDetectHistoryDecoder.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/Decoder/WaterDetectHistoryDecoder.cs)
- **Bonded devices (214/0xD6)**: the entire payload is decoded as a raw **ASCII string** (`Encoding.ASCII.GetString(payload)`). Source: [`BondedDevicesDecoder.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/Decoder/BondedDevicesDecoder.cs)
- Dedicated decoders also exist for: `DebugBuildInfoDecoder`, `DebugGetAllDataDecoder`, `DebugModeVersionDecoder`, `DebugSerialNumberDecoder`, `DebugSkuDecoder`, `SelfTestDecoder`, `LogCoredumpDataDecoder`, `LogCoredumpDataSizeDecoder`, `LogTraceDataDecoder`, `LogTraceStartDecoder`, `CradleSerialNumberDecoder`, `FitTestDecoder`, `OverheatDecoder`, `HiddenCmdDataDecoder`. Source: [Decoder directory listing (GitHub API)](https://api.github.com/repos/timschneeb/GalaxyBudsClient/contents/GalaxyBudsClient/Message/Decoder)

### Inferences
- Coredump and trace extraction use multi-message handshake sequences (size → data chunks → done/complete) and are transported as fragmented messages (see Q3), consistent with large binary transfers.
- `EAST` is a persistent crash/assertion counter in firmware the author uses to confirm whether a command triggered a real crash.

### Gaps
- `GalaxyBudsPlus_HiddenDebugFeatures.md` (as summarized) does not itself describe coredump, trace, water-history, self-test, or serial-number payloads in prose; those come from the enum + decoders, which is strong but not the same as a narrated writeup.

## Q2: Security implication of the bonded-list/link-key dump (0xD4/212, 0xD6/214)

### Takeaway
GalaxyBudsClient documents that the bonded-list dump returns BR/EDR and LE bonded peer addresses
**and their Bluetooth link keys** as plain ASCII over the RFCOMM link. This is an information-
disclosure concern, but as of Dec 2026 I found no CVE or formal security advisory specifically
attributing a link-key-extraction vulnerability to Galaxy Buds; the publicly documented link-key
extraction attacks target other vendors' (Airoha-based) headphones.

### Cited Findings
- Per `GalaxyBudsPlus_HiddenDebugFeatures.md` (summarized): the bonded-list dump "returns the Bluetooth BR/EDR and LE bonded devices, peer addresses, and link keys as ASCII, one line per message." Sending an address is said to remove that entry (unreliable); an invalid address returns `"Wrong bonded bd.addr"` with size 0. Source: [`GalaxyBudsPlus_HiddenDebugFeatures.md`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/../GalaxyBudsPlus_HiddenDebugFeatures.md)
- In the enum, `212 = UNK_DUMP_BONDED_DEVICES` (the request/trigger) and `214 = UNK_BONDED_DEVICES` (the data response, decoded as ASCII). Source: [`SppMessageEnums.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessageEnums.cs)
- **CVE-2024-58101** (NVD): Galaxy Buds and Buds2 are pairable by default with no way to disable pairing mode, potentially allowing audio takeover or microphone recording; Samsung rates it low severity. (This is an auto-pairing issue, not link-key extraction.) — [NVD CVE-2024-58101](https://nvd.nist.gov/vuln/detail/CVE-2024-58101)
- Airoha-chipset research (ERNW, 2025) demonstrated copying the Bluetooth link key from affected headphones to hijack the phone↔headphone connection; **Galaxy Buds were not in the published affected-device list**. — [heise coverage](https://heise.de/-10460704); [BleepingComputer](https://www.bleepingcomputer.com/news/security/bluetooth-flaws-could-let-hackers-spy-through-your-microphone/amp/)
- A 2025 academic paper, "Stealtooth," describes silent link-key overwriting across 10 commercial Bluetooth audio devices (devices not individually named). — [arXiv 2507.00847](https://arxiv.org/html/2507.00847v2)

### Inferences
- Exposing stored link keys over the SPP control channel means any already-bonded host (or an app on it) can read the keys for *every* device the buds have paired with. Those keys could enable impersonation/MITM of the legitimate phone↔buds link. Practical risk is gated by the fact that the requester must already be bonded and on the RFCOMM channel, so this reads as a local info-disclosure / defense-in-depth weakness rather than a documented remote exploit.

### Gaps
- No primary Samsung security bulletin or CVE was found that names the 0xD4/0xD6 link-key dump as a tracked vulnerability. Whether the dump is still present/accessible on current firmware (2026) is not confirmed by a dated source.
- **Discrepancy to flag for the writer:** the summarized `HiddenDebugFeatures.md` text attributes *build info* to `0xD4 (212)` and the *bonded/link-key dump* to `0xD6 (214)`, whereas the `MsgIds` enum names `212 = UNK_DUMP_BONDED_DEVICES` and `214 = UNK_BONDED_DEVICES` (and has a separate `DEBUG_BUILD_INFO = 40`). The two sources disagree on which of 0xD4/0xD6 is "build info." The enum and the user's framing agree that 0xD4/0xD6 together are the bonded-list/link-key dump pair; treat the "0xD4 = build info" line as a likely doc error or model-specific overlap.

## Q3: Low-level SPP message protocol (framing, CRC16-CCITT, IDs, SMEP, fragmentation)

### Takeaway
Each message is framed by a 1-byte SOM and 1-byte EOM, a 1–2 byte header encoding payload size +
fragment/response flags, a 1-byte message ID, the payload, and a 2-byte CRC16-CCITT over
ID+payload. Framing bytes differ by device generation: legacy 0xFE/0xEE (original 2019 Buds),
standard 0xFD/0xDD (Buds+ and most later), and the alternative "SMEP" protocol 0xFC/0xCC (newest
models), which carries a property-based TLV scheme.

### Cited Findings — framing constants
Source: [`SppMessageEnums.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessageEnums.cs) (`MsgConstants`)
- `SmepSom = 0xFC`, `SmepEom = 0xCC`
- `Som = 0xFD`, `Eom = 0xDD` (standard — Buds+ and later)
- `LegacySom = 0xFE`, `LegacyEom = 0xEE` (original Galaxy Buds; the `SppLegacyMessageHeader` feature)

### Cited Findings — frame structure (standard, non-fragmented)
Source: [`SppMessage.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessage.cs)
- Layout: `SOM(1) | header | MsgId(1) | payload(n) | CRC16(2) | EOM(1)`.
- **Standard header = 2-byte little-endian `short` = Size**, where `Size = MsgIdSize(1) + payload.Length + CrcSize(2)`. On encode, the fragment flag ORs bit `32` into the high byte (`header[1] |= 32`, i.e. mask `0x2000`); the response flag ORs bit `16` (`header[1] |= 16`, i.e. mask `0x1000`).
- On decode: `IsFragment = (header & 0x2000) != 0`; `size = header & 0x3FF` (low 10 bits); `payloadSize = size - 3`.
- **Legacy header** (original Buds): instead of the 2-byte header, writes a 1-byte `Type` then a 1-byte `Size`.
- Minimum valid packet is 6 bytes.

### Cited Findings — CRC16-CCITT
Source: [`SppMessage.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessage.cs)
- Computed as `Utils.Crc16.crc16_ccitt(Id, Payload)` — i.e. over the message ID byte concatenated with the payload (not the header, SOM, or EOM).
- Transmitted 2 bytes; on decode the two CRC bytes are read then **byte-swapped** into the check buffer (`crcData[^2]=crc2; crcData[^1]=crc1`), and validity is verified by recomputing CRC over `Id+payload+crcBytes` and checking the result `== 0` (a standard CRC "remainder-zero" self-check).
- The upstream notes reference an external gist for polynomial/init details: `https://gist.github.com/ThePBone/435b625418945592d7a0a3f04adc67b0` (returned HTTP 404 on fetch — gist appears removed/unavailable as of Dec 2026).

### Cited Findings — SMEP (alternative protocol)
Source: [`SppAlternativeMessage.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppAlternativeMessage.cs)
- SMEP messages are wrapped in a normal SPP message with ID `UNK_SPP_ALT (1)` but using SOM `0xFC`/EOM `0xCC`; the real command ID is prepended as the first payload byte.
- It is **property-based**: `READ_PROPERTY` / `WRITE_PROPERTY` operate on an `AltProperty` enum. Properties are encoded TLV-style: 2-byte little-endian property id, 1-byte length, then value (`[(byte)Type, (byte)((int)Type >> 8), (byte)Response.Length] + Response`).
- `AltProperty` values include `SUPPORTED_FEATURES = 256`, feature flags `257–290` (e.g. `FEATURE_BATTERY=257`, `FEATURE_LE_AUDIO=284`, `FEATURE_AURACAST=285`), and state properties `512+` (`ALL_CURRENT_STATES=512`, `STATE_MODEL=513`, `STATE_BATTERY_L=520`, `STATE_BATTERY_CRADLE=522`, `STATE_BINARY_VERSION_STR=535`, etc.). Used by the newest models (e.g. Buds3 line).

### Cited Findings — fragmentation
- Fragmented messages are "only used for large data transmissions (e.g. Firmware OTA, Core Dumps, Trace Dumps)"; the protocol notes explicitly skip documenting the fragment payload format. Source: [`Galaxy Buds Plus RFComm Protocol Notes.md`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/Galaxy%20Buds%20Plus%20RFComm%20Protocol%20Notes.md); corroborated by [Gadgetbridge Galaxy Buds protocol page](https://gadgetbridge.org/internals/specifics/galaxy-buds-protocol/)

### Cited Findings — Gadgetbridge independent description (original Buds / legacy framing)
Source: [Gadgetbridge Galaxy Buds protocol](https://gadgetbridge.org/internals/specifics/galaxy-buds-protocol/)
- Frame: Preamble `FE` (1) | Type `0`=Request/`1`=Response (1) | Payload size (1) | Message ID (1) | payload | CRC16-CCITT over ID+content (2) | Postamble `EE` (1). This matches GalaxyBudsClient's *legacy* header path.
- Gadgetbridge notes GalaxyBudsClient uses a "special debug option that changes the message_ids," and that Gadgetbridge itself only reads battery and so ignores the debug data.

### Inferences
- The protocol notes/Gadgetbridge describe the payload-size field as 11 bits (size + 1 fragment bit + 1 response bit in a 2-byte header), but the current C# decoder masks size with `0x3FF` (10 bits) and uses bit `0x2000` for fragment and `0x1000` for type. This is a minor spec-vs-implementation drift; the `0x3FF`/`0x2000`/`0x1000` masks are what the shipping client uses.
- **Apparent encoder/decoder inconsistency to flag:** the encoder sets the `0x1000` bit when `Type == Response`, but the decoder reads `(header & 0x1000) != 0 ? Request : Response`. Read literally these disagree on the polarity of the type bit; the writer should not over-state the exact Request/Response bit meaning without checking a known-good capture.

### Gaps
- Exact CRC16-CCITT polynomial/init/reflection values are not in the fetched sources (the referenced gist 404s). CRC16-CCITT commonly means poly 0x1021; init is typically 0xFFFF or 0x0000, but this is unconfirmed here — flag rather than assert.
- SOM/EOM 0xFD/0xDD vs 0xFE/0xEE: the user's prompt listed 0xFD/0xDD; confirmed, but note 0xFE/0xEE is the *legacy* (original Buds) pair, and 0xFC/0xCC is SMEP. All three are real; which applies depends on the model.

## Q4: Reverse-engineering methodology (jadx, HCI snoop, Wireshark, byte diffing)

### Takeaway
The community method is: decompile Samsung's official Galaxy Wearable / plugin APKs with jadx,
enable Android's Bluetooth HCI snoop log to capture the SPP/RFCOMM traffic, analyze the resulting
btsnoop file in Wireshark (filtering by the device address), and diff payload bytes while toggling
settings in the official app. GalaxyBudsClient's author states the project is built from exactly
this kind of RFCOMM-protocol research plus disassembly of the official apps.

### Cited Findings
- GalaxyBudsClient's author states he "disassembled the official Galaxy Buds apps for Android to gain more insight into these devices' inner workings," and the project is "a product of research on the custom RFComm Serial Protocol the Buds use to receive and send binary (configuration) data." Source: [GalaxyBudsClient README](https://github.com/timschneeb/GalaxyBudsClient)
- General pipeline (corroborating, non-Samsung-specific): pull HCI logs with `adb`, open in Wireshark, decompile the companion APK with jadx-gui; filter Wireshark by the gadget's BD address / payloads. Source: [OnePlus Buds RE writeup](https://aasheesh.vercel.app/blog/oneplus-buds)
- Android Developer Options expose an "Enable Bluetooth HCI snoop log" toggle; after enabling, perform the action to capture it. The log often requires root or an `adb bugreport` to retrieve because file locations vary by device/Android version. Source: [Gadgetbridge "Inspect Bluetooth packets"](https://gadgetbridge.org/internals/development/bluetooth/)
- A separate Python Galaxy Buds project (`pygalaxybuds`) documents the same general approach of capturing and decoding the RFCOMM stream. Source: [tommie.github.io pygalaxybuds](https://tommie.github.io/a/2022/02/pygalaxybuds)

### Inferences
- "Byte diffing" is implicit in the method: capture btsnoop while flipping one setting in Galaxy Wearable, isolate the single SPP frame that changed, and map the changed byte(s) to that setting's message ID/payload offset. This is how most of the `MsgIds` and payload offsets in the repo were derived.

### Gaps
- I did not find a single dedicated ThePBone blog post that walks through his exact HCI→Wireshark→jadx workflow end-to-end; the methodology is reconstructed from the README plus corroborating third-party RE writeups. Flag as inference for the detailed step order.

## Q5: Undocumented / unmapped message IDs and community mapping efforts

### Takeaway
The repo marks still-unidentified IDs with an `UNK_` prefix and a guessed name; the main
undocumented IDs are `UNK_SPP_ALT = 1`, `UNK_DUMP_BONDED_DEVICES = 212`, and
`UNK_BONDED_DEVICES = 214`. Beyond the named enum, `GalaxyBudsPlus_HiddenDebugFeatures.md` lists
several IDs whose payloads are observed but whose meaning is unknown.

### Cited Findings
- The enum's header comment: "`UNK_` - Undocumented ID with guessed name/meaning" and links to `GalaxyBudsPlus_HiddenDebugFeatures.md`. The `UNK_`-prefixed IDs present are `UNK_SPP_ALT = 1`, `UNK_DUMP_BONDED_DEVICES = 212`, `UNK_BONDED_DEVICES = 214`. Source: [`SppMessageEnums.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/SppMessageEnums.cs)
- Buds+ IDs with observed-but-unexplained data (per the hidden-features doc): `0xB6 (182)` (two messages, one per bud, prefixed ASCII `L`/`R`); `0xCE (206)` (16 bytes, no known link to battery/touch/proximity/accel/wear); `0xD1 (209)` and `0xE0–0xE5 (224–229)` (unidentified; `0xE2–0xE5` echo input); `0xCF (207)` and `0xD0 (208)` (no visible effect, return result codes 0x00/0x01). Source: [`GalaxyBudsPlus_HiddenDebugFeatures.md`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsPlus_HiddenDebugFeatures.md)

### Inferences
- Community mapping is ongoing and incremental via the GitHub repo (issues/PRs adding decoders and renaming `UNK_` IDs as behavior is confirmed); the presence of per-ID decoder classes shows most IDs have been fully mapped and only a handful remain genuinely `UNK_`.

### Gaps
- I did not pull the repo's open issues/discussions in this pass, so I cannot cite specific threads where a particular `UNK_` ID is actively being mapped.

## Q6: Engineering-mode / factory test commands (ACT_TEST, aging, RF test, self-test)

### Takeaway
Factory/engineering tests run through the hidden-command channel (`HIDDEN_CMD_MODE = 18`,
`HIDDEN_CMD_DATA = 19`, `ACT_TEST_CMD = 75`, `AGING_TEST_REPORT = 74`, `SELF_TEST = 171`) and
carry a large table of 2-byte "TWU_AT_CMD_ID" factory commands enumerated in `HiddenCmds.cs`,
covering RF TX/RX test modes, sensor self-tests, serial/SKU programming, and factory reset.

### Cited Findings — selected factory AT commands (2-byte IDs)
Source: [`HiddenCmds.cs`](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/GalaxyBudsClient/Message/HiddenCmds.cs)
- Identity/programming: `0x000B TWU_AT_CMD_ID_SERIAL_NUMBER_SET`, `0x000C ..._SERIAL_NUMBER_GET`, `0x007D ..._SKU_CODE_SET`, `0x007E ..._SKU_CODE_GET`, `0x00AD ..._DID_SET`, `0x00AE ..._DID_GET`, `0x0030/0x0031 BT_ADDR_PEER_SET/GET`, `0x0047/0x0048 BT_ADDR_LOCAL_SET/GET`, `0x007F PCB_VER_GET`.
- Sensor self-tests: `0x0012 ACC_SELFTEST`, `0x001C GYRO_SELFTEST`, `0x000E ACC_XYZ_READ`, `0x001F PROXIMITY_1_CHECK`, `0x0078 HALL_IC_TEST`, `0x00AF TSP_INT_PIN_TEST`, `0x0009 TSP_SELF_TEST_ABS_VALUE_GET`.
- **RF test modes**: `0x0056 RF_TEST`; LE TX/RX per-channel tests `0x0034–0x0046` (e.g. `LE_TX_TEST_CH0/CH19/CH39`, payload 0x0F / 0xAA variants, carrier, band-emission, `LE_RX_TEST_END`); EDR tests `0x0091 EDR_TX_TEST_CH38`, `0x0094 EDR_RX_TEST_CH38`, `0x0096 EDR_TEST_END`; LE PHY `0x0097 PHY_1M`, `0x0098 PHY_2M`; BT TX tests `0x00A7–0x00AA`.
- Power/lifecycle: `0x0055 FACTORY_RESET`, `0x005B POWER_OFF`, `0x005C SHIP_MODE_SET`, `0x004A SLEEP_MODE_SET`, `0x0075 POWER_OFF_TIMER_THREE_MIN`.
- Battery/thermal: `0x004D THERMISTOR_TEMP_GET`, `0x004F/0x0050 OUT/IN_BATT_VOLTAGE_GET`, `0x0077 BATT_CHARGING_CURRENT_GET`, `0x0085 BATT_FUEL_GAUGE_SOC_GET`, `0x0086 ..._CURRENT_GET`.
- Audio/misc test: `0x004E FCBTTEST`, `0x0057/0x005A/0x00B0/0x00B1 SPKSTEST`, `0x0058 TSPPTEST`, `0x00B2 AUDIO_ANC_VOLUME_LEVEL_SET`, `0x00B4/0x00B5 VPU_OFF/ON`, `0x002E BT_ENABLE`, `0x0074 PGM_LOG`.

### Inferences
- The `TWU_AT_CMD_ID_*` naming (and `FCBTTEST`/`SPKSTEST`/`TSPPTEST` strings) indicates these are Samsung's internal factory/line-test commands, dispatched to a firmware "test handler" (`HIDDEN_FACTORYINFO_MODE1` is literally aliased `COMMAND_FOR_TEST_HANDLER`). `ACT_TEST` = activation test, `AGING_TEST` = burn-in/aging test — standard manufacturing QA stages.

### Gaps
- Exact wire encoding for wrapping a `TWU_AT_CMD_ID` inside `HIDDEN_CMD_DATA`/`ACT_TEST_CMD` (argument format, response parsing) was not fully read in this pass; `HiddenCmdDataDecoder.cs` exists but its parsing detail wasn't extracted. Also the AT-command table shown is the first ~half of `HiddenCmds.cs` (it continues past `0x00B5`).
