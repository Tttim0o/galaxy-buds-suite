import { UUID, MODELS, MsgId, MsgName, Decoder, encode, parseStatus, Cmd, NOISE_MODE, EQ_PRESETS, hex,
  FEATURE, AMBIENT_CUSTOM_MAX, EQ_BANDS, EQ_CUSTOM, NOISE_CYCLES, Alt, AltId, AltProp, parseAltRead, parseAsVer } from './protocol.js';
import { recordBattery, setHistoryModel } from './history.js';

const $ = (id) => document.getElementById(id);
// Shared with mouse.js
export const bus = new EventTarget();
export const state = { get model() { return model; }, get connected() { return !!writer; } };
let port = null, writer = null, reader = null, decoder = null, eqResent = false;
let model = localStorage.getItem('budsModel') || 'Buds2Pro';

// ---------- UI setup ----------
for (const [k, m] of Object.entries(MODELS)) $('model').add(new Option(m.name, k, false, k === model));
$('model').onchange = () => { model = $('model').value; localStorage.setItem('budsModel', model); buildModelUi(); setConnected(false); };
const sup = (f) => FEATURE[f].has(model);
// Simple on/off settings: [checkbox id, feature, command, status field]
const TOGGLES = [
  ['extraLoud', 'extraLoud', Cmd.extraLoud, 'extraLoud'],
  ['sidetone', 'sidetone', Cmd.sidetone, 'sidetone'],
  ['adaptiveVolume', 'adaptiveVolume', Cmd.adaptiveVolume, 'adaptiveVolume'],
  ['adaptiveEq', 'adaptiveEq', Cmd.adaptiveEq, 'adaptiveEq'],
  ['sirenDetect', 'sirenDetect', Cmd.sirenDetect, 'sirenDetect'],
];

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
  const eqItems = EQ_PRESETS.map((n, i) => [i, n]);
  if (sup('customEq')) eqItems.push([EQ_CUSTOM, 'Custom']);
  segButtons($('eq'), eqItems, (v) => { showCustomEq(v === EQ_CUSTOM); v === EQ_CUSTOM ? sendCustomEq() : send(Cmd.equalizer(model, v)); });
  showCustomEq(false);
  buildCustomEq();

  $('ambientBox').classList.toggle('hidden', !m.ambientMax);
  $('ambient').max = m.ambientMax;
  $('ancLevelRow').classList.toggle('hidden', !sup('ancLevel'));
  $('ncOneRow').classList.toggle('hidden', !sup('ncOneEarbud'));
  $('ambCustomBox').classList.toggle('hidden', !sup('ambientCustom'));
  for (const id of ['ambCustL', 'ambCustR']) $(id).max = AMBIENT_CUSTOM_MAX(model);
  $('gameRow').classList.toggle('hidden', !sup('gameMode'));
  $('dtvRow').classList.toggle('hidden', !sup('doubleTapVolume'));
  $('fitBox').classList.toggle('hidden', !sup('fitTest'));
  $('lockRow').classList.toggle('hidden', !m.lock);
  const adv = m.lock === 'advanced' || m.lock === 'advancedCalls';
  $('gestureRows').classList.toggle('hidden', !adv);
  $('gestureRows').querySelectorAll('[data-calls]').forEach((r) => r.classList.toggle('hidden', m.lock !== 'advancedCalls'));
  $('lock').closest('.row').querySelector('.txt span + span').textContent = adv ? 'Turn off all touch gestures, or pick which ones work below' : 'Ignore taps on both earbuds';
  for (const [id, f] of TOGGLES) $(id + 'Row').classList.toggle('hidden', !sup(f));
  $('balanceRow').classList.toggle('hidden', !sup('stereoBalance'));
  $('detectConv').closest('.row').classList.toggle('hidden', !sup('detectConversations'));
  $('detectDurRow').classList.toggle('hidden', !sup('detectConversations'));
  $('noiseCycleRow').classList.toggle('hidden', !sup('noiseCycle'));
  $('noiseCycle').innerHTML = '';
  $('noiseCycle').add(new Option('— unchanged —', ''));
  for (const [label, mask] of NOISE_CYCLES) $('noiseCycle').add(new Option(label, mask));
  $('hVoltT').classList.toggle('hidden', !sup('voltage')); $('hVolt').classList.toggle('hidden', !sup('voltage'));
  $('hCurT').classList.toggle('hidden', !sup('current')); $('hCur').classList.toggle('hidden', !sup('current'));
  $('renameBox').classList.toggle('hidden', !sup('rename'));
  $('mpBox').classList.toggle('hidden', !sup('rename'));
  $('stfBox').classList.toggle('hidden', !sup('smartThingsFind'));
  renderProfiles();
  setHistoryModel(model);
  for (const id of ['holdL', 'holdR']) {
    const s = $(id); s.innerHTML = '';
    s.add(new Option('— unchanged —', ''));
    for (const [name, byte] of Object.entries(m.touch)) s.add(new Option(name, byte));
  }
}

