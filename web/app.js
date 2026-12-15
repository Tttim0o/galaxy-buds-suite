import { UUID, MODELS, MsgId, MsgName, Decoder, encode, parseStatus, Cmd, NOISE_MODE, EQ_PRESETS, hex } from './protocol.js';

const $ = (id) => document.getElementById(id);
// Shared with mouse.js
export const bus = new EventTarget();
export const state = { get model() { return model; }, get connected() { return !!writer; } };
let port = null, writer = null, reader = null, decoder = null;
let model = localStorage.getItem('budsModel') || 'Buds2Pro';

// ---------- UI setup ----------
for (const [k, m] of Object.entries(MODELS)) $('model').add(new Option(m.name, k, false, k === model));
$('model').onchange = () => { model = $('model').value; localStorage.setItem('budsModel', model); buildModelUi(); setConnected(false); };

if (!('serial' in navigator)) $('unsupported').classList.remove('hidden');

export function log(msg) {
  const el = $('log');
  el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

function segButtons(container, items, onPick) {
  container.innerHTML = '';
  for (const [value, label] of items) {
    const b = document.createElement('button');
    b.textContent = label; b.dataset.value = value;
    b.onclick = () => { onPick(Number(value)); markSel(container, value); };
    container.append(b);
  }
}
const markSel = (container, value) =>
  container.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.value == value));

function buildModelUi() {
  const m = MODELS[model];
  let modes;
  if (m.noise === 'modes') modes = [[0, 'Off'], [1, 'ANC'], [2, 'Ambient'], ...(m.adaptive ? [[3, 'Adaptive']] : [])];
  else if (m.noise === 'ambient') modes = [[0, 'Off'], [2, 'Ambient']];
  else modes = [[0, 'Off'], [1, 'ANC']];
  segButtons($('noise'), modes, (v) => send(Cmd.noiseMode(model, v)));
  segButtons($('eq'), EQ_PRESETS.map((n, i) => [i, n]), (v) => send(Cmd.equalizer(model, v)));

  $('ambientBox').classList.toggle('hidden', !m.ambientMax);
  $('ambient').max = m.ambientMax;
  $('ancLevelRow').classList.toggle('hidden', !m.ancLevel);
  $('lockRow').classList.toggle('hidden', !m.lock);
  for (const id of ['holdL', 'holdR']) {
    const s = $(id); s.innerHTML = '';
    s.add(new Option('— unchanged —', ''));
    for (const [name, byte] of Object.entries(m.touch)) s.add(new Option(name, byte));
  }
}
buildModelUi();

// ---------- control wiring ----------
$('ambient').oninput = () => ($('ambVal').textContent = $('ambient').value);
$('ambient').onchange = () => send(Cmd.ambientVolume(Number($('ambient').value)));
$('ancHigh').onchange = () => send(Cmd.ancLevelHigh($('ancHigh').checked));
$('lock').onchange = () => send(Cmd.touchLock(model, $('lock').checked));
const sendHold = () => {
  const l = $('holdL').value, r = $('holdR').value;
  if (l === '' || r === '') return log('Pick both left and right touch & hold actions to apply.');
  send(Cmd.touchHold(Number(l), Number(r)));
};
$('holdL').onchange = sendHold; $('holdR').onchange = sendHold;
$('findStart').onclick = () => send(Cmd.findStart());
$('findStop').onclick = () => send(Cmd.findStop());
$('muteL').onchange = $('muteR').onchange = () => send(Cmd.mute($('muteL').checked, $('muteR').checked));
$('autoPause').onchange = () => send(Cmd.autoPause($('autoPause').checked));
$('detectConv').onchange = () => send(Cmd.detectConversations($('detectConv').checked));
$('seamless').onchange = () => send(Cmd.seamless($('seamless').checked));
$('refresh').onclick = () => send(Cmd.requestAll());
$('rawSend').onclick = () => {
  const id = Number($('rawId').value.trim());
  const payload = $('rawPayload').value.trim().split(/[\s,]+/).filter(Boolean).map((h) => parseInt(h, 16));
  if (!Number.isInteger(id) || id < 0 || id > 255 || payload.some((b) => !(b >= 0 && b <= 255)))
    return log('Raw: invalid id or payload');
  send([id, payload]);
};

