// ===== Training Log site =====
// Reads window.RUNS and window.REPS from data.js and draws everything.

const RUNS = (window.RUNS || []).slice().sort((a, b) => a.date.localeCompare(b.date));
const REPS = (window.REPS || []).filter(r => !r.exclude);
const TYPES = ['easy', 'threshold', 'vo2'];
const LABEL = { easy: 'Easy', threshold: 'Threshold', vo2: 'VO2+', off: 'Off' };
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const COLOR = { easy: css('--easy'), threshold: css('--threshold'), vo2: css('--vo2') };

// ---------- date helpers ----------
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const short = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const pace = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const r1 = n => Math.round(n * 10) / 10;

// ---------- tooltip ----------
const tip = document.getElementById('tip');
document.addEventListener('mousemove', e => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.style.opacity = 0; return; }
  tip.innerHTML = t.dataset.tip;
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 10);
  tip.style.left = x + 'px';
  tip.style.top = (e.clientY + 14) + 'px';
  tip.style.opacity = 1;
});

// ---------- weekly totals ----------
const first = monday(parse(RUNS[0].date));
const last = parse(RUNS[RUNS.length - 1].date);
const weeks = [];
for (let w = new Date(first); w <= last; w = addDays(w, 7)) {
  weeks.push({ start: new Date(w), easy: 0, threshold: 0, vo2: 0, total: 0 });
}
const weekOf = dateStr => weeks[Math.floor((parse(dateStr) - first) / (7 * 864e5))];
RUNS.forEach(r => {
  if (!r.miles || !TYPES.includes(r.type)) return;
  const w = weekOf(r.date);
  w[r.type] += r.miles;
  w.total += r.miles;
});

// ---------- stat cards ----------
(function stats() {
  const total = RUNS.reduce((s, r) => s + (r.miles || 0), 0);
  const thisWeek = weeks[weeks.length - 1];
  const full = weeks.slice(0, -1).slice(-4);
  const avg = full.length ? full.reduce((s, w) => s + w.total, 0) / full.length : 0;
  const workouts = RUNS.filter(r => r.type === 'threshold' || r.type === 'vo2').length;
  const longest = Math.max(...weeks.map(w => w.total));
  const cards = [
    ['This week', r1(thisWeek.total), 'mi', `Week of ${short(thisWeek.start)}`],
    ['4-week avg', r1(avg), 'mi', 'Last 4 full weeks'],
    ['Biggest week', r1(longest), 'mi', 'Since Nov 16'],
    ['Total', Math.round(total), 'mi', `${RUNS.filter(r => r.miles).length} runs`],
    ['Workouts', workouts, '', 'Threshold + VO2+'],
  ];
  document.getElementById('stats').innerHTML = cards.map(([l, v, u, n]) =>
    `<div class="stat"><div class="label">${l}</div><div class="value">${v}<small>${u}</small></div><div class="note">${n}</div></div>`
  ).join('');
})();

// ---------- tiny SVG helper ----------
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

// ---------- weekly mileage chart ----------
function drawWeekly() {
  const box = document.getElementById('weekly');
  box.innerHTML = '';
  const W = Math.max(box.clientWidth, 300), H = 260, m = { t: 20, r: 8, b: 28, l: 34 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  const max = Math.ceil(Math.max(...weeks.map(w => w.total), 10) / 20) * 20;
  const y = v => H - m.b - (v / max) * (H - m.t - m.b);
  const band = (W - m.l - m.r) / weeks.length;
  const bw = Math.min(56, band * 0.62);

  const g = el('g', { class: 'grid axis' }, svg);
  for (let v = 0; v <= max; v += 20) {
    el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g);
    el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = v;
  }
  weeks.forEach((w, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    let base = 0;
    TYPES.forEach(t => {
      if (!w[t]) return;
      el('rect', {
        x, width: bw, y: y(base + w[t]), height: y(base) - y(base + w[t]),
        fill: COLOR[t], rx: 3,
        'data-tip': `<b>Week of ${short(w.start)}</b><br>${LABEL[t]}: ${r1(w[t])} mi<br>Total: ${r1(w.total)} mi`,
      }, svg);
      base += w[t];
    });
    el('text', { x: x + bw / 2, y: y(w.total) - 6, 'text-anchor': 'middle', class: 'bar-total' }, svg).textContent = r1(w.total);
    el('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis' }, svg).textContent = short(w.start);
  });
  svg.querySelectorAll('text.axis').forEach(t => { t.style.fill = css('--muted'); t.style.fontSize = '11px'; });
}

