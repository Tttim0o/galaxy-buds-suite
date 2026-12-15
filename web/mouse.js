// Earbud air mouse: head-tracking quaternion stream → cursor movement.
import { bus, state, send, log } from './app.js';
import { MsgId, Spatial, SpatialCtl, parseSpatial, HEAD_TRACKING } from './protocol.js';

const $ = (id) => document.getElementById(id);
const DEG = 180 / Math.PI;

// ---------- quaternion math ([x, y, z, w]) ----------
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qnorm = (q) => { const n = Math.hypot(...q) || 1; return q.map((v) => v / n); };
// Rotation vector (axis * angle, radians) of a small rotation quaternion
function rotvec(q) {
  if (q[3] < 0) q = q.map((v) => -v);
  const s = Math.hypot(q[0], q[1], q[2]);
  if (s < 1e-9) return [0, 0, 0];
  const angle = 2 * Math.atan2(s, q[3]);
  return [q[0] / s * angle, q[1] / s * angle, q[2] / s * angle];
}
const rotate = (q, v) => qmul(qmul(q, [...v, 0]), qconj(q)).slice(0, 3);

// ---------- settings ----------
const SOURCES = { yaw: 'World yaw (turn)', elev: 'World pitch (tilt)', devX: 'Bud X axis', devY: 'Bud Y axis', devZ: 'Bud Z axis' };
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// Elevation (radians) of the bud's pointing direction above the horizon. GRV has z = up (gravity aligned).
const elevation = (q, axis, sign) => Math.asin(Math.max(-1, Math.min(1, sign * rotate(q, AXES[axis])[2])));
const defaults = { hSrc: 'yaw', hInv: false, vSrc: 'elev', vInv: false, pAxis: 0, pSign: 1, sens: 25, accel: 0.6, dead: 4, smooth: 0.35 };
const cfg = { ...defaults, ...JSON.parse(localStorage.getItem('budsMouse') || '{}') };
const save = () => localStorage.setItem('budsMouse', JSON.stringify(cfg));

for (const id of ['hSrc', 'vSrc']) for (const [k, v] of Object.entries(SOURCES)) $(id).add(new Option(v, k));
function syncUi() {
  for (const k of ['hSrc', 'vSrc']) $(k).value = cfg[k];
  for (const k of ['hInv', 'vInv']) $(k).checked = cfg[k];
  for (const k of ['sens', 'accel', 'dead', 'smooth']) { $(k).value = cfg[k]; $(k + 'Val').textContent = cfg[k]; }
}
syncUi();
for (const k of ['hSrc', 'vSrc']) $(k).onchange = () => { cfg[k] = $(k).value; save(); };
for (const k of ['hInv', 'vInv']) $(k).onchange = () => { cfg[k] = $(k).checked; save(); };
for (const k of ['sens', 'accel', 'dead', 'smooth'])
  $(k).oninput = () => { cfg[k] = Number($(k).value); $(k + 'Val').textContent = cfg[k]; save(); };
$('resetCfg').onclick = () => { Object.assign(cfg, defaults); save(); syncUi(); };

// ---------- stream state ----------
let streaming = false, keepAlive = null;
let prevQ = null, prevT = 0, curQ = [0, 0, 0, 1];
let active = true; // clutch: false = cursor frozen
let samples = 0, rate = 0, lastRateT = performance.now();
let smDx = 0, smDy = 0, fracX = 0, fracY = 0, smSpeed = 0;
const resetMotion = () => { prevQ = null; smDx = smDy = fracX = fracY = smSpeed = 0; };
let recorder = null; // axis-detection wizard
let lastSampleT = 0;

function setActive(on) {
  active = on;
  $('clutchState').textContent = on ? 'Moving' : 'Paused';
  $('clutchState').style.color = on ? 'var(--ok)' : 'var(--bad)';
  resetMotion();
}
setActive(true);

