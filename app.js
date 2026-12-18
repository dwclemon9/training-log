// ===== Training Log site =====
// Reads window.RUNS and window.REPS from data.js and draws everything.
// Data format and logging rules: see CLAUDE.md.

// ---------- settings ----------
const CHAMPS = { date: '2027-02-26', short: 'A-10', name: 'A-10 Indoor Championships', when: 'Feb 26–27' };
// Trail and grass are slower than track, road and treadmill. Rep paces are divided by these
// to get a track-equivalent pace. A run can override with "surface_factor".
const SURFACE_FACTOR = { trail: 1.05, grass: 1.04 };

// ---------- data ----------
const RUNS = (window.RUNS || []).slice().sort((a, b) => (a.id || a.date).localeCompare(b.id || b.date));
const REPS_ALL = (window.REPS || []).slice();
const RUN_BY_ID = Object.fromEntries(RUNS.filter(r => r.id).map(r => [r.id, r]));
const repsOf = id => REPS_ALL.filter(p => p.run === id).sort((a, b) => a.rep - b.rep);
const repDate = p => (RUN_BY_ID[p.run] || {}).date || p.date;
const zoneOf = t => (t === 'vo2' || t === 'specific' ? 'vo2' : t);
const TYPES = ['easy', 'threshold', 'vo2'];
const LABEL = { easy: 'Easy', threshold: 'Threshold', vo2: 'VO2+', off: 'Off' };
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const COLOR = { easy: css('--easy'), threshold: css('--threshold'), vo2: css('--vo2') };
const MILE = 1609.344;

// ---------- date + number helpers ----------
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const short = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const r1 = n => Math.round(n * 10) / 10;
// 300 -> "5:00", 59 -> "59", 61.4 -> "1:01.4"
function clock(s) {
  const t = Math.round(s * 10) / 10;
  const whole = Math.abs(t - Math.round(t)) < 1e-9;
  if (t < 60) return whole ? String(Math.round(t)) : t.toFixed(1);
  const m = Math.floor(t / 60), sec = t - m * 60;
  return `${m}:${whole ? String(Math.round(sec)).padStart(2, '0') : sec.toFixed(1).padStart(4, '0')}`;
}
const pace = s => clock(Math.round(s));                       // seconds per mile -> "5:05"
const perMile = p => p.time_s / (p.distance_m / MILE);         // rep -> seconds per mile
const factorOf = run => run.surface_factor || SURFACE_FACTOR[run.surface] || 1;

// ---------- miles by zone ----------
// Only the reps count as threshold / VO2+. Warm-up, floats and cool-down count as easy.
// A workout logged without reps counts in full toward its type.
function zoneMiles(run) {
  const out = { easy: 0, threshold: 0, vo2: 0 };
  const miles = Number(run.miles) || 0;
  if (!miles) return out;
  const type = zoneOf(run.type);
  if (type !== 'threshold' && type !== 'vo2') { out.easy = miles; return out; }
  const reps = run.id ? repsOf(run.id) : [];
  if (!reps.length) { out[type] = miles; return out; }
  reps.forEach(p => { out[zoneOf(p.type) === 'vo2' ? 'vo2' : 'threshold'] += (p.distance_m || 0) / MILE; });
  const work = out.threshold + out.vo2;
  if (work > miles) { out.threshold *= miles / work; out.vo2 *= miles / work; }
  out.easy = Math.max(0, miles - out.threshold - out.vo2);
  return out;
}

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

// ---------- weeks (Monday to Sunday), laid out through A-10 week ----------
const today = parse(iso(new Date()));
const first = monday(parse(RUNS[0].date));
const lastRun = parse(RUNS[RUNS.length - 1].date);
const champsWeek = monday(parse(CHAMPS.date));
const end = new Date(Math.max(champsWeek, monday(lastRun), monday(today)));
const weeks = [];
for (let w = new Date(first); w <= end; w = addDays(w, 7)) {
  weeks.push({ start: new Date(w), easy: 0, threshold: 0, vo2: 0, total: 0, runs: 0 });
}
const weekIndex = d => Math.round((monday(d) - first) / (7 * 864e5));
RUNS.forEach(r => {
  const w = weeks[weekIndex(parse(r.date))];
  const z = zoneMiles(r);
  TYPES.forEach(t => { w[t] += z[t]; });
  w.total += Number(r.miles) || 0;
  if (r.miles > 0) w.runs++;
});
const thisIdx = Math.min(weekIndex(new Date(Math.max(today, lastRun))), weeks.length - 1);
const dataWeeks = weeks.slice(0, weekIndex(lastRun) + 1);