// ---------- custom equalizer ----------
const eqKey = () => 'budsCustomEq:' + model;
const eqBands = () => { try { const b = JSON.parse(localStorage.getItem(eqKey())); if (Array.isArray(b) && b.length === EQ_BANDS.length) return b; } catch {} return EQ_BANDS.map(() => 0); };
function buildCustomEq() {
  const box = $('customEq'); box.innerHTML = '';
  eqBands().forEach((g, i) => {
    const l = document.createElement('label');
    l.innerHTML = `<b>${g > 0 ? '+' + g : g}</b><input type="range" min="-10" max="10" step="1" value="${g}" aria-label="${EQ_BANDS[i]} Hz">${EQ_BANDS[i]}`;
    const inp = l.querySelector('input'), out = l.querySelector('b');
    inp.oninput = () => { out.textContent = inp.value > 0 ? '+' + inp.value : inp.value; };
    inp.onchange = () => { saveBands(); sendCustomEq(); };
    box.append(l);
  });
}
const saveBands = () => localStorage.setItem(eqKey(), JSON.stringify([...$('customEq').querySelectorAll('input')].map((i) => Number(i.value))));
function showCustomEq(on) { $('customEq').classList.toggle('hidden', !on); $('customEqFoot').classList.toggle('hidden', !on); }
async function sendCustomEq() {
  await send(Cmd.customEqBands(eqBands()));
  await send(Cmd.equalizer(model, EQ_CUSTOM));
}
$('eqReset').onclick = () => { localStorage.removeItem(eqKey()); buildCustomEq(); sendCustomEq(); };

buildModelUi();

// ---------- control wiring ----------
$('ambient').oninput = () => ($('ambVal').textContent = $('ambient').value);
$('ambient').onchange = () => send(Cmd.ambientVolume(Number($('ambient').value)));
$('ancHigh').onchange = () => send(Cmd.ancLevelHigh($('ancHigh').checked));
const gestures = () => Object.fromEntries([...$('gestureRows').querySelectorAll('[data-g]')].map((c) => [c.dataset.g, c.checked]));
$('lock').onchange = () => { $('gestureRows').classList.toggle('off', $('lock').checked); send(Cmd.touchLock(model, $('lock').checked, gestures())); };
$('gestureRows').querySelectorAll('[data-g]').forEach((c) => (c.onchange = () => send(Cmd.touchLock(model, $('lock').checked, gestures()))));
$('dtv').onchange = () => send(Cmd.doubleTapVolume($('dtv').checked));
$('gameMode').onchange = () => send(Cmd.gameMode($('gameMode').checked));
$('ncOne').onchange = () => send(Cmd.ncOneEarbud($('ncOne').checked));
const ambCustom = () => ({ on: $('ambCustomOn').checked, l: Number($('ambCustL').value), r: Number($('ambCustR').value), tone: Number($('ambTone').value) });
const TONES = ['Softest', 'Soft', 'Neutral', 'Clear', 'Clearest'];
function showAmbCustom(a) {
  $('ambCustLVal').textContent = a.l; $('ambCustRVal').textContent = a.r; $('ambToneVal').textContent = TONES[a.tone] ?? a.tone;
  $('ambCustomRows').classList.toggle('hidden', !a.on);
}
for (const id of ['ambCustomOn', 'ambCustL', 'ambCustR', 'ambTone']) {
  $(id).oninput = () => showAmbCustom(ambCustom());
  $(id).onchange = () => { showAmbCustom(ambCustom()); send(Cmd.ambientCustom(ambCustom())); };
}
showAmbCustom(ambCustom());
for (const [id, , cmd] of TOGGLES) $(id).onchange = () => send(cmd($(id).checked));
const balanceText = (v) => (v == 16 ? 'centre' : v < 16 ? `${Math.round(((16 - v) / 16) * 100)}% left` : `${Math.round(((v - 16) / 16) * 100)}% right`);
$('balance').oninput = () => ($('balanceVal').textContent = balanceText($('balance').value));
$('balance').onchange = () => send(Cmd.stereoBalance(Number($('balance').value)));
$('balance').value = 16; $('balanceVal').textContent = balanceText(16);
$('detectDur').onchange = () => send(Cmd.detectDuration(Number($('detectDur').value)));
$('noiseCycle').onchange = () => { if ($('noiseCycle').value !== '') send(Cmd.noiseCycle(model, Number($('noiseCycle').value))); };
// Fit test: start, wait for CHECK_THE_FIT_OF_EARBUDS_RESULT, then stop (as GalaxyBudsClient does)
let fitTimer = null;
const FIT = ['Bad fit, try another ear tip size', 'Good fit', 'Test failed'];
function fitDone(msg) { clearTimeout(fitTimer); fitTimer = null; $('fitStart').textContent = 'Start test'; $('fitState').textContent = msg; }
$('fitStart').onclick = async () => {
  if (fitTimer) { await send(Cmd.fitTest(false)); return fitDone('Test stopped.'); }
  if (place.L !== 'Wearing' || place.R !== 'Wearing') { $('fitState').textContent = 'Put both earbuds in first.'; return; }
  $('fitResult').classList.add('hidden');
  $('fitStart').textContent = 'Stop';
  $('fitState').textContent = 'Testing… keep still and stay quiet.';
  await send(Cmd.fitTest(true));
  fitTimer = setTimeout(() => { send(Cmd.fitTest(false)); fitDone('No result from the earbuds. Try again.'); }, 20000);
};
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
  document.querySelectorAll('.needs-conn button, .needs-conn input, .needs-conn select, #rawSend, .needs-conn-btn').forEach((e) => (e.disabled = !on));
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
  let p;
  try {
    p = await navigator.serial.requestPort({
      allowedBluetoothServiceClassIds: [UUID.SppNew, UUID.SppStandard, UUID.SppLegacy],
      filters: [{ bluetoothServiceClassId: MODELS[model].uuid }],
    });
  } catch (e) {
    return log(`Connect failed: ${e.message}`);
  }
  manualDisconnect = false;
  await openPort(p);
};