async function startStream() {
  if (!state.connected) return log('Connect first');
  if (!HEAD_TRACKING.has(state.model)) log(`Note: ${state.model} may not have a head-tracking sensor; trying anyway.`);
  await send(Spatial.enable(state.model, true));
  await send(Spatial.control(SpatialCtl.Attach));
  clearInterval(keepAlive);
  keepAlive = setInterval(() => send(Spatial.control(SpatialCtl.KeepAlive), true), 2000);
  streaming = true; resetMotion();
  $('trackStart').disabled = true; $('trackStop').disabled = false;
}
async function stopStream() {
  clearInterval(keepAlive); keepAlive = null;
  if (state.connected && streaming) {
    await send(Spatial.control(SpatialCtl.Detach));
    await send(Spatial.enable(state.model, false));
  }
  streaming = false;
  $('trackStart').disabled = !state.connected; $('trackStop').disabled = true;
}
$('trackStart').onclick = startStream;
$('trackStop').onclick = stopStream;
$('gyroCal').onclick = () => send(Spatial.control(SpatialCtl.ManualGyrocalStart));
$('recenter').onclick = () => { vcur.x = pad().width / 2; vcur.y = pad().height / 2; drawCursor(); };
bus.addEventListener('conn', (e) => { if (!e.detail) stopStream(); $('trackStart').disabled = !e.detail || streaming; });

// ---------- incoming ----------
bus.addEventListener('msg', ({ detail: { id, payload } }) => {
  if (id === MsgId.SET_TOUCHPAD_OTHER_OPTION) { // touch & hold set to "Custom"
    setActive(!active); log(`Bud touch & hold → ${active ? 'resume' : 'pause'} cursor`);
    return;
  }
  if (id !== MsgId.SPATIAL_AUDIO_DATA) {
    if (id === MsgId.SPATIAL_AUDIO_CONTROL) log(`Head tracking control reply: ${payload[0] === 2 ? 'attached' : payload[0] === 3 ? 'detached' : payload[0]}`);
    return;
  }
  const s = parseSpatial(payload);
  if (!s.quat) {
    $('sensorEvt').textContent = s.event + (s.bias ? ` [${s.bias}]` : '');
    log(`Head tracking event: ${s.event}${s.bias ? ' bias ' + s.bias : ''}`);
    return;
  }
  onSample(qnorm(s.quat));
});

function onSample(q) {
  const t = performance.now();
  lastSampleT = t;
  samples++;
  if (t - lastRateT >= 1000) {
    if (samples >= 5 && t - lastRateT < 3000) { rate = samples * 1000 / (t - lastRateT); $('rate').textContent = rate.toFixed(1); } // skip windows spanning a stream gap
    samples = 0; lastRateT = t;
  }
  curQ = q;
  if (!prevQ) { prevQ = q; prevT = t; return; }
  // Bluetooth delivers samples in bursts, so use the measured average rate instead of arrival gaps
  const dt = 1 / Math.min(Math.max(rate || 50, 10), 200);
  const pq = prevQ;
  const w = rotvec(qmul(q, qconj(prevQ))); // world frame
  const d = rotvec(qmul(qconj(prevQ), q)); // bud frame
  prevQ = q; prevT = t;
  if (Math.hypot(...d) * DEG > 30) return; // jump (stream gap or glitch): resync without moving
  const elevNow = elevation(q, cfg.pAxis, cfg.pSign);
  $('pitch').textContent = (elevNow * DEG).toFixed(1);
  const src = { yaw: w[2], elev: elevNow - elevation(pq, cfg.pAxis, cfg.pSign), devX: d[0], devY: d[1], devZ: d[2] };
  const speed = Math.hypot(...d) * DEG / dt; // deg/s
  smSpeed += 0.5 * (speed - smSpeed);
  $('gyro').textContent = d.map((v) => (v * DEG / dt).toFixed(0).padStart(5)).join(' ');
  $('speed').textContent = speed.toFixed(0);

  if (recorder) { for (const k in src) recorder.sum[k] += src[k]; recorder.q0 ??= pq; recorder.q1 = q; return; }
  if (!active) { smDx = smDy = fracX = fracY = 0; return; }

  let dx = src[cfg.hSrc] * DEG * (cfg.hInv ? -1 : 1);
  let dy = -src[cfg.vSrc] * DEG * (cfg.vInv ? -1 : 1);
  // soft dead zone: fades in between dead and 2×dead °/s instead of a hard step
  const k = cfg.dead ? Math.min(1, Math.max(0, (smSpeed - cfg.dead) / cfg.dead)) : 1;
  dx *= k; dy *= k;
  const gain = cfg.sens * (1 + cfg.accel * Math.min(smSpeed / 90, 4));
  const a = 1 - cfg.smooth;
  smDx += a * (dx * gain - smDx); smDy += a * (dy * gain - smDy);
  fracX += smDx; fracY += smDy;
  const ix = Math.trunc(fracX), iy = Math.trunc(fracY);
  fracX -= ix; fracY -= iy;
  if (ix || iy) moveCursor(ix, iy);
}

