// ===== Body & training tile =====
// Reads the minute-by-minute heart rate that heart.js keeps and sets it against the run log (RUNS in data.js):
//   Day       24 hours of heart rate, sleep shaded
//   Trend     7-day HRV against your normal range, over daily miles
//   Response  how the night after each kind of day compares with your recent normal
// Private: works only from this browser's own storage. Mount: Lab.mount(element).
window.Lab = (function () {
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const sdOf = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const shift = (k, n) => { const [y, m, d] = k.split('-').map(Number), x = new Date(y, m - 1, d + n, 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const nice = (k, o) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', o || { month: 'short', day: 'numeric' }); };
  const KIND = { off: 'Off', easy: 'Easy', threshold: 'Threshold', vo2: 'VO2+' }, RANK = { off: 0, easy: 1, threshold: 2, vo2: 3 };
  const NEED = 3;        // nights of a kind before it gets a number
  const NEED_DOSE = 14;  // nights before miles are compared with HRV

  // one entry per logged day: total miles and the hardest kind of running. Days that weren't logged stay unknown.
  function training(runs) {
    const out = {};
    runs.forEach(r => {
      const t = r.type === 'specific' ? 'vo2' : r.type, d = out[r.date] || (out[r.date] = { miles: 0, kind: 'off' });
      d.miles += Number(r.miles) || 0;
      if (RANK[t] > RANK[d.kind]) d.kind = t;
    });
    return out;
  }

  // every night against the 14 nights or so before it, paired with the training of the day before
  function pairs(days, runs) {
    const tr = training(runs), keys = Object.keys(days).filter(k => days[k].hrv).sort(), out = [];
    keys.forEach(k => {
      const from = shift(k, -21), past = keys.filter(x => x < k && x >= from).slice(-14).map(x => days[x]), day = tr[shift(k, -1)];
      if (past.length < 5 || !day) return;
      out.push({ k, kind: day.kind, miles: day.miles, hrv: (days[k].hrv / Math.exp(mean(past.map(p => Math.log(p.hrv)))) - 1) * 100, rhr: days[k].rhr - mean(past.map(p => p.rhr)) });
    });
    return out;
  }
  const byKind = ps => Object.keys(KIND).map(kind => { const g = ps.filter(p => p.kind === kind); return { kind, n: g.length, hrv: g.length ? mean(g.map(p => p.hrv)) : null, rhr: g.length ? mean(g.map(p => p.rhr)) : null }; });
  // straight line of next-night HRV change on miles. "clear" means the slope is at least twice its standard error.
  function dose(ps) {
    if (ps.length < NEED_DOSE) return null;
    const mx = mean(ps.map(p => p.miles)), my = mean(ps.map(p => p.hrv)), sxx = ps.reduce((s, p) => s + (p.miles - mx) ** 2, 0);
    if (sxx < 1) return null;
    const b = ps.reduce((s, p) => s + (p.miles - mx) * (p.hrv - my), 0) / sxx;
    const res = ps.reduce((s, p) => s + (p.hrv - my - b * (p.miles - mx)) ** 2, 0), se = Math.sqrt(res / (ps.length - 2) / sxx);
    return { per5: b * 5, clear: Math.abs(b) > 2 * se, n: ps.length };
  }
  // 7-day HRV average (at least 4 nights) and the normal range: mean ± half a standard deviation of the 30 days before that week
  function rolling(days, k) {
    const get = (a, b) => { const o = []; for (let i = a; i <= b; i++) { const d = days[shift(k, i)]; if (d && d.hrv) o.push(Math.log(d.hrv)); } return o; };
    const week = get(-6, 0), base = get(-36, -7);
    if (week.length < 4) return null;
    const out = { avg: Math.exp(mean(week)) };
    if (base.length >= 10) { const m = mean(base), s = Math.max(sdOf(base), 0.04) / 2; out.lo = Math.exp(m - s); out.hi = Math.exp(m + s); }
    return out;
  }

  function mount(root) {
    let view = 'day', day = null;
    root.innerHTML = `<div class="rc-tabs filters">${[['day', 'Day'], ['trend', 'Trend'], ['response', 'Response']].map(([v, n]) => `<button data-v="${v}"${v === view ? ' class="on"' : ''}>${n}</button>`).join('')}</div><div class="lab-view"></div>`;
    const box = root.querySelector('.lab-view');
    let W = 860, H = 250, small = false;   // a phone gets a narrower drawing so the labels stay readable
    const today = () => Heart.dayOf(new Date());
    const text = (x, y, s, a) => `<text x="${x}" y="${y}"${a ? ` text-anchor="${a}"` : ''}>${s}</text>`;

    async function drawDay() {
      const k = day || today(), [y, m, d] = k.split('-').map(Number), t0 = Math.floor(new Date(y, m - 1, d) / 6e4), t1 = Math.floor(new Date(y, m - 1, d + 1) / 6e4), len = t1 - t0;
      const mins = await Heart.range(t0, t1 - 1);
      if (view !== 'day' || k !== (day || today())) return;
      const pts = []; for (let i = 0; i < len; i += 5) { const w = []; for (let j = i; j < i + 5; j++) if (mins[t0 + j]) w.push(mins[t0 + j][0]); pts.push(w.length ? mean(w) : null); }
      const all = Object.values(mins).map(v => v[0]), days = Heart.days(), night = days[k], next = days[shift(k, 1)];
      const nights = [night, next].filter(Boolean).map(n => [n.from / 6e4 - t0, n.to / 6e4 - t0]).filter(([a, b]) => b > 0 && a < len);
      const awake = Object.keys(mins).filter(t => !nights.some(([a, b]) => t - t0 >= a && t - t0 <= b)).map(t => mins[t][0]);
      const tr = training(RUNS)[k];
      const head = `<div class="lab-head"><button class="bj-link" data-go="-1" aria-label="Day before">‹</button><b>${k === today() ? 'Today' : nice(k, { weekday: 'short', month: 'short', day: 'numeric' })}</b><button class="bj-link" data-go="1" aria-label="Day after"${k >= today() ? ' disabled' : ''}>›</button>
        <span>${all.length ? [`${Math.round(Math.min(...pts.filter(p => p != null)))} lowest`, awake.length >= 30 ? `${Math.round(mean(awake))} awake average` : '', `${all.length < 90 ? all.length + ' min' : Math.round(all.length / 6) / 10 + ' h'} recorded`, tr ? (tr.miles ? `${Math.round(tr.miles * 10) / 10} mi, ${KIND[tr.kind]}` : 'Off') : ''].filter(Boolean).join(' · ') : ''}</span></div>`;
      if (!all.length) { box.innerHTML = head + '<p class="hint">Nothing recorded this day. Heart rate is kept for every minute the band is connected.</p>'; return; }
      const lo = Math.floor((Math.min(...all) - 3) / 10) * 10, hi = Math.max(100, Math.ceil(Math.max(...all) / 20) * 20), X = i => 34 + i / len * (W - 40), Y = v => H - 24 - (v - lo) / (hi - lo) * (H - 36);
      let path = '', pen = false; pts.forEach((p, i) => { if (p == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${X(i * 5 + 2.5).toFixed(1)},${Y(p).toFixed(1)}`; if (!pen && pts[i + 1] == null) path += 'h1.5'; pen = true; });
      const grid = []; for (let v = Math.ceil(lo / 20) * 20; v <= hi; v += 20) grid.push(`<line class="lab-grid" x1="34" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/>${text(26, Y(v) + 4, v, 'end')}`);
      box.innerHTML = head + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate through the day">
        ${nights.map(([a, b]) => `<rect class="lab-sleep" x="${X(Math.max(0, a))}" width="${X(Math.min(len, b)) - X(Math.max(0, a))}" y="4" height="${H - 28}"/>`).join('')}${grid.join('')}<path class="lab-hr" d="${path}"/>
        ${pts.map((p, i) => (p == null ? '' : `<rect x="${X(i * 5).toFixed(1)}" y="0" width="${((W - 40) / 288 + .2).toFixed(1)}" height="${H - 24}" fill="transparent" data-tip="<b>${new Date((t0 + i * 5) * 6e4).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</b><br>${Math.round(p)} bpm"/>`)).join('')}
        ${[['12 am', 0, 'start'], ['6 am', .25, 'middle'], ['12 pm', .5, 'middle'], ['6 pm', .75, 'middle'], ['12 am', 1, 'end']].map(([s, f, a]) => text(X(f * len), H - 4, s, a)).join('')}</svg>`;
    }

    function drawTrend() {
      const days = Heart.days(), tr = training(RUNS), N = 56, end = today(), ks = []; for (let i = N - 1; i >= 0; i--) ks.push(shift(end, -i));
      const roll = ks.map(k => rolling(days, k)), seen = roll.filter(Boolean);
      if (!seen.length) { box.innerHTML = '<p class="hint">Starts after 4 nights. This shows your 7-day HRV over your daily miles, which is steadier than any single morning.</p>'; return; }
      const vals = seen.flatMap(r => [r.avg, r.lo || r.avg, r.hi || r.avg]), lo = Math.min(...vals) - 4, hi = Math.max(...vals) + 4, last = roll[N - 1] || seen[seen.length - 1];
      const X = i => 34 + (i + .5) / N * (W - 40), Y = v => 170 - (v - lo) / (hi - lo) * 156, bw = (W - 40) / N - 3, maxMi = Math.max(10, ...ks.map(k => (tr[k] ? tr[k].miles : 0)));
      const line = f => { let s = '', pen = false; roll.forEach((r, i) => { if (!r || !r[f]) { pen = false; return; } s += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(r[f]).toFixed(1)}`; pen = true; }); return s; };
      const word = !last.lo ? 'Your normal range shows after about 3 weeks.' : last.avg < last.lo ? '<b class="low">Below your normal range.</b> You may not be absorbing the training yet.' : last.avg > last.hi ? '<b class="good">Above your normal range.</b> Usually a good sign, unless you feel flat.' : '<b>Inside your normal range.</b>';
      box.innerHTML = `<div class="lab-head"><span>7-day HRV ${Math.round(last.avg)} ms. ${word}</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="7-day HRV over daily miles, last 8 weeks">
        ${roll.map((r, i) => (r && r.lo ? `<rect class="lab-band" x="${(X(i) - (bw + 3) / 2).toFixed(1)}" width="${(bw + 3.3).toFixed(1)}" y="${Y(r.hi).toFixed(1)}" height="${(Y(r.lo) - Y(r.hi)).toFixed(1)}"/>` : '')).join('')}
        <path class="lab-hrv" d="${line('avg')}"/>${seen.length === 1 ? `<circle class="lab-dot" cx="${X(roll.findIndex(Boolean))}" cy="${Y(seen[0].avg)}" r="3.5"/>` : ''}
        ${ks.map((k, i) => { const t = tr[k], h = t ? t.miles / maxMi * 42 : 0; return `${h ? `<rect class="bar ${t.kind}" x="${(X(i) - bw / 2).toFixed(1)}" width="${bw.toFixed(1)}" y="${(H - 22 - h).toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>` : ''}<rect x="${(X(i) - bw / 2 - 1.5).toFixed(1)}" y="0" width="${(bw + 3).toFixed(1)}" height="${H - 20}" fill="transparent" data-tip="<b>${nice(k)}</b>${t ? `<br>${Math.round(t.miles * 10) / 10} mi, ${KIND[t.kind]}` : ''}${days[k] && days[k].hrv ? `<br>HRV ${days[k].hrv} ms` : ''}${roll[i] ? `<br>7-day ${Math.round(roll[i].avg)} ms` : ''}"/>`; }).join('')}
        ${text(26, Y(hi - 4) + 4, Math.round(hi - 4), 'end')}${text(26, Y(lo + 4) + 4, Math.round(lo + 4), 'end')}${text(34, H - 4, nice(ks[0]))}${text(W, H - 4, 'Today', 'end')}${text((W + 34) / 2, H - 4, small ? 'Shaded: normal · bars: miles' : 'Shaded: your normal range · bars: miles', 'middle')}</svg>`;
    }

    function drawResponse() {
      const ps = pairs(Heart.days(), RUNS), g = byKind(ps), d = dose(ps), sign = (v, u) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}${u}`;
      const cell = (v, up, u) => { const r = Math.round(v); return `<b class="${r === 0 ? '' : r * up > 0 ? 'good' : 'low'}">${sign(r, u)}</b>`; };
      box.innerHTML = `<div class="lab-head"><span>The night after each kind of day, compared with your previous two weeks</span></div>
        <div class="lab-grid4">${g.map(x => `<div class="lab-card ${x.kind}"><div class="label">After ${KIND[x.kind]}</div>${x.n >= NEED ? `<div>${cell(x.hrv, 1, '%')} HRV</div><div>${cell(x.rhr, -1, ' bpm')} resting</div><i>${x.n} nights</i>` : `<i>${x.n} of ${NEED} nights</i>`}</div>`).join('')}</div>
        <p class="lab-note">${!d ? `Miles against HRV shows after ${NEED_DOSE} paired nights (${ps.length} so far).` : d.clear ? `Each extra 5 miles in a day goes with ${sign(Math.round(d.per5 * 10) / 10, '%')} HRV that night (${d.n} nights).` : `No clear link between daily miles and that night’s HRV yet (${d.n} nights).`} These are patterns, not proof: sleep, heat, travel and stress move HRV too.</p>`;
    }
    const draw = () => { small = innerWidth < 760; W = small ? 400 : 860; H = small ? 240 : 250; return (view === 'day' ? drawDay() : view === 'trend' ? drawTrend() : drawResponse()); };
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.v) { view = b.dataset.v; root.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); }
      if (b.dataset.go) { const k = shift(day || today(), +b.dataset.go); day = k >= today() ? null : k; }
      draw();
    });
    let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if ((innerWidth < 760) !== small) draw(); }, 200); });
    Heart.onChange(draw);
    draw();
  }
  return { mount, training, pairs, byKind, dose, rolling };
})();