async function openPort(p, auto = false, restoring = false) {
  try {
    await p.open({ baudRate: 115200 });
  } catch (e) {
    return log(`${auto ? 'Auto-reconnect' : 'Connect'} failed: ${e.message}`);
  }
  port = p;
  decoder = new Decoder(model);
  writer = port.writable.getWriter();
  setConnected(true);
  const w0 = writer;
  log(`${auto ? 'Reconnected' : 'Connected'} (${MODELS[model].name})`);
  eqResent = false;
  readLoop();
  await send(Cmd.managerInfo());
  await send(Cmd.requestAll());
  await send(Cmd.requestSerial());
  await send(Cmd.batteryCycles());
  if (sup('smartThingsFind')) await send(Cmd.getFmmConfig());
  // re-apply the multipoint unlock on every connection (the earbuds lose it in the case), but not after our own restore
  if (!restoring && $('mpAuto').checked && sup('rename')) setTimeout(() => { if (writer === w0) unlockMultipoint(false); }, 3000);
}

// Auto-reconnect: ports the user already allowed are returned by getPorts() without a picker
let manualDisconnect = false, reconnecting = false;
$('autoRe').checked = localStorage.getItem('budsAutoReconnect') === '1';
$('autoRe').onchange = () => { localStorage.setItem('budsAutoReconnect', $('autoRe').checked ? '1' : '0'); if ($('autoRe').checked) tryReconnect(); };
async function tryReconnect() {
  if (!$('autoRe').checked || manualDisconnect || writer || reconnecting || altBusy || !navigator.serial?.getPorts) return;
  reconnecting = true;
  try {
    const want = MODELS[model].uuid.toLowerCase();
    const p = (await navigator.serial.getPorts()).find((x) => (x.getInfo().bluetoothServiceClassId ?? '').toString().toLowerCase() === want);
    if (p) await openPort(p, true);
  } finally { reconnecting = false; }
}
navigator.serial?.addEventListener('connect', () => tryReconnect());
tryReconnect();

$('disconnect').onclick = () => { manualDisconnect = true; disconnect(); };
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

