# Galaxy Buds SPP command reference

Message IDs (the byte after the header) and what they do, from GalaxyBudsClient's
`SppMessageEnums.cs`, encoders and decoders. IDs are shown in decimal (hex).
Direction: **→** app sends to buds, **←** buds send to app, **↔** both.
Availability varies by model; names prefixed `UNK_` are community-guessed.

## Status & identity
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 96 (0x60) | STATUS_UPDATED | ← | Short status: battery L/R, wearing/placement, coupling, charging |
| 97 (0x61) | EXTENDED_STATUS_UPDATED | ← | Full state dump: battery, EQ, ANC/ambient, touch options, colors, every toggle |
| 98 (0x62) | CONNECTION_UPDATED | ← | Connection/role changed |
| 99 (0x63) | VERSION_INFO | ↔ | Firmware/build version |
| 104 (0x68)| VERSION_INFO_LONG | ← | Extended version string |
| 136 (0x88)| MANAGER_INFO | → | Client announces itself (device type, Android SDK). Sent on connect |
| 118 (0x76)| MULTIPOINT_INFO | ← | Multipoint state: which devices connected, who holds the audio, call vs music |
| 148 (0x94)| BATTERY_TYPE | ← | Battery chemistry/type |
| 205 (0xCD)| CRADLE_SERIAL_NUMBER | ← | Case serial number |
| 206 (0xCE)| SOC_BATTERY_CYCLE | ← | Battery charge-cycle count + "battery bad" flag per side |

## Noise control & ambient
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 120 (0x78)| NOISE_CONTROLS | → | Set mode: 0 Off, 1 ANC, 2 Ambient, 3 Adaptive (Buds Pro / Buds2 and newer) |
| 119 (0x77)| NOISE_CONTROLS_UPDATE | ← | Buds report mode changed |
| 128 (0x80)| SET_AMBIENT_MODE | → | Ambient on/off (older models: Buds / Buds+) |
| 129 (0x81)| AMBIENT_MODE_UPDATED | ← | Ambient state changed |
| 132 (0x84)| AMBIENT_VOLUME | → | Ambient sound volume |
| 130 (0x82)| CUSTOMIZE_AMBIENT_SOUND | → | Per-side ambient volume + tone |
| 131 (0x83)| NOISE_REDUCTION_LEVEL | → | ANC level high/low |
| 152 (0x98)| SET_NOISE_REDUCTION | → | ANC on/off (Buds Live) |
| 155 (0x9B)| NOISE_REDUCTION_MODE_UPDATE | ← | ANC state changed |
| 150 (0x96)| EXTRA_HIGH_AMBIENT | → | Extra-loud ambient |
| 121 (0x79)| SET_TOUCH_AND_HOLD_NOISE_CONTROLS | → | Which modes the touch-and-hold gesture cycles |
| 111 (0x6F)| SET_ANC_WITH_ONE_EARBUD | → | Allow ANC with a single bud |

## Sound
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 134 (0x86)| EQUALIZER | → | EQ preset (0 Normal, 1–5 Bass/Soft/Dynamic/Clear/Treble) |
| 105 (0x69)| CUSTOM_EQUALIZE_RECV | ← | Custom EQ band data from buds |
| 137 (0x89)| CUSTOM_EQUALIZE_SEND | → | Send custom EQ bands |
| 143 (0x8F)| SET_HEARING_ENHANCEMENTS | → | Hearing/sound personalization |
| 138 (0x8A)| SET_IN_BAND_RINGTONE | → | In-band ringtone |
| 139 (0x8B)| SET_SIDETONE | → | Sidetone (hear your own voice on calls) |
| 133 (0x85)| ADJUST_SOUND_SYNC | → | Adjust-sound-sync toggle |

## Touchpad & gestures
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 144 (0x90)| LOCK_TOUCHPAD | → | Lock the touchpad / enable per gesture |
| 145 (0x91)| TOUCH_UPDATED | ← | Touch-lock state changed |
| 146 (0x92)| SET_TOUCHPAD_OPTION | → | Assign touch-and-hold action (L/R) |
| 147 (0x93)| SET_TOUCHPAD_OTHER_OPTION | ↔ | "Custom" action fired / set — the hook third-party apps use |
| 149 (0x95)| OUTSIDE_DOUBLE_TAP | → | Double-tap earbud edge for volume |
| 255 (0xFF)| SET_TOUCH_TYPE | → | Touch sensitivity type |

