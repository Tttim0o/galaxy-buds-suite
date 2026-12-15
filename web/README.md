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