// ---------- battery: charging + low-battery warning ----------
const bat = {}, place = {}, chg = {}, warned = {};
const NAMES = { L: 'Left earbud', R: 'Right earbud', C: 'Case' };
$('lowThresh').value = localStorage.getItem('budsLowThresh') ?? '15';
$('lowNotify').checked = localStorage.getItem('budsLowNotify') === '1';
$('lowThresh').onchange = () => { localStorage.setItem('budsLowThresh', $('lowThresh').value); renderBattery(); };
$('lowNotify').onchange = async () => {
  if ($('lowNotify').checked && 'Notification' in window && Notification.permission !== 'granted')
    $('lowNotify').checked = (await Notification.requestPermission()) === 'granted';
  localStorage.setItem('budsLowNotify', $('lowNotify').checked ? '1' : '0');
};
function renderBattery() {
  const th = +$('lowThresh').value, low = [];
  for (const k of ['L', 'R', 'C']) {
    const v = bat[k], el = $('bat' + k);
    el.textContent = pct(v);
    el.classList.toggle('chg', !!chg[k] && !!v);
    const isLow = th > 0 && v > 0 && v <= th && !chg[k];
    el.classList.toggle('low', isLow);
    $('pl' + k).textContent = chg[k] && v ? 'Charging' : (k === 'C' ? '' : place[k] ?? '');
    if (isLow) {
      low.push(`${NAMES[k]} ${v}%`);
      if (!warned[k] && $('lowNotify').checked && 'Notification' in window && Notification.permission === 'granted')
        new Notification('Galaxy Buds: low battery', { body: `${NAMES[k]} is at ${v}%` });
      warned[k] = true;
    } else if (!(v > 0 && v <= th)) warned[k] = false; // re-arm once it climbs back above the threshold
  }
  if (writer) recordBattery(bat);
  $('lowBat').hidden = !low.length;
  $('lowBat').textContent = low.length ? `Low battery: ${low.join(', ')}` : '';
}
function resetDeviceInfo() {
  for (const o of [bat, place, chg, warned]) for (const k in o) delete o[k];
  renderBattery();
  for (const id of ['fwVer', 'hwVer', 'touchVer', 'protoRev', 'serialL', 'serialR', 'hTemp', 'hVolt', 'hCur', 'hCycles', 'stfL', 'stfR']) $(id).textContent = '–';
  fmm = null;
}
bus.addEventListener('conn', (e) => { if (!e.detail) { resetDeviceInfo(); if (fitTimer) fitDone('The earbuds disconnected during the test.'); } });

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
  if ('batteryL' in s) Object.assign(bat, { L: s.batteryL, R: s.batteryR });
  if ('batteryCase' in s) bat.C = s.batteryCase;
  if ('placementL' in s) { notifyPlacement(s); Object.assign(place, { L: s.placementL, R: s.placementR }); }
  if ('chargingL' in s) Object.assign(chg, { L: s.chargingL, R: s.chargingR, C: s.chargingCase });
  if ('batteryL' in s || 'batteryCase' in s || 'placementL' in s || 'chargingL' in s) renderBattery();
  if ('fwVersion' in s) { $('fwVer').textContent = s.fwVersion || '–'; $('hwVer').textContent = s.hwVersion || '–'; $('touchVer').textContent = s.touchVersion || '–'; }
  if ('serialL' in s) { $('serialL').textContent = s.serialL || '–'; $('serialR').textContent = s.serialR || '–'; }
  if (id === MsgId.EXTENDED_STATUS_UPDATED) $('protoRev').textContent = s.revision;
  // Buds2 Pro sometimes reports all sensors as 0: ignore those like GalaxyBudsClient does
  if ('tempL' in s && (s.tempL > 0 || s.tempR > 0)) {
    const lr = (a, b, f) => `${f(a)} / ${f(b)}`;
    $('hTemp').textContent = lr(s.tempL, s.tempR, (v) => `${v.toFixed(1)} °C`);
    $('hVolt').textContent = lr(s.voltL, s.voltR, (v) => `${v.toFixed(2)} V`);
    $('hCur').textContent = lr(s.currentL, s.currentR, (v) => `${v.toFixed(1)} mA`);
  }
  if ('cyclesL' in s) $('hCycles').textContent = `${s.cyclesL} / ${s.cyclesR}`;
  if ('selfTest' in s) showSelfTest(s.selfTest);
  if ('fmm' in s) showFmm(s.fmm);
  if ('fmmWriteResult' in s && fmmPending) fmmWritten(s.fmmWriteResult);
  if ('multipoint' in s) {
    const mp = s.multipoint;
    $('mpInfo').textContent = !mp.supported ? 'The earbuds report no multipoint support.'
      : `Connected to ${mp.devices === 2 ? 'two devices' : 'one device'}${mp.devices === 2 ? `; this computer is ${mp.background ? 'in the background' : 'playing'}` : ''}.`;
  }
  for (const [id, , , key] of TOGGLES) if (key in s) $(id).checked = s[key];
  if ('stereoBalance' in s && s.stereoBalance <= 32) { $('balance').value = s.stereoBalance; $('balanceVal').textContent = balanceText(s.stereoBalance); }
  if ('detectConversations' in s) $('detectConv').checked = s.detectConversations;
  if ('detectDuration' in s) $('detectDur').value = s.detectDuration;
  if ('noiseCycle' in s && sup('noiseCycle')) $('noiseCycle').value = NOISE_CYCLES.some(([, m]) => m === s.noiseCycle) ? s.noiseCycle : '';
  if ('noiseMode' in s) markSel($('noise'), s.noiseMode);
  if ('ambient' in s) markSel($('noise'), s.ambient ? 2 : 0);
  if ('ambientVolume' in s) { $('ambient').value = s.ambientVolume; $('ambVal').textContent = s.ambientVolume; }
  if ('eq' in s && (s.eq <= 5 || (s.eq === EQ_CUSTOM && sup('customEq')))) {
    markSel($('eq'), s.eq);
    showCustomEq(s.eq === EQ_CUSTOM);
    // the earbuds lose the custom band table when powered off: send it again once per connection
    if (s.eq === EQ_CUSTOM && !eqResent) { eqResent = true; send(Cmd.customEqBands(eqBands())); }
  }
  if ('touchLock' in s) { $('lock').checked = s.touchLock; $('gestureRows').classList.toggle('off', s.touchLock); }
  if ('gestures' in s) $('gestureRows').querySelectorAll('[data-g]').forEach((c) => { if (c.dataset.g in s.gestures) c.checked = s.gestures[c.dataset.g]; });
  if ('ancHigh' in s) $('ancHigh').checked = s.ancHigh;
  if ('ncOneEarbud' in s) $('ncOne').checked = s.ncOneEarbud;
  if ('gameMode' in s) $('gameMode').checked = s.gameMode;
  if ('doubleTapVolume' in s) $('dtv').checked = s.doubleTapVolume;
  if ('ambientCustom' in s) {
    const a = s.ambientCustom;
    $('ambCustomOn').checked = a.on; $('ambCustL').value = a.l; $('ambCustR').value = a.r; $('ambTone').value = a.tone;
    showAmbCustom(a);
  }
  if ('fitL' in s && fitTimer) {
    send(Cmd.fitTest(false));
    $('fitL').textContent = FIT[s.fitL] ?? '?'; $('fitR').textContent = FIT[s.fitR] ?? '?';
    $('fitL').className = s.fitL === 1 ? 'good' : 'bad'; $('fitR').className = s.fitR === 1 ? 'good' : 'bad';
    $('fitResult').classList.remove('hidden');
    fitDone(s.fitL === 1 && s.fitR === 1 ? 'Both earbuds fit well.' : 'Adjust the earbuds or try another ear tip size, then test again.');
  }
  if ('deviceColor' in s) document.dispatchEvent(new CustomEvent('budscolor', { detail: s.deviceColor })); // index.html swaps the images
  if (id === MsgId.EXTENDED_STATUS_UPDATED) log(`Status: rev ${s.revision}, mode ${NOISE_MODE[s.noiseMode] ?? '-'}, EQ ${EQ_PRESETS[s.eq] ?? s.eq}`);
}