## Find / locate
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 160 (0xA0)| FIND_MY_EARBUDS_START | → | Make the buds beep |
| 161 (0xA1)| FIND_MY_EARBUDS_STOP | → | Stop beeping |
| 166 (0xA6)| FIND_MY_EARBUDS_ON_WEARING_START | → | Ring even while worn |
| 162 (0xA2)| MUTE_EARBUD | → | Mute one bud's beep (L/R) |
| 163 (0xA3)| MUTE_EARBUD_STATUS_UPDATED | ← | Mute state changed |
| 172 (0xAC)| SET_FMM_CONFIG | → | SmartThings Find config |
| 173 (0xAD)| GET_FMM_CONFIG | ↔ | Read SmartThings Find config |

## Spatial audio / head tracking
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 124 (0x7C)| SET_SPATIAL_AUDIO | → | Enable spatial audio / head tracking |
| 195 (0xC3)| SPATIAL_AUDIO_CONTROL | → | Attach/detach/keep-alive the sensor stream |
| 194 (0xC2)| SPATIAL_AUDIO_DATA | ← | Live orientation quaternion, gyro cal, wear events |
| 198–201   | NECK_POSTURE_* | ↔ | Neck-posture calibration/control (newer models) |

## Behavior options
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 108 (0x6C)| PAUSE_MEDIA_WHEN_ONE_BUD_REMOVED | → | Auto-pause on removal |
| 122 (0x7A)| SET_DETECT_CONVERSATIONS | → | Detect-conversations mode |
| 123 (0x7B)| SET_DETECT_CONVERSATIONS_DURATION | → | Its timeout |
| 109 (0x6D)| AMBIENT_DURING_CALL_NOTI | ↔ | Ambient during calls |
| 110 (0x6E)| SET_CALL_PATH_CONTROL | → | Call audio path |
| 175 (0xAF)| SET_SEAMLESS_CONNECTION | → | Seamless (auto) device switching on/off |
| 115 (0x73)| AUTO_SWITCH_AUDIO_OUTPUT | → | Auto audio switching |
| 114 (0x72)| PAIRING_MODE | → | Put buds into pairing mode |
| 112 (0x70)| MAIN_CHANGE | ↔ | Change which bud is primary |
| 113 (0x71)| PROFILE_CONTROL | → | Connection profile control (undocumented payload) |
| 151 (0x97)| SET_VOICE_WAKE_UP | → | Bixby wake-up |
| 153/154   | VOICE_WAKE_UP_LANGUAGE / _EVENT | ↔ | Wake-up language / event |
| 167 (0xA7)| UPDATE_TIME | → | Push current time to buds |
| 135 (0x87)| GAME_MODE | → | Low-latency game mode |

## Fit, test & health
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 157/158   | CHECK_THE_FIT_OF_EARBUDS(_RESULT) | ↔ | Ear-tip fit test + result |
| 171 (0xAB)| SELF_TEST | ↔ | Run full sensor self-test |
| 202 (0xCA)| OVERHEAT | ← | Overheat alert |
| 87 (0x57) | STATUS_ALERT | ← | Water detected / charging stopped |

## Firmware update (FOTA)
| ID | Name | Dir | What it does |
|----|------|-----|--------------|
| 187 (0xBB)| FOTA_OPEN | → | Begin firmware session |
| 188 (0xBC)| FOTA_CONTROL | ↔ | Control the transfer |
| 189 (0xBD)| FOTA_DOWNLOAD_DATA | → | Firmware data chunk |
| 190 (0xBE)| FOTA_UPDATE | ← | Progress/update |
| 185 (0xB9)| FOTA_RESULT | ← | Result code |
| 180 (0xB4)| FOTA_DEVICE_INFO_SW_VERSION | ← | Current SW version for FOTA |

---

## Hidden / debug / engineering commands
These are the "poke the firmware" commands. Reachable through GalaxyBudsClient's
developer/data-stream view. Several can freeze the buds or need a factory reset.