// ---------- stat cards ----------
(function stats() {
  const total = RUNS.reduce((s, r) => s + (Number(r.miles) || 0), 0);
  const thisWeek = weeks[thisIdx];
  const full = weeks.slice(0, thisIdx).slice(-4);
  const avg = full.length ? full.reduce((s, w) => s + w.total, 0) / full.length : 0;
  const workouts = RUNS.filter(r => r.type === 'threshold' || r.type === 'vo2').length;
  const biggest = Math.max(...weeks.map(w => w.total));
  const daysOut = Math.round((parse(CHAMPS.date) - today) / 864e5);
  const cards = [
    ['This week', r1(thisWeek.total), 'mi', `Week of ${short(thisWeek.start)}`],
    ['4-week avg', r1(avg), 'mi', 'Last 4 full weeks'],
    ['Biggest week', r1(biggest), 'mi', `Since ${short(first)}`],
    ['Total', Math.round(total), 'mi', `${RUNS.filter(r => r.miles > 0).length} runs`],
    ['Workouts', workouts, '', 'Threshold + VO2+'],
    [`${CHAMPS.short} champs`, daysOut >= 0 ? daysOut : '—', daysOut >= 0 ? 'days' : '', CHAMPS.when],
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
  const W = Math.max(box.clientWidth, 300), H = 260, m = { t: 24, r: 8, b: 28, l: 34 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  const max = Math.ceil(Math.max(...weeks.map(w => w.total), 10) / 20) * 20;
  const y = v => H - m.b - (v / max) * (H - m.t - m.b);
  const band = (W - m.l - m.r) / weeks.length;
  const bw = Math.min(48, band * 0.64);
  const labelEvery = Math.ceil(44 / band);   // skip date labels when weeks get narrow
  const showTotals = band >= 30;

  // A-10 week: shaded column
  const ci = weekIndex(champsWeek);
  if (ci >= 0 && ci < weeks.length) {
    el('rect', { x: m.l + band * ci, y: m.t - 18, width: band, height: H - m.b - m.t + 18, class: 'champs-band' }, svg);
    el('text', { x: m.l + band * ci + band / 2, y: m.t - 6, 'text-anchor': 'middle', class: 'champs-label' }, svg).textContent = CHAMPS.short;
  }

  const g = el('g', { class: 'grid axis' }, svg);
  for (let v = 0; v <= max; v += 20) {
    el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g);
    el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = v;
  }
  weeks.forEach((w, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    const weeksOut = ci - i;
    const lines = TYPES.filter(t => w[t] > 0.05).map(t => `${LABEL[t]}: ${r1(w[t])} mi`).join('<br>');
    const head = `<b>Week of ${short(w.start)}</b>`;
    const toGo = weeksOut > 0 ? `<br><span class="muted">${weeksOut} week${weeksOut > 1 ? 's' : ''} to ${CHAMPS.short}</span>` : '';
    if (!w.total) {
      // empty future week: an invisible hover target so the countdown still shows
      el('rect', { x, width: bw, y: m.t, height: H - m.b - m.t, fill: 'transparent', 'data-tip': head + toGo }, svg);
    }
    let base = 0;
    TYPES.forEach(t => {
      if (w[t] <= 0.05) return;
      el('rect', {
        x, width: bw, y: y(base + w[t]), height: Math.max(0, y(base) - y(base + w[t]) - (base ? 1.5 : 0)),
        fill: COLOR[t], rx: 3,
        'data-tip': `${head}<br>${lines}<br>Total: ${r1(w.total)} mi${toGo}`,
      }, svg);
      base += w[t];
    });
    if (w.total && showTotals) el('text', { x: x + bw / 2, y: y(w.total) - 6, 'text-anchor': 'middle', class: 'bar-total' }, svg).textContent = r1(w.total);
    if ((ci - i) % labelEvery === 0) {   // count back from A-10 week so its label always shows
      el('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis' + (i === thisIdx ? ' now' : '') }, svg).textContent = short(w.start);
    }
  });
  svg.querySelectorAll('text.axis').forEach(t => { t.style.fill = t.classList.contains('now') ? css('--text') : css('--muted'); t.style.fontSize = '11px'; });
}

// ---------- calendar heat map ----------
function drawCalendar() {
  const byDay = {};
  RUNS.forEach(r => {
    const d = byDay[r.date] || (byDay[r.date] = { miles: 0, types: new Set(), notes: [] });
    d.miles += Number(r.miles) || 0;
    d.types.add(r.type);
    if (r.notes) d.notes.push(r.notes);
  });
  const maxDay = Math.max(...Object.values(byDay).map(d => d.miles));
  const cal = document.createElement('div');
  cal.className = 'cal';
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow' }));
  days.forEach(d => cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow', textContent: d })));
  dataWeeks.forEach(w => {
    cal.appendChild(Object.assign(document.createElement('div'), { className: 'wk', textContent: short(w.start).split(' ')[1] }));
    for (let i = 0; i < 7; i++) {
      const date = iso(addDays(w.start, i));
      const d = byDay[date];
      const cell = document.createElement('div');
      cell.className = 'day';
      if (d && d.miles > 0) {
        const a = 0.18 + 0.82 * (d.miles / maxDay);
        cell.style.background = `rgba(91,141,239,${a})`;
      }
      if (d) {
        if (d.types.has('vo2')) cell.classList.add('v');
        else if (d.types.has('threshold')) cell.classList.add('q');
        const kinds = [...d.types].map(t => LABEL[t] || t).join(' + ');
        cell.dataset.tip = `<b>${short(parse(date))}</b> · ${r1(d.miles)} mi<br>${kinds}${d.notes.length ? '<br><span class="muted">' + d.notes.join('<br>') + '</span>' : ''}`;
      }
      cal.appendChild(cell);
    }
  });
  const box = document.getElementById('calendar');
  box.innerHTML = '<div class="cal-wrap"></div>';
  box.firstChild.appendChild(cal);
}

// ---------- threshold rep pace (track-equivalent) ----------
function drawReps() {
  const box = document.getElementById('reps');
  box.innerHTML = '';
  const reps = REPS_ALL.filter(p => !p.exclude && p.type === 'threshold' && p.distance_m && p.time_s && RUN_BY_ID[p.run])
    .map(p => {
      const run = RUN_BY_ID[p.run], f = factorOf(run);
      return { ...p, date: run.date, raw: perMile(p), spm: perMile(p) / f, adjusted: f !== 1, surface: run.surface };
    });
  if (!reps.length) { box.textContent = 'No reps yet.'; return; }
  const W = Math.max(box.clientWidth, 300), H = 260, m = { t: 14, r: 10, b: 28, l: 44 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  const dates = reps.map(r => parse(r.date));
  const t0 = new Date(Math.min(...dates) - 2 * 864e5), t1 = new Date(Math.max(+lastRun, ...dates) + 2 * 864e5);
  const lo = Math.floor(Math.min(...reps.map(r => r.spm)) / 10) * 10;
  const hi = Math.ceil(Math.max(...reps.map(r => r.spm)) / 10) * 10;
  const x = d => m.l + ((parse(d) - t0) / (t1 - t0)) * (W - m.l - m.r);
  const y = s => m.t + ((s - lo) / Math.max(hi - lo, 10)) * (H - m.t - m.b); // faster = higher

  const g = el('g', { class: 'grid axis' }, svg);
  for (let s = lo; s <= hi; s += 10) {
    el('line', { x1: m.l, x2: W - m.r, y1: y(s), y2: y(s) }, g);
    el('text', { x: m.l - 8, y: y(s) + 4, 'text-anchor': 'end' }, g).textContent = pace(s);
  }
  const every = W < 420 ? 2 : 1;
  dataWeeks.forEach((w, i) => {
    if (w.start < t0 || i % every) return;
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
    const adj = r.adjusted ? `<br>${pace(r.raw)}/mi on ${r.surface} → ${pace(r.spm)} track-equivalent` : '';
    el('circle', {
      cx: x(r.date) + jitter, cy: y(r.spm), r: 4.5, fill: COLOR.threshold, 'fill-opacity': .85,
      stroke: css('--card'), 'stroke-width': 1,
      'data-tip': `<b>${short(parse(r.date))}</b> · rep ${r.rep}<br>${pace(r.spm)}/mi (${Math.round(r.distance_m)} m in ${clock(r.time_s)})${adj}`,
    }, svg);
  });
}

// ---------- run log ----------
// Splits: timed reps show pace per mile; distance reps show the rep time.
function splitsOf(run) {
  const reps = repsOf(run.id);
  if (!reps.length) return null;
  const f = factorOf(run);
  const chips = reps.map(p => {
    const txt = p.basis === 'time' ? pace(perMile(p)) : clock(p.time_s);
    const what = p.basis === 'time' ? `${clock(p.time_s)} at ${pace(perMile(p))}/mi` : `${Math.round(p.distance_m)} m in ${clock(p.time_s)}`;
    const tipText = `Rep ${p.rep} · ${LABEL[zoneOf(p.type)] || p.type}<br>${what}${p.recovery ? `<br>Rest ${p.recovery}` : ''}${p.exclude ? '<br>Left out of the average' : ''}`;
    return `<span class="split ${zoneOf(p.type)}${p.exclude ? ' out' : ''}" data-tip="${tipText}">${txt}</span>`;
  });
  const kept = reps.filter(p => !p.exclude && p.distance_m && p.time_s);
  const dist = kept.reduce((s, p) => s + p.distance_m, 0), time = kept.reduce((s, p) => s + p.time_s, 0);
  let avg = '';
  if (dist) {
    const spm = time / (dist / MILE);
    avg = `<span class="split-avg">avg ${pace(spm)}/mi${f !== 1 ? ` · ${pace(spm / f)} adj` : ''}</span>`;
  }
  return `<div class="splits">${chips.join('')}${avg}</div>`;
}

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
    tags.push(r.label || LABEL[r.type] || r.type);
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
    const splits = r.id && splitsOf(r);
    if (splits) body.insertAdjacentHTML('beforeend', splits);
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