// ---------- placement notifications ----------
$('wearNotify').checked = localStorage.getItem('budsWearNotify') === '1';
$('wearNotify').onchange = async () => {
  if ($('wearNotify').checked && 'Notification' in window && Notification.permission !== 'granted')
    $('wearNotify').checked = (await Notification.requestPermission()) === 'granted';
  localStorage.setItem('budsWearNotify', $('wearNotify').checked ? '1' : '0');
};
function notifyPlacement(s) {
  if (!$('wearNotify').checked || !('Notification' in window) || Notification.permission !== 'granted') return;
  for (const k of ['L', 'R']) {
    const before = place[k], now = s['placement' + k];
    if (!before || before === now) continue; // first report after connecting is not a change
    const side = k === 'L' ? 'Left' : 'Right';
    if (before === 'Wearing' && now !== 'Wearing') new Notification(`${side} earbud taken out`, { body: now === 'In case' ? 'It is back in the case.' : 'It is no longer in your ear.', tag: 'buds-wear-' + k });
    else if (now === 'In case') new Notification(`${side} earbud put in the case`, { tag: 'buds-wear-' + k });
  }
}

// ---------- battery health and self test ----------
$('healthRefresh').onclick = async () => { await send(Cmd.requestAll()); await send(Cmd.batteryCycles()); };
let stTimer = null;
$('stRun').onclick = async () => {
  $('stResult').innerHTML = ''; $('stState').textContent = 'Running…';
  await send(Cmd.selfTest());
  clearTimeout(stTimer);
  stTimer = setTimeout(() => ($('stState').textContent = 'No answer from the earbuds. Try again.'), 15000);
};
function showSelfTest(checks) {
  clearTimeout(stTimer);
  const failed = checks.filter(([, ok]) => !ok);
  $('stState').textContent = failed.length ? `${failed.length} of ${checks.length} checks failed` : `All ${checks.length} checks passed`;
  $('stResult').innerHTML = failed.length
    ? failed.map(([n]) => `<li class="bad">${n}: failed</li>`).join('')
    : '<li class="good">Hardware, sensors, battery gauges and identifiers are fine</li>';
}

