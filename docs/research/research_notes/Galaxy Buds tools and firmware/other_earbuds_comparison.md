# Reverse-Engineering & Firmware Hacking of Non-Samsung TWS Earbuds (Comparison)

Scope: Apple AirPods protocol/motion RE and community apps; AirPods-as-mouse/motion-controller projects; hackable TWS SoC platforms (Qualcomm/CSR, Airoha/MediaTek, Bestechnic/BES, Realtek); hardware debug (JTAG/SWD/UART) and firmware dumping; and the broad signed-RTOS-vs-open-SDK lesson. State reflects late-2025/2026 sources. "Confirmed" vs "rumored" flagged throughout.

## Apple AirPods: AAP protocol RE, control apps (LibrePods/MagicPods/CAPod), and what's locked down

### Takeaway
AirPods run proprietary signed Apple firmware on Apple's own silicon (H1/H2), so NO custom firmware exists; community work is entirely about reverse-engineering the *host-side control protocol* (AAP/AACP over Bluetooth) to replicate iOS-exclusive features on Android/Linux/Windows. LibrePods is the leading 2025 effort; battery/ANC/ear-detection/gestures are unlocked, but head-tracked spatial audio and Find My remain unsolved.

### Cited Findings
- AAP = Apple Accessory Protocol (also called AACP), an L2CAP-based protocol for communication between Apple headphones and iOS/macOS; first public documentation is tyalie's `AAP-Protocol-Definition` repo (written in Kaitai Struct), which notes Apple removed AAP-language parsing in macOS above Mojave 10.14 — [tyalie/AAP-Protocol-Defintion](https://gh.hhj520.top/tyalie/AAP-Protocol-Defintion); [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- LibrePods (github.com/librepods-org/librepods, Kotlin + a Rust/Linux rewrite with `aacp.rs`/`att.rs`) reverse-engineers the proprietary AirPods protocol to unlock noise control, ear detection, battery status and more on Android and Linux — [MacRumors](https://www.macrumors.com/2025/11/21/librepods-unlocks-airpods-features-android/); [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- A search-summary states AAP runs over L2CAP on PSM 0x1001; this is NOT independently confirmed — the tyalie repo describes AAP as L2CAP-based but does not publicly state the PSM, and 0x1001 is merely the start of the Bluetooth Classic *dynamic* PSM range (consistent with AAP being BR/EDR, not BLE). Treat PSM 0x1001 as plausible/unconfirmed — [WebSearch synthesis]; [Bumble l2cap.py dynamic range](https://android.googlesource.com/platform/external/python/bumble/+/c2959da/bumble/l2cap.py)
- To unlock locked features, LibrePods spoofs the Bluetooth Device ID (DID) profile so AirPods treat the host as an Apple device. On Linux: set `DeviceID = bluetooth:004C:0000:0000` in `/etc/bluetooth/main.conf` (0x004C = Apple's Bluetooth vendor ID). On Android the "act as Apple device" toggle requires the Xposed framework + LibrePods module (i.e., root) — [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- LibrePods confirmed-working feature matrix: listening/noise-control mode change, ear detection, accurate battery status, rename, conversational awareness, auto-connect (all Android + Linux); head gestures and heart-rate monitoring are Android-only (heart rate is experimental on `android/rewrite` branch, head gestures "AI-generated" and "will not be implemented" on Linux); transparency customization, loud-sound reduction, hearing-aid mode, and Bluetooth multipoint (2-device) require VendorID spoofing — [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- NOT yet reverse-engineered / unsolved in LibrePods: head-tracked spatial audio ("Unknown" on both platforms; app does not pass head-tracking data to Android for HRTF), Find My features ("needs further RE"), and hi-res two-way audio stream details (marked "AAC-ELD mono 64kHz?") — [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- Root may be needed on Android for spatial-audio head tracking, Find My, and exposing two-way audio to other apps/telephony — [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- Root requirement is device/version dependent: MacRumors says LibrePods currently requires rooted Android + Xposed; the repo README says on ColorOS/OxygenOS 16 and Pixel (Android 16 QPR3 + latest Play system update) most features work without root, and points other non-root users to the CAPod app — [MacRumors](https://www.macrumors.com/2025/11/21/librepods-unlocks-airpods-features-android/); [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- Linux work also uses a Wireshark AAP dissector by Nojus (pabloaul/apple-wireshark); the LibrePods dev says he reverse-engineered the protocol himself before that dissector existed — [WebSearch synthesis of LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- MagicPods = Windows (and Steam Deck) desktop companion by Aleksandr Maslov; shows per-bud + case battery; needs only Bluetooth 4.0+. LibrePods README calls MagicPods "LibrePods for Windows" — [SourceForge MagicPods](https://sourceforge.net/app/magicpods/); [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- AirPods are NOT affected by the 2025 Airoha chip vulnerabilities because they use a different (Apple proprietary) Bluetooth architecture; AirPods Pro 2/3 got firmware 8B41 the same day but needed no CVE fix — [CyberInsider](https://cyberinsider.com/exploit-tool-for-bluetooth-flaws-impacting-millions-of-headphones-now-available/)

### Inferences
- The AirPods RE ecosystem is "protocol emulation," not "firmware modding": nobody dumps or reflashes AirPods firmware; they impersonate an Apple host and speak AAP. This is the sharpest contrast with open-SoC earbuds below.
- The DID-spoofing requirement implies Apple gates premium features server-side-in-firmware by checking the connected host's vendor ID — a soft lock that RE defeats, unlike cryptographic signing which it cannot.

### Gaps
- No primary source confirms the exact AAP L2CAP PSM or gives a byte-level packet structure in the fetched material (would need the Kaitai `.ksy` files or a capture).
- "OpenPods" (named in the task) did not surface in searches; the active modern projects are LibrePods, MagicPods, and CAPod. OpenPods appears defunct/superseded — unverified.

## AirPods-as-mouse / motion-controller projects (concrete examples)

### Takeaway
Multiple working open-source projects turn AirPods head-tracking into a cursor/controller — AirCursor and PodsControlMac on macOS (via Apple's `CMHeadphoneMotionManager`), and MousePods on Linux (via raw Bluetooth RE, no Apple API). The hard constraint everywhere: AirPods only stream motion to the device *currently playing their audio*.

### Cited Findings
- **MousePods (Linux)** by Matteo Gaudioso: Python app reading AirPods IMU and mapping head movement to mouse input with NO Apple device; moves cursor via a virtual `uinput` device (works on Wayland) at 120 Hz with One-Euro smoothing. Confirmed on AirPods 3 and AirPods Pro 2. Can feed opentrack for flight/racing sims. Repo: github.com/starman-tech/mousepods — [Hackaday](https://hackaday.com/?p=1398217); [WebSearch synthesis]
- MousePods key RE discovery: on Linux the default L2CAP MTU is too small for the full payload; motion-sensor data stays hidden until MTU is raised to match iOS's larger default. AirPods 3 were a prior "blind spot" because they "do things differently" and nobody had worked out how to talk to them. Dev used Claude Code to run hundreds of probes; findings are in the repo's `DISCOVERIES.md` — [Hackaday](https://hackaday.com/?p=1398217)
- **AirCursor (macOS)** (github.com/m-afham/AirCursor): reads head motion via `CMHeadphoneMotionManager` (attitude at ~25 Hz), converts to angular rates, applies dead-zone + sensitivity + bounded acceleration + 120 Hz smoothing, and injects movement with `CGEvent`. Mapping is relative/velocity-based (no calibration, no drift). Requires macOS 15 Sequoia+. Supports AirPods Pro (any gen), AirPods Max, AirPods 3rd-gen+, Beats Fit Pro — [AirCursor README](https://raw.githubusercontent.com/m-afham/AirCursor/main/README.md); [BGR](https://www.bgr.com/2322343/use-airpods-as-mouse-air-cursor-app/)
- **PodsControlMac / HeadFlow (macOS)**: built with Core Motion + CGEvent; turn head left/right = horizontal cursor, tilt up/down = vertical — [dev.to writeup](https://dev.to/sumionochi/podscontrolmac-1fff)
- **AirPodsPro-Motion-Sampler** (github.com/tukuyo/AirPodsPro-Motion-Sampler): sample app that streams `CMHeadphoneMotionManager` data and exports to CSV — reference tool for the motion RE community — [GitHub via WebSearch](https://github.com/tukuyo/AirPodsPro-Motion-Sampler)
- Hard limitation (stated by both AirCursor and Hackaday coverage): AirPods send head-tracking data ONLY to the device currently playing their audio; if the iPhone has them or the Mac output is on speakers, no motion arrives. AirCursor auto-switches audio output to the AirPods to work around this — [AirCursor README](https://raw.githubusercontent.com/m-afham/AirCursor/main/README.md); [Hackaday](https://hackaday.com/?p=1398217)
- Older cross-platform samples exist: anastasiadevana/HeadphoneMotion and kulich-ua/HeadphoneMotion (Unity/C# wrappers over the headphone-motion API) — [WebSearch](https://www.github.com/anastasiadevana/HeadphoneMotion)

### Inferences
- Two distinct technical approaches: (a) macOS apps use Apple's sanctioned `CMHeadphoneMotionManager` (easy, but macOS-only and subject to the audio-routing lock); (b) MousePods does true wire-level RE on Linux (hard, but platform-independent of Apple). The MousePods MTU trick is the single most load-bearing RE insight for getting motion off AirPods without Apple's stack.

### Gaps
- No byte-level description of the AirPods motion packet payload surfaced (DISCOVERIES.md would hold it).

## Hackable TWS SoC platforms: Qualcomm/CSR, Airoha/MediaTek, Bestechnic/BES, Realtek

### Takeaway
Real "custom firmware" for earbuds lives on commodity SoCs with (semi-)available vendor SDKs — most openly on Bestechnic BES2300 (PineBuds Pro open-source firmware) and via leaked/licensed Qualcomm CSR ADK; Airoha's widely-reused reference SDK was shown (via the 2025 RACE vulnerabilities) to allow unauthenticated flash/RAM read-write, i.e., de-facto firmware access on a huge swath of budget/brand earbuds.

### Cited Findings — Bestechnic / BES
- PineBuds Pro (Pine64) use the Bestechnic **BES2300-YP**, a dual-core Arm Cortex-M4F audio MCU, and are "hackable thanks to open-source firmware"; the "Little Whale" firmware source for PineBud Pro was released as a zip in the Pine64 wiki — [CNX-Software](https://www.cnx-software.com/2022/12/02/pinebuds-pro-anc-tws-bluetooth-earbuds-with-open-source-firmware/)
- Openness is limited: the released code links to many binary blobs where "the most interesting stuff" lives; excessive flashing can brick the earbuds — [CNX-Software](https://www.cnx-software.com/2022/12/02/pinebuds-pro-anc-tws-bluetooth-earbuds-with-open-source-firmware/)
- `Ralim/bestool` (Rust) can load code into the BES2300 over UART; built by capturing traffic from the Windows programming tool. It's a loader/programmer, not confirmed as a flash read-back/dumper — [github.com/Ralim/bestool](https://github.com/Ralim/bestool)
- Successor BES2700-YP (Cortex-M55) announced mid-2025 for headphones/earbuds/speakers — [CNX-Software](https://www.cnx-software.com/2025/06/02/bestechnic-bes2700yp-arm-cortex-m55-bluetooth-audio-soc-targets-headphones-earbuds-portable-speakers/)

### Cited Findings — Qualcomm / CSR (CSR8675 + ADK)
- CSR8675 is marked "Not Recommended For New Designs" on Qualcomm's product page; it requires ADK software + separate licenses, and an MFi license for some uses — [Qualcomm CSR8675](https://www.qualcomm.com/products/internet-of-things/consumer/audio/csr8675)
- ADK + PS Tool + source + docs are proprietary; a DIYAudio community guide documents building custom TWS firmware from scratch with ADK 4.1.3.5 — i.e., hobbyists DO flash custom CSR firmware using (leaked/obtained) ADK toolchains — [DIYAudio CSR8675 guide](https://www.diyaudio.com/community/threads/csr8675-programming-guide-w-software-and-tons-of-csr-info.349336/)
- Practical constraints: PS Tool config tool only reads firmware built with the same ADK version; enabling AAC/MP3 in config without compiling the decoders in crashes playback; for newer QCC512x the firmware sources were split out of the ADK — [DIYAudio thread](https://www.diyaudio.com/community/threads/csr8675-programming-guide-w-software-and-tons-of-csr-info.349336/)

### Cited Findings — Airoha / MediaTek (AB156x etc.)
- 2025 ERNW research (Troopers 2025 + 39C3 "Bluetooth Headphone Jacking") found Airoha's reference-SDK factory protocol **RACE** ("Realtek/Airoha Command Extensions") exposed with NO authentication over three channels: USB HID, Bluetooth Classic RFCOMM (channel 21), and BLE GATT services — gives read/write access to RAM and flash → firmware tampering, data exfiltration, code execution — [CyberInsider](https://cyberinsider.com/exploit-tool-for-bluetooth-flaws-impacting-millions-of-headphones-now-available/); [Insinuator/ERNW advisory](https://insinuator.net/2025/06/security-advisory-airoha-based-bluetooth-headphones-and-earbuds/)
- CVEs: CVE-2025-20700 (missing auth in BLE GATT services), CVE-2025-20701 (unauthenticated Bluetooth Classic access), CVE-2025-20702 (protocol features allowing arbitrary memory read/write) — [CyberInsider](https://cyberinsider.com/?p=262543)
- Affected chipsets (ERNW advisory PDF): AB156x, AB157x, AB158x, AB159x series, and AB1627; affected brands include Sony, Marshall, JBL, Jabra, Bose, Beyerdynamic, JLab, Teufel, Xiaomi, earisMax — list is explicitly partial — [ADGM advisory PDF](https://assets.adgm.com/download/assets/432318193+-+Critical+Bluetooth+Headphone+Vulnerabilities+in+Airoha-Based+Devices.pdf/4e2998fee60411f0a3418a39d5d9b8b5); [SecurityWeek](https://www.securityweek.com/airoha-chip-vulnerabilities-expose-headphones-to-takeover/)
- Manufacturers widely reuse Airoha's default config (including the insecure RACE exposure); Airoha shipped fixed SDKs to partners on 2025-06-04 but most makers had not shipped firmware updates months later — [CyberInsider](https://cyberinsider.com/exploit-tool-for-bluetooth-flaws-impacting-millions-of-headphones-now-available/)
- ERNW slide deck notes an active community around Airoha-based **AirPods replica/clone** earbuds (single mention — see rumored note) — [Troopers25 slides](https://troopers.de/downloads/troopers25/TR25_Headphone_Jacking_FBNB8Y.pdf)

### Inferences
- The RACE name expansion ("Realtek/Airoha Command Extensions") plus CVE-2025-20702's arbitrary flash write means a huge class of budget/brand Airoha earbuds effectively has an open, unauthenticated firmware read/write channel in the field — the broadest practical "firmware access" surface among current TWS chips, albeit via a security flaw rather than a sanctioned SDK.
- Of the four platforms, Bestechnic (PineBuds open source) + Qualcomm CSR (community ADK builds) are where *intentional* custom firmware exists; Airoha is where *unintended* firmware access exists; Realtek appears only inside the RACE acronym with no distinct community firmware project found.

### Gaps
- No distinct Realtek-specific custom-firmware community or SDK leak surfaced (Realtek appears only via the "RACE" acronym). Unconfirmed whether Realtek audio SoCs have their own hacking scene.
- The AirPods-clone-on-Airoha claim is a single ERNW slide line; specific clone models (e.g., an "AB1563E" AirPods Pro 2 clone appeared only in a non-authoritative prompt) are rumored, not verified.
- No confirmed BES2300/CSR secure-boot or readout-protection status found; whether these chips cryptographically sign firmware is unestablished in sources.

## JTAG / SWD / UART hardware debug and firmware dumping on earbuds

### Takeaway
Hardware debug on earbuds is occasionally reachable (UART loaders exist for BES2300; SWD is the standard 2-pin port on these small Cortex-M MCUs), but earbud-specific pinouts, exposed test pads, and readout-protection status are poorly documented publicly; most practical firmware access today is via software channels (Airoha RACE, UART programmers) rather than classic JTAG dumping.

### Cited Findings
- `Ralim/bestool` loads code into BES2300 over UART, reconstructed from the Windows programming tool's traffic — a working wired entry point on at least one earbud SoC — [github.com/Ralim/bestool](https://github.com/Ralim/bestool)
- SWD is described as "a common two-pin JTAG debug interface most often found on small form-factor MCUs" and OpenOCD can dump firmware via JTAG — generic methods applicable to the Cortex-M MCUs in earbuds, not earbud-specific guides — [Rapid7 firmware-extraction series](https://www.rapid7.com/blog/post/2019/04/23/extracting-firmware-from-microcontrollers-onboard-flash-memory-part-2-nordic-rf-microcontrollers/); [SRLabs JTAG talk](https://hitb24.srlabs.de/jtag/Hacking_IOT_devices_using_JTAG.pdf)
- Airoha RACE protocol itself provides a USB HID channel for memory/flash read-write — effectively a wired firmware-dump path on Airoha earbuds even without soldering to debug pads — [Insinuator/ERNW advisory](https://insinuator.net/2025/06/security-advisory-airoha-based-bluetooth-headphones-and-earbuds/)

### Inferences
- Because TWS SoCs are Cortex-M-class, SWD/UART are the realistic hardware vectors (full JTAG is less common on this form factor). The RE community leans on vendor UART programming protocols (bestool) and exposed factory protocols (RACE) rather than reball/chip-off, because earbud PCBs are tiny and debug pads are rarely broken out/labeled.

### Gaps
- No public BES2300/CSR8675 earbud pinout, test-pad map, or confirmation of whether debug ports ship enabled or fused-off. Firmware-dumping-via-SWD for a specific earbud model was not documented in sources.

## Broad lesson: proprietary signed RTOS firmware vs. open chip SDKs

### Takeaway
A clean dividing line: premium first-party earbuds (Apple AirPods, and by architecture Samsung/Sony/Bose) run proprietary, device-locked firmware on custom silicon where NO custom firmware exists and all RE targets the host-side control protocol; commodity SoC earbuds (Bestechnic, Qualcomm CSR, Airoha) are where genuine custom/modified firmware lives — via open source (PineBuds), licensed/leaked SDKs (CSR ADK), or exposed factory protocols (Airoha RACE).

### Cited Findings
- AirPods run a "different Bluetooth architecture" (Apple proprietary audio silicon, H-series) and were unaffected by the Airoha flaws — the canonical closed/signed example; all AirPods community control (LibrePods/MagicPods/AirCursor) operates host-side over AAP, never on the firmware — [CyberInsider](https://cyberinsider.com/exploit-tool-for-bluetooth-flaws-impacting-millions-of-headphones-now-available/); [LibrePods README](https://cdn.jsdelivr.net/gh/kavishdevar/librepods@main/README.md)
- PineBuds Pro is the clearest "open firmware" earbud (BES2300, source released), but even it links to binary blobs — partial openness is the norm even in the most open case — [CNX-Software](https://www.cnx-software.com/2022/12/02/pinebuds-pro-anc-tws-bluetooth-earbuds-with-open-source-firmware/)
- CSR8675 custom firmware exists only through proprietary ADK toolchains obtained by the community; Airoha custom firmware access exists because reference-SDK factory protocols were left unauthenticated across many vendors — [DIYAudio](https://www.diyaudio.com/community/threads/csr8675-programming-guide-w-software-and-tons-of-csr-info.349336/); [Insinuator/ERNW](https://insinuator.net/2025/06/security-advisory-airoha-based-bluetooth-headphones-and-earbuds/)

### Inferences
- Mapping to Galaxy Buds: Samsung Buds sit on the "closed/signed first-party" side alongside AirPods (proprietary firmware; RE realistically targets the Galaxy Wearable/app protocol and BLE control, not reflashing signed firmware). The AirPods precedent strongly suggests Galaxy Buds feature-unlock/control work is feasible host-side, while true custom firmware is not — matching what the Airoha/BES open-SoC examples show is only possible when the silicon vendor's SDK or factory protocol is reachable. (This is cross-domain inference for the report writer, not a sourced claim about Galaxy Buds specifically.)
- Where real custom earbud firmware exists is a function of SoC openness, not brand: commodity chips (BES/CSR/Airoha) yes; vertically-integrated first-party silicon (Apple, and by architecture Samsung/Sony/Bose) effectively no.

### Gaps
- No source directly compares Samsung/Sony/Bose firmware signing to Apple's in the fetched material; the "signed RTOS" characterization of those three is architectural inference, not a cited confirmation for each brand.