| ID | Name | What it does |
|----|------|--------------|
| 32 (0x20) | SET_DEBUG_MODE | Enter debug mode (unlocks the readouts below) |
| 38 (0x26) | DEBUG_GET_ALL_DATA | Dump everything: raw accelerometer per bud, proximity, **temperature**, battery voltage & current, magnet/Hall state, touch-sensor values, HW/SW/touch versions, BT addresses |
| 34 (0x22) | DEBUG_SKU | SKU code |
| 40 (0x28) | DEBUG_BUILD_INFO | Build date/time, developer name, firmware version (ASCII CSV) |
| 41 (0x29) | DEBUG_SERIAL_NUMBER | Serial number |
| 35 (0x23) | READ_WATER_DETECTION_HISTORY | 20 dated records: timestamp + water-detected flag |
| 18/19 | HIDDEN_CMD_MODE / _DATA | Gateway for the factory "AT" command table (below) |
| 21–23 | HIDDEN_FACTORYINFO_MODE1-3 | Factory info / test handler |
| 48–51, 56 | LOG_COREDUMP_* | Pull a firmware **coredump** |
| 52–57 | LOG_TRACE_* | Pull firmware **trace logs** |
| 64/71 | USAGE_REPORT / _V2 | Usage stats: time on music, calls, ANC, ambient, adaptive |
| 65 (0x41)| METERING_REPORT | Per-side usage times + battery capacity |
| 74 (0x4A)| AGING_TEST_REPORT | Factory aging-test data |
| 75 (0x4B)| ACT_TEST_CMD | Factory activation test |
| 80 (0x50)| RESET | Reset |
| 82/83 | REBOOT / POWEROFF | Reboot / power off |
| 86 (0x56)| RFTESTMODE | Enter RF test mode → renames device "Popcorn_RF_Test"; can freeze buds |
| 242 (0xF2)| DEBUG_EVENT | Timestamped firmware events |
| 241 (0xF1)| DEBUG_ERROR_CODE | Firmware error codes |
| **212 (0xD4)** | **UNK_DUMP_BONDED_DEVICES** | Trigger the bonded-list dump |
| **214 (0xD6)** | **UNK_BONDED_DEVICES** | Returns every bonded device's address **and Bluetooth link keys** as ASCII (security-sensitive) |

### Factory "AT" command table (via HIDDEN_CMD_DATA, 2-byte IDs)
Samsung's manufacturing line-test commands. Highlights:
- **Identity/programming:** SERIAL_NUMBER_SET/GET (0x0B/0x0C), SKU_CODE_SET/GET (0x7D/0x7E), DID_SET/GET (0xAD/0xAE), BT_ADDR_PEER_SET/GET (0x30/0x31), BT_ADDR_LOCAL_SET/GET (0x47/0x48), VER_HW_SET/GET, PCB_VER_GET
- **Sensors:** ACC_ON/OFF/XYZ_READ/SELFTEST, GYRO_ON/OFF/TEMP_READ/SELFTEST, PROXIMITY_1_*, HALL_IC_TEST, THERMISTOR_TEMP_GET, VPU (voice pickup) on/off/read/vibration
- **Battery:** OUT/IN_BATT_VOLTAGE_GET, BATT_CHARGING_CURRENT_GET, FUEL_GAUGE_SOC/CURRENT_GET
- **RF test:** dozens of LE/EDR per-channel TX/RX test modes (0x34–0x96, 0x97–0xAC), RF_TEST (0x56)
- **Audio:** SPKSTEST, CODECCHK, AUDIO_ANC_VOLUME_LEVEL_SET, AUDIO_CS_TEST_MODE
- **Power/lifecycle:** FACTORY_RESET (0x55), POWER_OFF (0x5B), SHIP_MODE_SET (0x5C), SLEEP_MODE_SET, BINARY_TYPE

> ⚠️ Programming commands (serial, DID, BT address, SKU) write to persistent storage.
> Wrong values can mis-identify or brick a bud. RF/factory-reset/ship-mode commands
> are destructive. Read-only reads (versions, battery, temperature, sensors) are safe.

## Alternative "SMEP" protocol (Buds3 and newer)
Newer models wrap a property system inside message `UNK_SPP_ALT` (ID 1):
- **READ_PROPERTY (68)**, **WRITE_PROPERTY (67)**, **NOTIFY_PROPERTY (69)**
- Operates on an `AltProperty` TLV map: feature flags (battery, EQ, ANC level, ambient
  level, touch lock, spatial audio, LE Audio, Auracast…) and state values (model,
  coupling, per-side battery, EQ, ANC, ambient, touch mappings, game mode…).