// ---------- profiles ----------
// function declarations: buildModelUi() calls renderProfiles() before this part of the module runs
function profKey() { return 'budsProfiles:' + model; }
function loadProfiles() { try { return JSON.parse(localStorage.getItem(profKey())) || {}; } catch { return {}; } }
const selVal = (id) => { const b = $(id).querySelector('button.sel'); return b ? Number(b.dataset.value) : null; };
// What a profile stores: [key, read from the page, apply (set the page and send), shown for this model]
const PROFILE_FIELDS = [
  ['noise', () => selVal('noise'), (v) => { markSel($('noise'), v); return send(Cmd.noiseMode(model, v)); }, () => true],
  ['eq', () => selVal('eq'), async (v) => {
    markSel($('eq'), v); showCustomEq(v === EQ_CUSTOM);
    return v === EQ_CUSTOM ? sendCustomEq() : send(Cmd.equalizer(model, v));
  }, () => true],
  ['eqBands', () => (sup('customEq') ? eqBands() : null), (v) => { localStorage.setItem(eqKey(), JSON.stringify(v)); buildCustomEq(); }, () => sup('customEq')],
  ['ambient', () => Number($('ambient').value), (v) => { $('ambient').value = v; $('ambVal').textContent = v; return send(Cmd.ambientVolume(v)); }, () => !!MODELS[model].ambientMax],
  ['ambientCustom', () => ambCustom(), (v) => {
    $('ambCustomOn').checked = v.on; $('ambCustL').value = v.l; $('ambCustR').value = v.r; $('ambTone').value = v.tone; showAmbCustom(v);
    return send(Cmd.ambientCustom(v));
  }, () => sup('ambientCustom')],
  ['balance', () => Number($('balance').value), (v) => { $('balance').value = v; $('balanceVal').textContent = balanceText(v); return send(Cmd.stereoBalance(v)); }, () => sup('stereoBalance')],
  ['ancHigh', () => $('ancHigh').checked, (v) => { $('ancHigh').checked = v; return send(Cmd.ancLevelHigh(v)); }, () => sup('ancLevel')],
  ['detectConv', () => $('detectConv').checked, (v) => { $('detectConv').checked = v; return send(Cmd.detectConversations(v)); }, () => sup('detectConversations')],
  ['gameMode', () => $('gameMode').checked, (v) => { $('gameMode').checked = v; return send(Cmd.gameMode(v)); }, () => sup('gameMode')],
  ...TOGGLES.map(([id, f, cmd]) => [id, () => $(id).checked, (v) => { $(id).checked = v; return send(cmd(v)); }, () => sup(f)]),
];
function renderProfiles(selected) {
  const names = Object.keys(loadProfiles()).sort((a, b) => a.localeCompare(b));
  $('profile').innerHTML = '';
  if (!names.length) $('profile').add(new Option('No profiles yet', ''));
  for (const n of names) $('profile').add(new Option(n, n, false, n === selected));
  $('profApply').disabled = $('profDelete').disabled = !names.length || !writer;
  $('profSave').disabled = !writer;
}
bus.addEventListener('conn', () => renderProfiles($('profile').value));
$('profSave').onclick = () => {
  const name = prompt('Profile name (for example Work or Running):', $('profile').value || '')?.trim();
  if (!name) return;
  const all = loadProfiles(), prof = {};
  for (const [k, read, , shown] of PROFILE_FIELDS) if (shown()) { const v = read(); if (v != null) prof[k] = v; }
  all[name] = prof;
  localStorage.setItem(profKey(), JSON.stringify(all));
  renderProfiles(name);
  $('profState').textContent = `Saved “${name}”.`;
};
$('profApply').onclick = async () => {
  const name = $('profile').value, prof = loadProfiles()[name];
  if (!prof) return;
  for (const [k, , apply, shown] of PROFILE_FIELDS) if (k in prof && shown()) await apply(prof[k]);
  $('profState').textContent = `Applied “${name}”.`;
};
$('profDelete').onclick = () => {
  const name = $('profile').value, all = loadProfiles();
  if (!(name in all) || !confirm(`Delete the profile “${name}”?`)) return;
  delete all[name];
  localStorage.setItem(profKey(), JSON.stringify(all));
  renderProfiles();
  $('profState').textContent = `Deleted “${name}”.`;
};

// ---------- keyboard shortcuts ----------
$('keysOn').checked = localStorage.getItem('budsKeys') !== '0';
$('keysOn').onchange = () => localStorage.setItem('budsKeys', $('keysOn').checked ? '1' : '0');
let toastTimer = null;
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').hidden = true), 1600); }
let finding = false;
$('findStart').addEventListener('click', () => (finding = true));
$('findStop').addEventListener('click', () => (finding = false));
document.addEventListener('keydown', (e) => {
  if (!$('keysOn').checked || !writer || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target.closest('input, select, textarea, [contenteditable]')) return;
  const key = e.key.toLowerCase();
  const seg = (id, pick) => {
    const btns = [...$(id).querySelectorAll('button')];
    const b = pick(btns);
    if (b) { b.click(); toast(`${id === 'noise' ? 'Noise control' : 'Equalizer'}: ${b.textContent}`); }
  };
  const next = (btns) => btns[(btns.findIndex((b) => b.classList.contains('sel')) + 1) % btns.length];
  if ('1234'.includes(key)) seg('noise', (btns) => btns.find((b) => b.dataset.value == { 1: 0, 2: 1, 3: 2, 4: 3 }[key]));
  else if (key === 'n') seg('noise', next);
  else if (key === 'e') seg('eq', next);
  else if (key === 'f') { (finding ? $('findStop') : $('findStart')).click(); toast(finding ? 'Find my earbuds: beeping' : 'Find my earbuds: stopped'); }
  else if (key === 'l' && MODELS[model].lock) { $('lock').checked = !$('lock').checked; $('lock').dispatchEvent(new Event('change')); toast($('lock').checked ? 'Touch controls locked' : 'Touch controls unlocked'); }
  else if (key === 'r') { $('refresh').click(); toast('Refreshing status'); }
  else return;
  e.preventDefault();
});

