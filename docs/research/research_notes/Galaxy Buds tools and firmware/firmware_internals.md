# Galaxy Buds Firmware and Hardware Internals

Scope: all generations (Buds, Buds+, Buds Live, Buds Pro, Buds2, Buds2 Pro, Buds FE, Buds3, Buds3 Pro). State as of 2026. Note on coverage: public hardware/chipset identification is good for the 2019-2021 generations but thin for Buds Live, Buds2 Pro, Buds FE, Buds3/Buds3 Pro. Firmware-format and reverse-engineering detail comes almost entirely from community work on the Buds+ (codename "Popcorn") and is assumed, but not confirmed, to generalize to later models.

## SoC / Bluetooth chipset and CPU core per generation

### Takeaway
Early models (Buds, Buds+) use Broadcom wireless-audio SoCs (BCM43014 / BCM43015-class); the mid-range Buds2 moved to a Bestechnic BES2500-family part (BES2500ZP); the Buds Pro reportedly uses a Samsung-branded custom SoC. Chipset IDs for Buds Live, Buds2 Pro, Buds FE, Buds3 and Buds3 Pro are NOT confirmed in public teardowns. All identified cores are ARM Cortex-M class with an integrated audio DSP; no part uses an application processor capable of running Linux.

### Cited Findings
- Original Galaxy Buds (SM-R170, 2019): Broadcom announced the BCM43014, a "highly integrated low-power SoC" combining Bluetooth, audio DSP and sensor-hub, built for the Galaxy Buds; it supports ~6 h BT streaming / 5 h voice and uses Broadcom "InConcert" tech for synchronized dual-earbud audio — [Broadcom press release / NikkTech coverage](https://www.nikktech.com/main/news/9799-broadcom-wireless-audio-chip-powers-samsung-galaxy-buds); [aeccafe mirror](https://aeccafe.com/nbc/articles/1/1652914/Broadcom-Wireless-Audio-Chip-Powers-Samsung-Galaxy-Buds)
- Galaxy Buds+ (SM-R175, 2020): TechInsights teardown lists two major ICs — Broadcom BCM43015 wireless-audio SoC plus a Cirrus Logic CS47L15 audio codec — [search summary of TechInsights teardown](https://techinsights.com/ko/node/31154)
- Galaxy Buds Pro (SM-R190, 2021): iFixit teardown (via Wccftech) reports a "custom Samsung SoC," described as the first custom chip iFixit had seen on a Samsung-branded wireless earbud — [Wccftech on iFixit teardown](https://wccftech.com/galaxy-buds-pro-teardown-ifixit/)
- Galaxy Buds2 (SM-R177, 2021): chipset is Bestechnic BES2500ZP ("all-in-one solution for audio processing, Bluetooth and many other features"), Bluetooth 5.2 — [iFixit Galaxy Buds2 device page](https://www.ifixit.com/Device/Samsung_Galaxy_Buds2); [community teardown](https://sites.google.com/view/elliottbradley/projects_1/teardowns/samsung-galaxy-buds2); [retailer spec listing](https://www.ict.com.mm/products/samsung-galaxy-buds-2-lavender)
- Bestechnic BES2500 series is a TWS "ultra-low-power Bluetooth audio platform" for "hybrid ANC and AI Voice"; PSA-certified variants include BES2500ZP, BES2500YP, BES2500L, BES2500B, BES2600Z, BES2600Y, BES2600H — [PSA Certified BES2500 series](https://products.psacertified.org/products/bes2500-series)
- CPU-core context for Broadcom parts: related Broadcom Bluetooth SoCs integrate ARM Cortex-M3 cores (BCM20737 "integrated ARM Cortex-M3-based microprocessor"; BCM4330 integrates Cortex-M3) — [BCM20737 datasheet](https://mouser.com/datasheet/2/100/BCM20737%20-%20Single-Chip%20Bluetooth%20Low%20Energy-Only%20S-961647.pdf)
- CPU-core context for Bestechnic parts: PineBuds Pro's BES2300YP is "dual-core ARM Cortex-M4F up to 300 MHz"; the newer BES2700YP uses an ARM Cortex-M55 — [CNX Software BES2700YP](https://www.cnx-software.com/2025/06/02/bestechnic-bes2700yp-arm-cortex-m55-bluetooth-audio-soc-targets-headphones-earbuds-portable-speakers/)

### Inferences
- The BCM43014/BCM43015 in the Buds/Buds+ almost certainly use an ARM Cortex-M-class core (Cortex-M3/M4) plus a dedicated audio DSP, by analogy with the rest of Broadcom's BCM Bluetooth-audio line; the exact core for these two part numbers was not found in public datasheets.
- The BES2500ZP (Buds2) most likely contains dual Cortex-M4F cores plus an audio DSP, consistent with the BES2300/BES2500 family; not individually confirmed.
- The Buds Pro "custom Samsung SoC" may be a Samsung-labeled rebadge of a third-party (plausibly Bestechnic) design rather than a fully in-house core; public sources do not establish its internal architecture.

### Gaps
- No confirmed chipset ID for Galaxy Buds Live (SM-R180), Buds2 Pro (SM-R510), Buds FE (SM-R400N), Buds3 (SM-R530) or Buds3 Pro (SM-R630). iFixit's Buds Live teardown stops before chip identification.
- Exact ARM core / clock for BCM43014, BCM43015 and BES2500ZP not found.

## Do Galaxy Buds run Linux? (RTOS environment)

### Takeaway
No — Galaxy Buds do not run Linux and have no shell. They run a small proprietary real-time firmware image on a Cortex-M-class microcontroller/DSP SoC. This is confirmed indirectly through the firmware's behavior (segmented ROM image, CPU assertion exceptions / coredumps, crash-and-reboot debug commands) rather than any vendor OS disclosure.

### Cited Findings
- The earbud firmware supports retrieving coredumps over the config channel; the researcher infers "the earbuds' code is large enough to need them for debugging" — [tommie.github.io pygalaxybuds](https://tommie.github.io/a/2022/02/pygalaxybuds)
- Hidden debug commands trigger low-level RTOS/MCU behavior: command 0x3D/0x52 triggers "CPU assertion exceptions" forcing a reboot; 0x53 forces a full shutdown ("possibly an unrecoverable crash"); 0xBB closes the A2DP channel while keeping the RFCOMM link alive — [GalaxyBudsPlus_HiddenDebugFeatures.md](https://github.com/timschneeb/GalaxyBudsClient/blob/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- The firmware image is a flat segmented ROM blob (magic/totalSize/segmentsCount header, then segments each with an `id`, `crc32`, `position`, `size`, a 16-byte segment header and a `romOffsetMaybe` field) — i.e. a bare-metal/RTOS image loaded to ROM/RAM offsets, not a filesystem-based OS — [imhex_firmware_pattern.hexpat](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/docs/imhex_firmware_pattern.hexpat)
- Bestechnic BES2500 (used in Buds2) is a self-contained TWS audio platform certified as a secure platform (PSA Certified), i.e. runs its own embedded firmware stack, not a general-purpose OS — [PSA Certified BES2500 series](https://products.psacertified.org/products/bes2500-series)

### Inferences
- The device runs a vendor RTOS/bare-metal stack: Broadcom's internal Bluetooth-audio firmware on the Buds/Buds+ and Bestechnic's RTOS on the BES2500-based Buds2. There is no exposed login/shell because the SoC is a Cortex-M microcontroller with a fixed ROM image, not an application-processor Linux system.
- Config, firmware update and commands all ride a single proprietary binary protocol over Bluetooth RFCOMM/SPP; there is no network/IP stack exposing a shell.

### Gaps
- Samsung/Broadcom/Bestechnic never publicly name the RTOS kernel used in any Galaxy Buds model. The "RTOS" characterization is an inference from firmware structure and debug behavior, not a disclosed OS name.

## FOTA: delivery, packaging, binary format, versioning, signing/encryption

### Takeaway
Firmware is delivered over-the-air through the Galaxy Wearable app (Android only) via a proprietary binary RFCOMM protocol. The on-device image is a simple segmented blob (`FOTA_<BUILD>.bin`) with per-segment and file-level CRC32s. The build-version string (e.g. R175XXU0ATH7) encodes model, year letter, month letter and revision. No signing or encryption fields are visible in the community-reverse-engineered format.

### Cited Findings
- Update path: Galaxy Wearable app > "Earbuds software update" > "Download and install"; cannot be done from iPhone/Mac/Windows — an Android phone with Galaxy Wearable is required — [Samsung support](https://www.samsung.com/hk_en/support/mobile-devices/update-samsung-galaxy-buds-software/); [MakeUseOf](https://www.makeuseof.com/upgrade-firmware-galaxy-buds/)
- Install mechanism: the Wearable app's accessory manager process `com.samsung.accessory.popcornmgr` runs a `CoreService` whose `startFotaInstall(path)` pushes a firmware archive to the buds; progress is logged to logcat under tag "Popcorn" (Buds+ codename) — [Frida FOTA script gist (timschneeb)](https://gist.github.com/timschneeb/fd9cfc391c07047598abe1c8c5c74b5b)
- Firmware files are named `FOTA_<BUILD>.bin` (e.g. `FOTA_R630XXU0AZG2.bin`) — [galaxy-buds-firmware-archive README](https://github.com/timschneeb/galaxy-buds-firmware-archive)
- Binary format (from the ImHex pattern): `FirmwareFile` = `magic`(u32, value unchecked) + `totalSize`(u32) + `segmentsCount`(u32); then an array of `SegmentInfo` {`id`, `crc32`, `position`, `size`}; each segment payload has three `unknownHeader` u32s + `romOffsetMaybe` (16-byte header) then raw data; a file-level `crc32` sits in the last 4 bytes. No key/IV or signature fields are present — [imhex_firmware_pattern.hexpat](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/docs/imhex_firmware_pattern.hexpat)
- Versioning scheme (R175XXU0ATH7 decoded): Model (R175 = Buds+) / Region (XX, unused for Buds) / Bootloader (U0, unused) / Reserved-"major upgrades" (A, unused) / Year letter (T=2020, U=2021, V=2022, W=2023...) / Month letter (A=Jan, B=Feb, ... H=Aug) / Revision digit. So R175XXU0ATH7 = Buds+ firmware, 7th revision, August 2020 — [galaxy-buds-firmware-archive NAMING_SCHEME.md](https://raw.githubusercontent.com/timschneeb/galaxy-buds-firmware-archive/master/NAMING_SCHEME.md)
- The firmware version string is readable on-device: debug command 0xD4 returns build date, developer name and firmware version (example `R175XXU0ATH7`); 0xA9 returns firmware version + both earbud MACs + which side is primary — [GalaxyBudsPlus_HiddenDebugFeatures.md](https://github.com/timschneeb/GalaxyBudsClient/blob/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- Protocol carrier: A2DP for audio, SPP (RFCOMM) for "transmitting binary streams," used by Samsung for "configuration, firmware updates, and commands"; the binary format is proprietary — [GalaxyBudsClient README](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/README.md)

### Inferences
- The format is a plain, unsigned/unencrypted segmented ROM image at the application level — which is why community flashing/downgrading works without key material. Any integrity protection present is CRC32 (error detection, not security).
- Because model identity is embedded and the loader writes segments to fixed ROM offsets, cross-model flashing writes incompatible code — matching the "permanent brick" warning.

### Gaps
- Whether a lower bootloader layer (not in the FOTA blob) enforces signature verification is unknown; the visible FOTA payload has no signature, but a secure boot stage could still exist in mask ROM.
- The three `unknownHeader` u32s and `romOffsetMaybe` semantics are not fully decoded.

## Firmware distribution: servers, downloadability, tools

### Takeaway
Firmware is normally pulled from Samsung's OTA servers by the Galaxy Wearable app. Community tooling can download and flash binaries directly: GalaxyBudsClient (firmware downloader/extractor + flasher) and the galaxy-buds-firmware-archive, which mirrors Samsung's OTA binaries hourly. Firmware binaries ARE downloadable in practice. Specific Samsung endpoint URLs were not found in public sources.

### Cited Findings
- galaxy-buds-firmware-archive is an "automated archive of firmware images for the Galaxy Buds family" that "scrapes the binaries from Samsung's OTA servers every hour," stored per-model (e.g. `R630/`, `R177/`) as raw GitHub downloads — [galaxy-buds-firmware-archive README](https://github.com/timschneeb/galaxy-buds-firmware-archive)
- Models covered by the archive (model → product), confirming the 2026 lineup: SM-R170 Buds, SM-R175 Buds+, SM-R180 Buds Live, SM-R190 Buds Pro, SM-R177 Buds2, SM-R510 Buds2 Pro, SM-R400N Buds FE, SM-R410 Buds Core, SM-R530 Buds3, SM-R630 Buds3 Pro, SM-R420 Buds3 FE, SM-R640 Buds4 Pro — [galaxy-buds-firmware-archive README](https://github.com/timschneeb/galaxy-buds-firmware-archive)
- GalaxyBudsClient lists "Firmware flashing, downgrading (Buds+, Buds Pro)"; the author built a dedicated "Firmware Downloader" and "Firmware Extractor" for official Buds+ binaries — [GalaxyBudsClient README](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/README.md)
- Flashing can also be driven by injecting into the official app: a Frida script calls the Wearable app's `startFotaInstall` with a local firmware path — [Frida gist](https://gist.github.com/timschneeb/fd9cfc391c07047598abe1c8c5c74b5b)
- Bricking hazard: "Do NOT mix up firmware binaries of different models... flashing Galaxy Buds 2 Pro firmware onto the Galaxy Buds Pro will permanently brick your earbuds" — [galaxy-buds-firmware-archive README](https://github.com/timschneeb/galaxy-buds-firmware-archive)
- Example recent builds (shows active FOTA in 2026): Buds3 Pro build R630XXU0AZG2 (~July 2026), distributed via Galaxy Wearable — [Notebookcheck](https://www.notebookcheck.net/Galaxy-Buds-3-Pro-get-global-firmware-update.1372737.0.html)

### Inferences
- samfirm/Bifrost are Samsung phone/tablet firmware tools and are not the mechanism for Buds firmware; the Buds-specific toolchain is GalaxyBudsClient + the firmware-archive scraper. (The task's mention of samfirm/Bifrost appears to be a crossover from phone-firmware workflows.)

### Gaps
- No public source gives the actual Samsung OTA endpoint hostnames/URL structure for Buds firmware.
- samfirm and Bifrost returned no results in the Buds context; could not confirm they handle Buds firmware at all.

## Reverse-engineering of the firmware

### Takeaway
Most public RE targets the Bluetooth config/command protocol and the Android companion app, not the raw earbud code. The deepest firmware-side work is the Buds+ "hidden debug features" catalog (coredump/trace/bonded-list dumps, crash triggers, firmware debug mode) and an ImHex pattern that decodes the FOTA image structure. No full Ghidra disassembly of extracted earbud firmware code is publicly documented.

### Cited Findings
- tommie's pygalaxybuds work reverse-engineered the config protocol: insecure RFCOMM/SPP, frames start 0xFD / end 0xDD with a length field (cap 0x400), message type, and a big-endian CRC16; `ExtendedStatusUpdated` is revision-tagged (author's buds send revision 9); the protocol supports coredump retrieval; Ghidra was used on the companion APK (Kotlin), not the firmware — [tommie.github.io pygalaxybuds](https://tommie.github.io/a/2022/02/pygalaxybuds)
- Buds+ hidden debug commands (sent via GalaxyBudsClient data-stream inspector / developer mode):
  - 0xD4 / 0xD6 — dump BR/EDR + LE bonded device lists as ASCII, including link keys and peer MACs (local + remote); 0xD6 attempts to remove a bonded entry (unreliable) — [HiddenDebugFeatures](https://github.com/timschneeb/GalaxyBudsClient/blob/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
  - 0xA9 — firmware version, both MACs, primary side, pairing state (byte-level layout documented)
  - 0x3D/0x52 — force CPU assertion/crash+reboot (increments `EAST` counter in `USAGE_REPORT`); 0x53 — forced shutdown; 0x27 — disconnect; 0xBB — close A2DP keeping RFCOMM alive
  - 0x56 — "firmware debug mode": disconnects host, enables dev mode, changes advertising name to `Popcorn_RF_Test` (Popcorn = Buds+ codename); can leave buds unpairable ("Try this at your own risk")
  - 0x72 — unused pairing mode (plays jingle, enters pairing)
  - 0xB6/0xCE/0xCF/0xD0/0xD1/0xE0-0xE5/0xF2 — various undecoded debug IDs — [HiddenDebugFeatures](https://github.com/timschneeb/GalaxyBudsClient/blob/master/GalaxyBudsPlus_HiddenDebugFeatures.md)
- ImHex patterns published for both firmware images (`imhex_firmware_pattern.hexpat`) and captured message dumps (`imhex_message_dump_pattern.hexpat`) — [GalaxyBudsClient docs](https://github.com/timschneeb/GalaxyBudsClient/tree/master/docs)
- A separate blog reversing the Buds Pro config protocol noted "Ghidra doesn't seem to handle Android apps very well" (again, app-level, not firmware) — [search summary of Buds Pro protocol blog]
- Related community client: GalaxyBudsLive-rs (Rust) — [GalaxyBudsLive-rs](https://github.com/JojiiOfficial/GalaxyBudsLive-rs)

### Inferences
- The "coredump" and crash features imply the firmware can dump RAM/register state for debugging; combined with the unsigned segmented image, extracting and disassembling the actual ROM code in Ghidra is feasible but not publicly published in full.

### Gaps
- No public, thorough Ghidra/IDA disassembly of a decoded Galaxy Buds firmware segment (actual Cortex-M code) was found — the work stops at protocol, app, and image-container level.
- A dedicated "Bluetooth key dumper" is mentioned in the README, but in the debug doc it corresponds to the 0xD4/0xD6 bonded-list/link-key dump rather than a separate tool.

## Security: secure boot, signing, vulnerabilities/CVEs

### Takeaway
There is no public evidence of application-level firmware signing/encryption (the FOTA image is CRC-protected only), though a mask-ROM secure-boot stage cannot be ruled out; the BES2500 (Buds2) carries a platform-level PSA security certification. Known CVEs mostly affect the Android companion apps, not the earbud firmware itself; a 2024/2025 CVE and a community "Sticky Door" report concern Bluetooth connection/pairing behavior.

### Cited Findings
- No signing/encryption fields in the FOTA format (CRC32 only) — [imhex_firmware_pattern.hexpat](https://raw.githubusercontent.com/timschneeb/GalaxyBudsClient/master/docs/imhex_firmware_pattern.hexpat)
- Bestechnic BES2500 series (Buds2) is PSA Certified (platform secure-boot/root-of-trust assurance) — [PSA Certified BES2500 series](https://products.psacertified.org/products/bes2500-series)
- CVE-2022-39893: Galaxy Buds Pro Manager (app FmmBaseModel) sensitive-info exposure via logs; low severity (CVSS 3.3); fixed in app v4.1.22092751; published 2022-11-09 — [NVD/Tenable CVE-2022-39893](https://www.tenable.com/cve/CVE-2022-39893); [INCIBE](https://www.incibe.es/en/incibe-cert/early-warning/vulnerabilities/cve-2022-39893)
- CVE-2022-36873: Samsung "Waterplug" app GalaxyStoreBridgePageLinker leaks connected Bluetooth device MAC address; published Sept 2022 (not explicitly Buds-only) — [NVD CVE-2022-36873](https://nvd.nist.gov/vuln/detail/cve-2022-36873)
- CVE-2024-58101: Galaxy Buds and Galaxy Buds 2 are Bluetooth-pairable by default without user input and with no way to disable that mode; vendor-rated low, third-party (PT Security PT-2025-21229) scored 8.1 High; published 2025-05-14; no fix noted at disclosure — [db.gcve.eu / NVD CVE-2024-58101](https://nvd.nist.gov/vuln/detail/CVE-2024-58101); [PT Security PT-2025-21229](https://dbugs.ptsecurity.com/vulnerability/PT-2025-21229)
- Earlier PT Security advisory PT-2022-25086 against Galaxy Buds Pro — [PT Security](https://dbugs.ptsecurity.com/vulnerability/PT-2022-25086)
- Community "Sticky Door" report (unverified): Bluetooth Classic profile-arbitration flaw where a nearby unpaired device can seize active HFP/A2DP session ownership without pairing; claimed CVSS 7.4; confirmed-tested on Buds FE (fw R400NXXU0AYF1) and Buds3 Pro (fw R630XXU0AYJ1); Samsung classified it "Working as Intended," recommending disabling "Seamless Earbud Connection" — [paste.rs write-up](https://paste.rs/UkBmF.md)

### Inferences
- The combination of an unsigned CRC-only FOTA payload and working community flashing/downgrading strongly suggests Galaxy Buds do not enforce cryptographic firmware signature verification at the application/FOTA layer — a notable contrast to Samsung phones. A lower secure-boot stage, if any, does not block vendor-format FOTA images.
- Most "Galaxy Buds" CVEs are really Samsung Android app bugs (Buds Manager/Waterplug), not earbud-firmware code execution; the genuine firmware/BT-stack issues (CVE-2024-58101, "Sticky Door") are about permissive pairing/connection behavior rather than memory-corruption RCE.

### Gaps
- No confirmed presence or absence of hardware secure boot / signed images for any specific model from a primary vendor source.
- No published memory-corruption/RCE CVE against the earbud firmware itself was found; the 2022/2023 "Galaxy Buds vulnerability reports" referenced in the brief map to the companion-app CVEs above and the connection-arbitration class of issues, not a firmware exploit.
- "Sticky Door" is a single unverified community advisory; treat its CVSS and impact claims as unconfirmed.
