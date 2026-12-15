// Battery history: samples kept in localStorage per model, drawn as an SVG line chart with a hover readout.
const $ = (id) => document.getElementById(id);
const KEEP_MS = 7 * 864e5, MAX = 5000, HEARTBEAT_MS = 10 * 60e3, GAP_MS = 45 * 60e3;
const SERIES = [['L', 'Left', 'var(--s1)'], ['R', 'Right', 'var(--s2)'], ['C', 'Case', 'var(--s3)']];
let model = '', days = Number(localStorage.getItem('budsHistDays') || 1);

const key = () => 'budsHist:' + model;
const load = () => { try { return JSON.parse(localStorage.getItem(key())) || []; } catch { return []; } };
const save = (h) => localStorage.setItem(key(), JSON.stringify(h));

export function setHistoryModel(m) { model = m; draw(); }

// v: {L, R, C}; 0 or undefined means "not reported" and is stored as null
export function recordBattery(v) {
  const now = Date.now(), s = { t: now };
  for (const [k] of SERIES) s[k] = v[k] > 0 ? v[k] : null;
  if (SERIES.every(([k]) => s[k] == null)) return;
  const h = load().filter((x) => now - x.t < KEEP_MS), last = h[h.length - 1];
  const same = last && SERIES.every(([k]) => last[k] === s[k]);
  if (same && now - last.t < HEARTBEAT_MS) return;
  h.push(s);
  save(h.slice(-MAX));
  draw();
}

const fmtTime = (t) => new Date(t).toLocaleString([], days > 1 ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });

function draw() {
  const box = $('histChart'); if (!box) return;
  const now = Date.now(), t0 = now - days * 864e5;
  const h = load().filter((x) => x.t >= t0);
  $('histEmpty').textContent = h.length
    ? 'Recorded while this page is connected and stored in this browser only.'
    : 'No data for this period yet. Levels are recorded while this page is connected and stored in this browser only.';
  const W = 640, H = 200, P = { l: 34, r: 44, t: 8, b: 22 };
  const x = (t) => P.l + ((t - t0) / (now - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - v / 100) * (H - P.t - P.b);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Battery level over the last ${days > 1 ? '7 days' : '24 hours'}">`;
  for (const v of [0, 50, 100]) svg += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
  const ticks = days > 1 ? 7 : 6;
  for (let i = 0; i <= ticks; i++) {
    const t = t0 + (i / ticks) * (now - t0);
    const lab = days > 1 ? new Date(t).toLocaleDateString([], { weekday: 'short' }) : new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (i < ticks) svg += `<text class="axis" x="${x(t)}" y="${H - 6}" text-anchor="${i ? 'middle' : 'start'}">${lab}</text>`;
  }
  const ends = [];
  for (const [k, name, color] of SERIES) {
    let d = '', prev = null, lastPt = null;
    for (const s of h) {
      if (s[k] == null) { prev = null; continue; }
      const cmd = prev && s.t - prev.t < GAP_MS ? 'L' : 'M';
      // battery level is a step function: hold the previous value until the new sample
      if (cmd === 'L') d += `L${x(s.t).toFixed(1)},${y(prev[k]).toFixed(1)}`;
      d += `${cmd}${x(s.t).toFixed(1)},${y(s[k]).toFixed(1)}`;
      prev = s; lastPt = s;
    }
    if (d) svg += `<path class="ln" d="${d}" style="stroke:${color}"/>`;
    if (lastPt) ends.push({ name, y: y(lastPt[k]), x: x(lastPt.t) });
  }
  // direct labels at the line ends, nudged apart so they never overlap
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  for (const e of ends) svg += `<text class="lbl" x="${e.x + 6}" y="${e.y + 4}">${e.name}</text>`;
  svg += `<g id="histHover" visibility="hidden"><line class="xh" y1="${P.t}" y2="${H - P.b}"/>${SERIES.map(([k, , c]) => `<circle class="dotm" data-k="${k}" r="4" style="fill:${c}"/>`).join('')}</g>`;
  svg += `<rect id="histHit" x="${P.l}" y="0" width="${W - P.l - P.r}" height="${H}" fill="transparent"/></svg><div class="tip" hidden></div>`;
  box.innerHTML = svg;

  const hit = box.querySelector('#histHit'), hov = box.querySelector('#histHover'), tip = box.querySelector('.tip'), svgEl = box.querySelector('svg');
  const hide = () => { hov.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('pointermove', (ev) => {
    if (!h.length) return;
    const r = svgEl.getBoundingClientRect(), sx = ((ev.clientX - r.left) / r.width) * W;
    const t = t0 + ((sx - P.l) / (W - P.l - P.r)) * (now - t0);
    let s = null; // latest sample at or before the pointer
    for (const c of h) { if (c.t <= t) s = c; else break; }
    if (!s || t - s.t > GAP_MS) s = h.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    const px = x(Math.max(s.t, Math.min(t, now)));
    hov.querySelector('line').setAttribute('x1', px); hov.querySelector('line').setAttribute('x2', px);
    for (const c of hov.querySelectorAll('circle')) {
      const v = s[c.dataset.k];
      c.setAttribute('visibility', v == null ? 'hidden' : 'visible');
      if (v != null) { c.setAttribute('cx', px); c.setAttribute('cy', y(v)); }
    }
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<div class="muted">${fmtTime(s.t)}</div>` + SERIES.map(([k, n, c]) => `<div><i style="background:${c}"></i>${n} ${s[k] == null ? '–' : s[k] + '%'}</div>`).join('');
    tip.hidden = false;
    const left = (px / W) * r.width;
    tip.style.left = `${left + 12 + tip.offsetWidth > r.width ? left - tip.offsetWidth - 12 : left + 12}px`;
    tip.style.top = '8px';
  });

  const rows = h.slice(-60).reverse();
  $('histTable').innerHTML = rows.length
    ? `<table><tr><th>Time</th>${SERIES.map(([, n]) => `<th>${n}</th>`).join('')}</tr>${rows.map((s) => `<tr><td>${fmtTime(s.t)}</td>${SERIES.map(([k]) => `<td>${s[k] == null ? '–' : s[k] + '%'}</td>`).join('')}</tr>`).join('')}</table>`
    : '<p class="muted">No samples yet.</p>';
  $('histRange').querySelectorAll('button').forEach((b) => b.classList.toggle('sel', Number(b.dataset.value) === days));
}

$('histRange').querySelectorAll('button').forEach((b) => (b.onclick = () => { days = Number(b.dataset.value); localStorage.setItem('budsHistDays', days); draw(); }));
$('histClear').onclick = () => { if (confirm('Clear the battery history for this model?')) { localStorage.removeItem(key()); draw(); } };