// ---------- alternative (SMEP) channel: rename and multipoint unlock ----------
// Like GalaxyBudsClient: close the regular session, open the SMEP channel, run the job, close it, reconnect.
let altBusy = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sameUuid = (p, uuid) => (p.getInfo().bluetoothServiceClassId ?? '').toString().toLowerCase() === uuid;
async function findAltPort(interactive) {
  const granted = (await navigator.serial.getPorts()).find((p) => sameUuid(p, UUID.SmepSpp));
  if (granted || !interactive) return granted ?? null;
  return navigator.serial.requestPort({ allowedBluetoothServiceClassIds: [UUID.SmepSpp], filters: [{ bluetoothServiceClassId: UUID.SmepSpp }] });
}
// job({ send, msgs }) where msgs collects {innerId, data} of every alternative frame received
async function withAltChannel(interactive, job, say) {
  if (altBusy) { say('Already busy on the second channel.'); return null; }
  altBusy = true;
  const mainPort = writer ? port : null;
  let alt = null, w = null, r = null, reading = null;
  try {
    // the picker needs the click's user activation, so ask for the port before anything slow
    alt = await findAltPort(interactive);
    if (!alt) { say('Click “Unlock now” once to allow the second Bluetooth channel; after that it runs by itself.'); return null; }
    if (mainPort) { manualDisconnect = true; await disconnect(); await sleep(500); }
    let opened = false;
    for (let i = 1; i <= 4 && !opened; i++) { // the earbuds' SMEP server often refuses the first attempts
      try { await alt.open({ baudRate: 115200 }); opened = true; } catch (e) { log(`Second channel attempt ${i}/4 failed: ${e.message}`); if (i < 4) await sleep(1500); }
    }
    if (!opened) { say('Could not open the second Bluetooth channel. Make sure the earbuds are out of the case and nearby, then try again.'); return null; }
    w = alt.writable.getWriter(); r = alt.readable.getReader();
    const dec = new Decoder(model, true), msgs = [];
    reading = (async () => {
      try {
        for (;;) {
          const { value, done } = await r.read();
          if (done) break;
          for (const m of dec.feed(value)) {
            log(`← alt [${hex(m.payload.slice(0, 32))}]`);
            if (m.id === MsgId.UNK_SPP_ALT && m.payload.length) msgs.push({ innerId: m.payload[0], data: m.payload.slice(1) });
          }
        }
      } catch {}
    })();
    const sendAlt = (payload) => { log(`→ alt [${hex(payload)}]`); return w.write(encode(model, MsgId.UNK_SPP_ALT, payload, false, true)); };
    return await job({ send: sendAlt, msgs });
  } catch (e) {
    say(`Second channel failed: ${e.message}`);
    return null;
  } finally {
    try { await r?.cancel(); } catch {}
    await reading;
    try { r?.releaseLock(); w?.releaseLock(); await alt?.close(); } catch {}
    altBusy = false;
    if (mainPort) { manualDisconnect = false; await sleep(500); await openPort(mainPort, true, true); }
  }
}

// Rename
$('renameBtn').onclick = async () => {
  const name = $('newName').value.trim();
  const say = (t) => ($('renameState').textContent = t);
  if (!name) return say('Type a new name first.');
  await withAltChannel(true, async ({ send: sendAlt, msgs }) => {
    say('Reading the current name…');
    await sendAlt(Alt.readProperty(AltProp.SUPPORTED_FEATURES));
    await sendAlt(Alt.readProperty(AltProp.ALL_CURRENT_STATES));
    await sleep(2500);
    const props = {};
    for (const m of msgs) if (m.innerId === AltId.READ_PROPERTY) for (const pr of parseAltRead(m.data).props) props[pr.type] = pr.data;
    const limit = props[AltProp.FEATURE_CHANGE_DEVICE_NAME]?.[0];
    const current = props[AltProp.STATE_CURRENT_NAME] ? new TextDecoder().decode(Uint8Array.from(props[AltProp.STATE_CURRENT_NAME])) : null;
    if (limit && new TextEncoder().encode(name).length >= limit) return say(`The name is too long: at most ${limit - 1} bytes.`);
    await sendAlt(Alt.writeName(name));
    await sleep(1000);
    say(`Renamed${current ? ` from “${current}”` : ''} to “${name}”. Bluetooth settings may show the new name only after the earbuds reconnect.`);
  }, say);
};

// Multipoint unlock: write MDE_VERSION asVer=2 so the earbuds keep a second, non-Samsung host connected
$('mpAuto').checked = localStorage.getItem('budsMultipoint') === '1';
$('mpAuto').onchange = () => localStorage.setItem('budsMultipoint', $('mpAuto').checked ? '1' : '0');
async function unlockMultipoint(interactive) {
  const say = (t) => ($('mpState').textContent = t);
  say('Unlocking… the earbuds disconnect from this page for a few seconds.');
  const result = await withAltChannel(interactive, async ({ send: sendAlt, msgs }) => {
    await sendAlt(Alt.mdeVersion());
    await sleep(3000); // the earbuds answer with a burst of state frames; the last one holds the new value
    let asVer = null;
    for (const m of msgs) if (m.innerId === AltId.NOTIFY_PROPERTY) { const v = parseAsVer(m.data); if (v != null) asVer = v; }
    return { asVer };
  }, say);
  if (!result) return;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (result.asVer === 2 || result.asVer === 3) say(`Unlocked at ${time} (the earbuds confirmed it). Connect your phone as well; both should stay connected until the earbuds go back in the case.`);
  else if (result.asVer != null) say(`The earbuds did not take it: they report version ${result.asVer} instead of 2.`);
  else say(`Sent at ${time}, but the earbuds did not confirm it. Connect your phone to check whether both stay connected.`);
}
$('mpNow').onclick = () => unlockMultipoint(true);