function setConnected(on) {
  $('dot').classList.toggle('on', on);
  $('connect').disabled = on; $('model').disabled = on;
  $('disconnect').disabled = !on; $('refresh').disabled = !on;
  $('connText').textContent = on ? 'Connected' : 'Not connected';
  document.querySelectorAll('.needs-conn button, .needs-conn input, .needs-conn select, #rawSend').forEach((e) => (e.disabled = !on));
  bus.dispatchEvent(new CustomEvent('conn', { detail: on }));
}
setConnected(false);

// ---------- transport ----------
export async function send([id, payload], quiet = false) {
  if (!writer) return log('Not connected');
  const frame = encode(model, id, payload);
  if (!quiet) log(`→ ${MsgName[id] ?? id} [${hex(payload)}]`);
  await writer.write(frame);
}

$('connect').onclick = async () => {
  try {
    port = await navigator.serial.requestPort({
      allowedBluetoothServiceClassIds: [UUID.SppNew, UUID.SppStandard, UUID.SppLegacy],
      filters: [{ bluetoothServiceClassId: MODELS[model].uuid }],
    });
    await port.open({ baudRate: 115200 });
  } catch (e) {
    return log(`Connect failed: ${e.message}`);
  }
  decoder = new Decoder(model);
  writer = port.writable.getWriter();
  setConnected(true);
  log(`Connected (${MODELS[model].name})`);
  readLoop();
  await send(Cmd.managerInfo());
  await send(Cmd.requestAll());
};

$('disconnect').onclick = disconnect;
async function disconnect() {
  try { await reader?.cancel(); } catch {}
  try { writer?.releaseLock(); } catch {}
  try { await port?.close(); } catch {}
  port = writer = reader = null;
  setConnected(false);
  log('Disconnected');
}

async function readLoop() {
  try {
    while (port?.readable) {
      reader = port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const msg of decoder.feed(value)) handle(msg);
        }
      } finally { reader.releaseLock(); }
    }
  } catch (e) {
    log(`Read error: ${e.message}`);
  }
  if (port) disconnect();
}

// ---------- incoming ----------
const pct = (v) => (v == null || v === 0 ? '–' : `${v}%`);
function handle(msg) {
  const { id, payload } = msg;
  bus.dispatchEvent(new CustomEvent('msg', { detail: msg }));
  if (id === MsgId.SPATIAL_AUDIO_DATA && payload[0] === 32) return; // head-tracking samples: too frequent to log
  const quiet = id === MsgId.UNIVERSAL_MSG_ID_ACKNOWLEDGEMENT;
  log(`← ${MsgName[id] ?? id} [${hex(payload.slice(0, 32))}${payload.length > 32 ? ' …' : ''}]${quiet ? ` (ack for ${MsgName[payload[0]] ?? payload[0]})` : ''}`);
  let s;
  try { s = parseStatus(model, id, payload); } catch { return; }
  if ('batteryL' in s) { $('batL').textContent = pct(s.batteryL); $('batR').textContent = pct(s.batteryR); }
  if ('batteryCase' in s) $('batC').textContent = pct(s.batteryCase);
  if ('placementL' in s) {
    $('plL').textContent = s.chargingL ? 'Charging' : s.placementL ?? '';
    $('plR').textContent = s.chargingR ? 'Charging' : s.placementR ?? '';
    $('plC').textContent = s.chargingCase ? 'Charging' : '';
  }
  if ('noiseMode' in s) markSel($('noise'), s.noiseMode);
  if ('ambient' in s) markSel($('noise'), s.ambient ? 2 : 0);
  if ('ambientVolume' in s) { $('ambient').value = s.ambientVolume; $('ambVal').textContent = s.ambientVolume; }
  if ('eq' in s && s.eq <= 5) markSel($('eq'), s.eq);
  if ('touchLock' in s) $('lock').checked = s.touchLock;
  if ('deviceColor' in s) document.dispatchEvent(new CustomEvent('budscolor', { detail: s.deviceColor })); // index.html swaps the images
  if (id === MsgId.EXTENDED_STATUS_UPDATED) log(`Status: rev ${s.revision}, mode ${NOISE_MODE[s.noiseMode] ?? '-'}, EQ ${EQ_PRESETS[s.eq] ?? s.eq}`);
}

navigator.serial?.addEventListener('disconnect', (e) => { if (e.target === port) disconnect(); });
