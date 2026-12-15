# Galaxy Buds Web Control

A static web page that controls Samsung Galaxy Buds from the browser. It uses the RFCOMM protocol
from [GalaxyBudsClient](https://github.com/timschneeb/GalaxyBudsClient) (GPL-3.0; this port follows that license).

## How it works
Galaxy Buds use Bluetooth Classic SPP/RFCOMM, not BLE, so Web Bluetooth can't reach them.
Chrome/Edge 117+ on desktop can open Bluetooth RFCOMM services through the **Web Serial API**
(`allowedBluetoothServiceClassIds`). The page opens the buds' SPP service, then sends and receives
framed messages: `SOM | header | id | payload | CRC16-CCITT | EOM`.

## Run
1. Pair the buds with your computer in the OS Bluetooth settings.
2. Serve this folder over localhost (Web Serial needs a secure context):
   `python3 -m http.server 8765`, then open http://localhost:8765 in Chrome or Edge.
3. Choose your model, click **Connect**, and pick the buds in the port chooser.

## Features
Battery and wear status, noise control (Off/ANC/Ambient/Adaptive), ambient volume, EQ presets,
touchpad lock, touch-and-hold actions, Find My Earbuds with per-side mute, auto-pause,
detect conversations, seamless connection, and a raw message console.

## Layout
A device panel on the left (earbuds, battery, noise controls, Find my earbuds, connect) and tabbed settings on
the right: **Sound**, **Earbud controls**, **Labs** (air mouse), **About** (firmware, hardware revision, touch firmware,
protocol revision and serial numbers, plus battery alert settings) and **Developer** (raw messages and log).
**Appearance** at the bottom of the device panel switches between System, Light and Dark; the choice is
saved in the browser.

Earbud images are the realistic renders shipped with
[GalaxyBudsClient](https://github.com/timschneeb/GalaxyBudsClient) (`Resources/Device/Realistic`, GPL-3.0), in `img/buds/`
as `<Model><Color>-0.png` (left) and `-1.png` (right). The color is read from the buds' extended status once connected
(the same field GalaxyBudsClient uses); before that, or to override it, pick it under the images. It is remembered per model.

## Battery
Each earbud and the case shows its level. A green bolt and "Charging" appear while charging; the earbuds only report this
from the Buds2 onward, so older models show placement instead. At or below the warning level (Off, 10–30%, default 15%,
set under About) a level that is not charging turns red and a line under the images names it. The optional desktop
notification fires once per drop below the level and re-arms when the level rises above it again.

## Settings per model
Which options appear depends on the model picked, following GalaxyBudsClient's device specifications:

| Option | Message | Models |
|---|---|---|
| Custom equalizer (9 bands, -10 to +10 dB) | `CUSTOM_EQUALIZE_SEND` + `EQUALIZER` 7 | Buds3, Buds3 Pro, Buds3 FE, Buds4, Buds4 Pro |
| Noise cancelling level: high | `NOISE_REDUCTION_LEVEL` | Buds Pro, Buds FE, Buds Core, Buds3 FE |
| Noise controls with one earbud | `SET_ANC_WITH_ONE_EARBUD` | Buds Pro and Buds2 onward |
| Customize ambient sound (left, right, tone) | `CUSTOMIZE_AMBIENT_SOUND` | Buds Pro and Buds2 onward |
| Game mode | `ADJUST_SOUND_SYNC` | Buds+, Buds Live, Buds2, Buds2 Pro, Buds3 series, Buds4 series |
| Double-tap earbud edge (volume) | `OUTSIDE_DOUBLE_TAP` | Buds+, Buds Pro, Buds2 to Buds3 FE, Buds4 |
| Per-gesture touch lock | `LOCK_TOUCHPAD` | Buds2 to Buds3 FE |
| Earbud fit test | `CHECK_THE_FIT_OF_EARBUDS` | Buds2 onward |
| Left/right balance | `SET_HEARING_ENHANCEMENTS` (0–32, 16 = centre) | Buds Live, Buds Pro, Buds2 onward |
| Extra loud ambient sound | `EXTRA_HIGH_AMBIENT` | Buds+, Buds2 Pro, Buds3 Pro |
| Use ambient sound during calls | `SET_SIDETONE` | Buds+, Buds Pro, Buds2 onward |
| Detect conversations, and how long until the previous mode returns | `SET_DETECT_CONVERSATIONS`, `SET_DETECT_CONVERSATIONS_DURATION` | Buds Pro, Buds2 Pro, Buds3 Pro, Buds4 Pro |
| Noise controls on touch and hold | `SET_TOUCH_AND_HOLD_NOISE_CONTROLS` | Buds Pro, Buds2 onward |
| Adaptive EQ, adaptive volume, siren detection | `ADAPTIVE_EQ_CONTROL`, `ADAPTIVE_EQ_VOLUME_CONTROL`, `UASC_SIREN_DETECT` | Buds4, Buds4 Pro |
| Device name | `WRITE_PROPERTY` on the alternative (SMEP) channel | Buds2 onward |

The custom equalizer curve is saved in the browser per model and sent again after reconnecting, because the
earbuds forget it when powered off. Game mode only has an effect with Samsung's Seamless codec, so on a Samsung
phone rather than a PC. Some older firmware revisions do not report these settings; the controls still send them.

**Profiles** (Sound tab) save the noise control mode, equalizer (custom curve included), ambient settings,
balance and the on/off options under a name, per model, in this browser. Apply sends them all to the earbuds.

**Battery health** (About tab) shows temperature for each earbud, plus voltage on the Buds, Buds+, Buds Live and
Buds Pro and current on the Buds, read from `DEBUG_GET_ALL_DATA`. Charge cycles come from `SOC_BATTERY_CYCLE`, which
GalaxyBudsClient can decode but never requests, so they appear only if the earbuds answer. **Self test** runs the
earbuds' own check of sensors, battery gauges and identifiers and lists what failed.

**Device name** opens the alternative channel (service `f8620674-…`, frames `0xFC … 0xCC`) the way GalaxyBudsClient
does: the main connection is closed first and the browser asks to pick the earbuds again.

**Multipoint** (About tab, Buds2 onward) keeps a second device connected, for example your phone and this computer.
The firmware drops a second audio host unless its `asVer` marker is 2 or 3, and only a Samsung phone with the Galaxy
Wearable app writes it. The page writes it the way GalaxyBudsClient's `MultipointPatcher` does: close the regular
session, open the SMEP channel (up to four attempts), send `MDE_VERSION` with `asVer = 2`
(`FC 0B 00 01 43 04 03 04 00 00 0B 02 1E AF CC`), read the value back from the state frames the earbuds return, then
reconnect. The marker lives in the earbuds' RAM, so it survives a disconnect but not a trip to the case; turn on
**Unlock on every connection** to apply it each time this page connects. `MULTIPOINT_INFO`, when the earbuds send it,
shows whether one or two devices are connected.

**SmartThings Find** (About tab, Buds+ and later except the 2019 Buds) shows per earbud whether it is linked to a
Samsung account, read with `GET_FMM_CONFIG` (173). The keys and token are never shown on the page.
- **Delete SmartThings Find data** writes `SET_FMM_CONFIG` (172) with every field blank (`0xFF`) for both earbuds, as
  GalaxyBudsClient does. The earbuds can no longer be located until a Samsung phone links them again.
- **Back up to a file** saves the raw configuration as JSON. It contains the secret key, token and IV, so anyone with
  the file can locate the earbuds: keep it private.
- **Restore from a file** writes a backup back, only to the same earbuds: the model and both serial numbers must match
  what the earbuds report, otherwise the page refuses.
- **Moving to another account** cannot be done from here, because the keys are created by Samsung's servers when a
  phone signed in to the account registers the earbuds. Delete the data here, remove the earbuds at
  smartthingsfind.samsung.com under the old account, then set them up on a Samsung phone signed in to the new account
  and turn on SmartThings Find in Galaxy Wearable.

**Notify about earbud placement** (About tab) sends a desktop notification when an earbud is taken out of your ear or
put in the case. **Keyboard shortcuts** work while the page is focused and no field has focus: `1`–`4` noise mode,
`N` next noise mode, `E` next equalizer preset, `F` find my earbuds, `L` touch lock, `R` refresh.

**Battery history** (About tab) records the levels while the page is connected, in this browser only, for up to
7 days per model: a sample when a level changes and at least every 10 minutes. Hover the chart for values or open
the table view.

**Reconnect automatically** (About tab) uses the earbuds you already allowed in the browser's port picker:
when the page opens, or when they come back in range, it connects without asking again. Disconnect stops it
until you connect manually.

## Air mouse
Turns an earbud into a pointer using its head-tracking stream (an orientation quaternion; the page shows the measured rate;
supported on Buds Pro, Buds2 Pro, Buds3, Buds3 Pro, Buds4/4 Pro, and on Buds2/Live with newer firmware).
Rotation moves the cursor: turning moves it sideways, tilting moves it up and down. Sliding the bud in a straight line can't be sensed.

1. Connect, then click **Start head tracking**. If the bud is out of your ear, cover the proximity
   sensor on its inner side so it thinks it is worn.
2. Click **Detect axes** and follow the prompts, then tune sensitivity, acceleration, dead zone and smoothing.
3. Test on the pad. To click with the bud, tick **Tap bud to click** (needs the buds' audio connected to this PC):
   tap = left click, double tap = right click, triple tap = pause/resume. Setting touch & hold to
   "Custom" also toggles pause. On the page, hold Space to pause and press Enter to click.

**Moving the real cursor (Linux):** run the helper, then tick **Move system cursor**.

    sudo setfacl -m u:$USER:rw /dev/uinput   # once per boot, if needed
    python3 budsmouse.py                     # --dry-run prints instead of moving

The helper listens only on 127.0.0.1 and accepts only this page's origin, so other websites can't drive your mouse.

## Files
- `protocol.js`: framing, CRC, status decoding, command builders (no DOM, so you can reuse it)
- `app.js`: Web Serial transport and UI
- `mouse.js`: air mouse (quaternion math, cursor mapping, clicks)
- `budsmouse.py`: Linux helper; virtual mouse via uinput, local WebSocket, standard library only
- `index.html`: the page
