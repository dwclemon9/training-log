// ===== Training Log site =====
// Reads window.RUNS and window.REPS from data.js and works out weeks, zones and splits.
// web.js draws them as the timeline vine.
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

// ---------- stats ----------
const STATS = (() => {
  const total = RUNS.reduce((s, r) => s + (Number(r.miles) || 0), 0);
  const thisWeek = weeks[thisIdx];
  const full = weeks.slice(0, thisIdx).slice(-4);
  const avg = full.length ? full.reduce((s, w) => s + w.total, 0) / full.length : 0;
  return {
    total, runs: RUNS.filter(r => r.miles > 0).length, thisWeek, avg,
    workouts: RUNS.filter(r => r.type === 'threshold' || r.type === 'vo2').length,
    biggest: Math.max(...weeks.map(w => w.total)),
    daysOut: Math.round((parse(CHAMPS.date) - today) / 864e5),
    champsIdx: weekIndex(champsWeek),
  };
})();

// ---------- splits ----------
// Timed reps show pace per mile; distance reps show the rep time.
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