// ---------- 3D orientation view ----------
const viz = $('viz').getContext('2d');
const BOX = (() => { const v = []; for (const x of [-1, 1]) for (const y of [-0.6, 0.6]) for (const z of [-0.35, 0.35]) v.push([x, y, z]); return v; })();
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
function drawViz() {
  const c = viz.canvas, W = c.width, H = c.height, S = W / 5;
  viz.clearRect(0, 0, W, H);
  const proj = (v) => { const r = rotate(curQ, v); const p = 1 + r[1] * 0.15; return [W / 2 + r[0] * S * p, H / 2 - r[2] * S * p]; };
  viz.strokeStyle = getComputedStyle(document.body).color; viz.lineWidth = 1.5;
  viz.beginPath();
  for (const [a, b] of EDGES) { const [x1, y1] = proj(BOX[a]); const [x2, y2] = proj(BOX[b]); viz.moveTo(x1, y1); viz.lineTo(x2, y2); }
  viz.stroke();
  [['#ff5d5d', [1.6, 0, 0], 'X'], ['#3ccf7a', [0, 1.6, 0], 'Y'], ['#4f8cff', [0, 0, 1.6], 'Z']].forEach(([col, v, label]) => {
    const [x0, y0] = proj([0, 0, 0]), [x1, y1] = proj(v);
    viz.strokeStyle = col; viz.fillStyle = col; viz.lineWidth = 3;
    viz.beginPath(); viz.moveTo(x0, y0); viz.lineTo(x1, y1); viz.stroke();
    viz.fillText(label, x1 + 4, y1 - 4);
  });
  requestAnimationFrame(drawViz);
}
requestAnimationFrame(drawViz);

// ---------- axis detection wizard ----------
$('detect').onclick = async () => {
  if (performance.now() - lastSampleT > 1000) return log('No head-tracking data arriving: start head tracking first');
  resetMotion();
  const rec = async (msg) => {
    $('detectMsg').textContent = msg;
    await new Promise((r) => setTimeout(r, 1200));
    recorder = { sum: { yaw: 0, elev: 0, devX: 0, devY: 0, devZ: 0 }, q0: null, q1: null };
    $('detectMsg').textContent = msg + ' — recording…';
    await new Promise((r) => setTimeout(r, 2000));
    const s = recorder; recorder = null; return s;
  };
  const { sum: h } = await rec('Hold the bud as you will use it, then slowly turn it to the RIGHT');
  const best = (s, keys) => keys.reduce((a, k) => (Math.abs(s[k]) > Math.abs(s[a]) ? k : a));
  let hk = best(h, ['devX', 'devY', 'devZ']);
  if (Math.abs(h.yaw) >= 0.8 * Math.abs(h[hk])) hk = 'yaw'; // prefer world yaw: independent of grip
  const v = await rec('Now slowly tilt the front of the bud UP');
  resetMotion();
  if (!v.q0) { $('detectMsg').textContent = 'No head-tracking samples received; is the stream running?'; return; }
  // Pointing direction: the bud axis whose elevation rose most while tilting up,
  // preferring axes that started near horizontal (a near-vertical axis also changes elevation).
  let pick = null;
  for (let axis = 0; axis < 3; axis++) {
    const e0 = elevation(v.q0, axis, 1), e1 = elevation(v.q1, axis, 1);
    const score = Math.abs(e1 - e0) * Math.cos(e0);
    if (!pick || score > pick.score) pick = { axis, sign: e1 >= e0 ? 1 : -1, score, deg: Math.abs(e1 - e0) * DEG };
  }
  if (pick.deg < 3) { $('detectMsg').textContent = `Only ${pick.deg.toFixed(1)}° of tilt seen; try again and tilt further.`; return; }
  Object.assign(cfg, { hSrc: hk, hInv: h[hk] < 0, vSrc: 'elev', vInv: false, pAxis: pick.axis, pSign: pick.sign });
  save(); syncUi();
  $('detectMsg').textContent = `Done: horizontal = ${SOURCES[hk]}${cfg.hInv ? ' (inverted)' : ''}; vertical = world pitch of the bud's ${pick.sign < 0 ? '−' : '+'}${'XYZ'[pick.axis]} axis (tilted ${pick.deg.toFixed(0)}°)`;
};