// ---------- calendar heat map ----------
function drawCalendar() {
  const byDay = {};
  RUNS.forEach(r => {
    const d = byDay[r.date] || (byDay[r.date] = { miles: 0, types: new Set(), notes: [] });
    d.miles += r.miles || 0;
    d.types.add(r.type);
    if (r.notes) d.notes.push(r.notes);
  });
  const maxDay = Math.max(...Object.values(byDay).map(d => d.miles));
  const cal = document.createElement('div');
  cal.className = 'cal';
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow' }));
  days.forEach(d => cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow', textContent: d })));
  weeks.forEach(w => {
    cal.appendChild(Object.assign(document.createElement('div'), { className: 'wk', textContent: short(w.start).split(' ')[1] }));
    for (let i = 0; i < 7; i++) {
      const date = iso(addDays(w.start, i));
      const d = byDay[date];
      const cell = document.createElement('div');
      cell.className = 'day';
      if (d) {
        const a = 0.18 + 0.82 * (d.miles / maxDay);
        cell.style.background = `rgba(91,141,239,${a})`;
        if (d.types.has('vo2')) cell.classList.add('v');
        else if (d.types.has('threshold')) cell.classList.add('q');
        const kinds = [...d.types].map(t => LABEL[t]).join(' + ');
        cell.dataset.tip = `<b>${short(parse(date))}</b> · ${r1(d.miles)} mi<br>${kinds}${d.notes.length ? '<br><span style="color:#8b909c">' + d.notes.join('<br>') + '</span>' : ''}`;
      }
      cal.appendChild(cell);
    }
  });
  const box = document.getElementById('calendar');
  box.innerHTML = '<div class="cal-wrap"></div>';
  box.firstChild.appendChild(cal);
}

// ---------- threshold rep pace ----------
function drawReps() {
  const box = document.getElementById('reps');
  box.innerHTML = '';
  const reps = REPS.filter(r => r.type === 'threshold' && r.distance_m && r.time_s)
    .map(r => ({ ...r, spm: r.time_s / (r.distance_m / 1609.344) }));
  if (!reps.length) { box.textContent = 'No reps yet.'; return; }
  const W = Math.max(box.clientWidth, 300), H = 260, m = { t: 14, r: 10, b: 28, l: 44 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  const t0 = parse(reps[0].date) - 864e5, t1 = +last + 864e5;
  const lo = Math.floor(Math.min(...reps.map(r => r.spm)) / 10) * 10;
  const hi = Math.ceil(Math.max(...reps.map(r => r.spm)) / 10) * 10;
  const x = d => m.l + ((parse(d) - t0) / (t1 - t0)) * (W - m.l - m.r);
  const y = s => m.t + ((s - lo) / (hi - lo)) * (H - m.t - m.b); // faster = higher

  const g = el('g', { class: 'grid axis' }, svg);
  for (let s = lo; s <= hi; s += 10) {
    el('line', { x1: m.l, x2: W - m.r, y1: y(s), y2: y(s) }, g);
    el('text', { x: m.l - 8, y: y(s) + 4, 'text-anchor': 'end' }, g).textContent = pace(s);
  }
  weeks.forEach(w => {
    if (w.start < t0) return;
    el('text', { x: x(iso(w.start)), y: H - 8, 'text-anchor': 'middle' }, g).textContent = short(w.start);
  });

  // session averages as a line
  const sessions = {};
  reps.forEach(r => (sessions[r.run] = sessions[r.run] || []).push(r));
  const avgs = Object.values(sessions).map(s => ({ date: s[0].date, spm: s.reduce((a, r) => a + r.spm, 0) / s.length }))
    .sort((a, b) => a.date.localeCompare(b.date));
  el('path', {
    d: avgs.map((a, i) => `${i ? 'L' : 'M'}${x(a.date)},${y(a.spm)}`).join(''),
    fill: 'none', stroke: COLOR.threshold, 'stroke-width': 2, 'stroke-opacity': .5,
  }, svg);

  reps.forEach((r, i) => {
    const jitter = ((r.rep || i) % 5 - 2) * 2.2;
    el('circle', {
      cx: x(r.date) + jitter, cy: y(r.spm), r: 4.5, fill: COLOR.threshold, 'fill-opacity': .85,
      stroke: css('--card'), 'stroke-width': 1,
      'data-tip': `<b>${short(parse(r.date))}</b> · rep ${r.rep}<br>${r.workout}<br>${pace(r.spm)}/mi (${Math.round(r.distance_m)} m in ${pace(r.time_s)})`,
    }, svg);
  });
}

// ---------- run log ----------
let filter = 'all';
function drawLog() {
  const rows = RUNS.slice().reverse().filter(r => filter === 'all' || r.type === filter);
  const box = document.getElementById('log');
  box.innerHTML = '';
  rows.forEach(r => {
    const d = parse(r.date);
    const row = document.createElement('div');
    row.className = `row ${r.type}`;
    const tags = [];
    tags.push(LABEL[r.type] || r.type);
    if (r.session) tags.push(r.session);
    if (r.surface) tags.push(r.surface);
    if (r.strides) tags.push(r.strides === true ? 'strides' : `strides: ${r.strides}`);
    if (r.speed) tags.push(`speed: ${r.speed}`);
    if (r.plyo) tags.push(`plyo: ${r.plyo}`);
    if (r.lift) tags.push(r.lift === true ? 'lift' : `lift: ${r.lift}`);
    row.innerHTML = `
      <div class="date"><b>${d.toLocaleDateString('en-US', { weekday: 'short' })}</b>${short(d)}</div>
      <div class="mi">${r.miles || '—'}<small>${r.miles ? ' mi' : ''}</small></div>
      <div class="body"></div>`;
    const body = row.querySelector('.body');
    if (r.notes) body.appendChild(Object.assign(document.createElement('div'), { textContent: r.notes }));
    tags.forEach(t => body.appendChild(Object.assign(document.createElement('span'), { className: 'tag', textContent: t })));
    box.appendChild(row);
  });
}
document.getElementById('filters').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('#filters button').forEach(x => x.classList.toggle('on', x === b));
  drawLog();
});

// ---------- go ----------
function drawAll() { drawWeekly(); drawCalendar(); drawReps(); drawLog(); }
drawAll();
let rt;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawWeekly(); drawReps(); }, 150); });
