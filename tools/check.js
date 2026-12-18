// Checks data.js and prints weekly totals.  Run:  node tools/check.js
// Exits with an error if anything is wrong, so run it after every edit to the data.
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'data.js'));
const RUNS = window.RUNS || [], REPS = window.REPS || [];

const TYPES = ['easy', 'threshold', 'vo2', 'off'];
const REP_TYPES = ['threshold', 'vo2'];
const SURFACES = ['treadmill', 'track', 'trail', 'grass', 'road', 'indoor track'];
const MILE = 1609.344;
const problems = [];
const bad = msg => problems.push(msg);

// ---- runs ----
const ids = new Set();
const perDay = {};
RUNS.forEach((r, i) => {
  const where = r.id || `RUNS[${i}]`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) bad(`${where}: date must be YYYY-MM-DD`);
  if (!/^\d{4}-\d{2}-\d{2}-\d+$/.test(r.id || '')) bad(`${where}: id must be YYYY-MM-DD-n`);
  else if (!r.id.startsWith(r.date + '-')) bad(`${where}: id doesn't match date ${r.date}`);
  if (ids.has(r.id)) bad(`${where}: duplicate id`);
  ids.add(r.id);
  if (!TYPES.includes(r.type)) bad(`${where}: type "${r.type}" should be one of ${TYPES.join(', ')}`);
  if (typeof r.miles !== 'number' || r.miles < 0) bad(`${where}: miles must be a number`);
  if (r.surface && !SURFACES.includes(r.surface)) bad(`${where}: unknown surface "${r.surface}"`);
  if (r.session && !['AM', 'PM'].includes(r.session)) bad(`${where}: session should be AM or PM`);
  (perDay[r.date] = perDay[r.date] || []).push(r);
});
Object.entries(perDay).forEach(([d, rs]) => {
  if (rs.length > 1 && rs.some(r => !r.session)) bad(`${d}: ${rs.length} runs that day, so each needs session AM or PM`);
});

// ---- reps ----
const repKeys = new Set();
REPS.forEach((p, i) => {
  const where = `rep ${p.run} #${p.rep}`;
  if (!ids.has(p.run)) bad(`${where}: no run with id ${p.run}`);
  if (!REP_TYPES.includes(p.type)) bad(`${where}: type should be threshold or vo2`);
  if (!(p.distance_m > 0)) bad(`${where}: distance_m missing`);
  if (!(p.time_s > 0)) bad(`${where}: time_s missing`);
  const k = `${p.run}#${p.rep}`;
  if (repKeys.has(k)) bad(`${where}: duplicate rep number`);
  repKeys.add(k);
  if (p.distance_m > 0 && p.time_s > 0) {
    const pace = p.time_s / (p.distance_m / MILE);
    if (pace < 200 || pace > 480) bad(`${where}: pace ${Math.round(pace)} s/mi looks wrong`);
  }
});
RUNS.filter(r => r.type === 'threshold' || r.type === 'vo2').forEach(r => {
  const work = REPS.filter(p => p.run === r.id).reduce((s, p) => s + p.distance_m, 0) / MILE;
  if (work > r.miles) bad(`${r.id}: reps add up to ${work.toFixed(2)} mi, more than the run's ${r.miles} mi`);
});

// ---- weekly totals (Monday to Sunday) ----
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const monday = d => new Date(d - ((d.getUTCDay() + 6) % 7) * 864e5);
const weeks = {};
RUNS.forEach(r => {
  const k = monday(parse(r.date)).toISOString().slice(0, 10);
  weeks[k] = (weeks[k] || 0) + (r.miles || 0);
});
console.log('Week of      Miles');
Object.keys(weeks).sort().forEach(k => console.log(`${k}   ${weeks[k].toFixed(1).padStart(5)}`));
const lastDay = Object.keys(perDay).sort().pop();
console.log(`\nLast day logged: ${lastDay} · ${perDay[lastDay].reduce((s, r) => s + r.miles, 0)} mi · ${RUNS.length} runs, ${REPS.length} reps`);

if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('Data OK');