// ---------- outputs: virtual cursor + system helper ----------
const vcur = { x: 0, y: 0 };
const pad = () => $('pad').getBoundingClientRect();
function drawCursor() { $('vcursor').style.transform = `translate(${vcur.x}px, ${vcur.y}px)`; }
vcur.x = pad().width / 2; vcur.y = pad().height / 2; drawCursor();

function moveCursor(dx, dy) {
  const r = pad();
  vcur.x = Math.min(Math.max(vcur.x + dx, 0), r.width); vcur.y = Math.min(Math.max(vcur.y + dy, 0), r.height);
  drawCursor();
  helperSend(`m ${dx} ${dy}`);
}
function click(button) {
  helperSend(`c ${button}`);
  // virtual: hit-test targets
  const r = pad();
  const el = document.elementFromPoint(r.left + vcur.x, r.top + vcur.y);
  if (el?.classList.contains('target')) el.classList.toggle('hit');
  $('vcursor').classList.add('flash'); setTimeout(() => $('vcursor').classList.remove('flash'), 150);
  log(`Click: ${button}`);
}

let ws = null;
function helperSend(msg) { if (ws?.readyState === 1) ws.send(msg); }
$('helper').onchange = () => {
  if (!$('helper').checked) { ws?.close(); return; }
  ws = new WebSocket(`ws://127.0.0.1:${$('helperPort').value}`);
  ws.onopen = () => { $('helperState').textContent = 'connected'; log('Mouse helper connected'); };
  ws.onclose = () => { $('helperState').textContent = 'off'; $('helper').checked = false; ws = null; };
  ws.onerror = () => log('Mouse helper not reachable; is budsmouse.py running?');
};

// ---------- clicks: bud taps arrive as media keys ----------
// Single tap = play/pause → left click, double tap = next → right click, triple tap = previous → pause/resume cursor.
let silent = null;
function silentWav(seconds = 10, rate = 8000) {
  const n = seconds * rate, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128 + (i & 1)); // near-silence (8-bit unsigned)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
$('tapClick').onchange = async () => {
  if (!$('tapClick').checked) { silent?.pause(); silent = null; return; }
  silent = new Audio(silentWav()); silent.loop = true; silent.volume = 0.01;
  try { await silent.play(); } catch (e) { log(`Tap-to-click: ${e.message}`); $('tapClick').checked = false; return; }
  const ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({ title: 'Buds air mouse' });
  const keep = () => { silent?.play(); ms.playbackState = 'playing'; };
  ms.setActionHandler('play', () => { click('left'); keep(); });
  ms.setActionHandler('pause', () => { click('left'); keep(); });
  ms.setActionHandler('nexttrack', () => { click('right'); keep(); });
  ms.setActionHandler('previoustrack', () => { setActive(!active); keep(); });
  ms.playbackState = 'playing';
  log('Tap-to-click on: tap = left click, double tap = right click, triple tap = pause/resume cursor');
};

// keyboard on the page: hold Space = pause cursor, Enter = click
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select, textarea, button')) return;
  if (e.code === 'Space' && !e.repeat) { setActive(false); e.preventDefault(); }
  if (e.code === 'Enter') click('left');
});
addEventListener('keyup', (e) => { if (e.code === 'Space') setActive(true); });