// ---------- SmartThings Find: status, backup, delete, restore ----------
let fmm = null, fmmPending = null;
const stfSay = (t) => ($('stfState').textContent = t);
function showFmm(cfg) {
  fmm = cfg;
  const text = (side, k) => {
    if (!side) return place[k] === 'Disconnected' ? 'Not connected' : 'No answer';
    if (!side.linked) return 'Not linked';
    return `Linked${side.lostMode === 1 ? ', lost mode on' : ''}${side.e2e === 1 ? ', end-to-end encrypted' : ''}`;
  };
  $('stfL').textContent = text(cfg.left, 'L'); $('stfR').textContent = text(cfg.right, 'R');
}
$('stfRefresh').onclick = () => send(Cmd.getFmmConfig());
const toHex = (a) => (a ? a.map((b) => b.toString(16).padStart(2, '0')).join('') : null);
const fromHex = (h) => (h ? h.match(/../g).map((x) => parseInt(x, 16)) : null);
const BYTE_FIELDS = ['secretKey', 'token', 'iv', 'lostPrefix', 'lostLink'];
$('stfBackup').onclick = () => {
  if (!fmm || (!fmm.left?.linked && !fmm.right?.linked)) return stfSay('Nothing to back up: the earbuds are not linked to SmartThings Find (or the status has not loaded yet; press Refresh).');
  const side = (d) => d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, BYTE_FIELDS.includes(k) ? toHex(v) : v]));
  const file = { kind: 'galaxy-buds-smartthings-find-backup', version: 1, model, revision: fmm.revision, created: new Date().toISOString(), left: side(fmm.left), right: side(fmm.right) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  a.download = `smartthings-find-${model}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  stfSay('Backup saved. It contains the keys that locate these earbuds: keep it private.');
};
function writeFmm(sides, what) {
  if (!fmm) return stfSay('Load the status first (Refresh).');
  fmmPending = what;
  clearTimeout(writeFmm.t);
  writeFmm.t = setTimeout(() => { if (fmmPending) { fmmPending = null; stfSay(`No answer from the earbuds after ${what}. Press Refresh to check.`); } }, 8000);
  send(Cmd.setFmmConfig(fmm.revision, sides));
  stfSay('Writing…');
}
function fmmWritten(code) {
  const what = fmmPending; fmmPending = null; clearTimeout(writeFmm.t);
  stfSay(code === 0 ? `Done: ${what} succeeded.` : `The earbuds rejected ${what} (code ${code}).`);
  send(Cmd.getFmmConfig());
}
$('stfDelete').onclick = () => {
  if (!fmm) return stfSay('Load the status first (Refresh).');
  if (!confirm('Delete the SmartThings Find data from both earbuds?\n\nThey can no longer be located until a Samsung phone links them again. Back up first if you may want to restore them.')) return;
  writeFmm({ left: null, right: null }, 'deleting the data');
};
$('stfRestore').onclick = () => { $('stfFile').value = ''; $('stfFile').click(); };
$('stfFile').onchange = async () => {
  const f = $('stfFile').files[0]; if (!f) return;
  let b;
  try { b = JSON.parse(await f.text()); } catch { return stfSay('That file is not a backup from this page.'); }
  if (b?.kind !== 'galaxy-buds-smartthings-find-backup') return stfSay('That file is not a backup from this page.');
  if (b.model !== model) return stfSay(`The backup is for ${MODELS[b.model]?.name ?? b.model}, not ${MODELS[model].name}.`);
  if (!fmm) return stfSay('Load the status first (Refresh).');
  // only the same earbuds: compare serial numbers from the backup with what these earbuds report
  const current = { left: fmm.left?.sn || $('serialL').textContent, right: fmm.right?.sn || $('serialR').textContent };
  for (const k of ['left', 'right']) {
    if (b[k] && b[k].sn && current[k] && current[k] !== '–' && b[k].sn !== current[k])
      return stfSay(`The backup belongs to other earbuds (${k} serial ${b[k].sn}, these are ${current[k]}). Restoring is only allowed to the same earbuds.`);
    if (b[k] && (!current[k] || current[k] === '–')) return stfSay(`Cannot confirm the ${k} earbud's serial number: take both earbuds out of the case, press Refresh and try again.`);
  }
  const side = (d) => d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, BYTE_FIELDS.includes(k) ? fromHex(v) : v]));
  if (!confirm(`Write the SmartThings Find data from the backup of ${b.created?.slice(0, 10) ?? 'an unknown date'} to these earbuds?`)) return;
  writeFmm({ left: side(b.left), right: side(b.right), updateLeft: !!b.left, updateRight: !!b.right }, 'restoring the backup');
};

navigator.serial?.addEventListener('disconnect', (e) => { if (e.target === port) disconnect(); });
