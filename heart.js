// ===== Recovery tile =====
// Daily numbers from Daniel's WHOOP 5.0, worked out from overnight heart rate: readiness, HRV, resting heart rate,
// sleeping heart rate and time asleep, plus 30-day trends. No activity tracking (he doesn't want it).
// It only listens to the band's standard heart-rate service over Web Bluetooth; nothing is ever written to the band.
// Private by design: everything stays in this browser's localStorage and never goes into data.js or the public repo.
// Mount: Heart.mount(element).
window.Heart = (function () {
  const MIN = 'heart_minutes_v1';   // last 3 days, minute by minute (every minute is also kept for good in IndexedDB): { minute: [bpm, sum of squared beat changes, pairs, good beats, all beats] }
  const DAYS = 'heart_days_v1';     // one line per morning, kept for good: { '2026-12-25': { rhr, hr, hrv, sleep, from, to } }
  const BED = 'heart_bed_v1';       // Sleep mode on / off times: [[start, end], ...]
  const HR_SERVICE = 0x180d, HR_MEASUREMENT = 0x2a37;
  const BASE = 5;                   // earlier nights needed before readiness shows

  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // ---------- every minute, kept for good (IndexedDB 'heart', key = minute since 1970) ----------
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((yes, no) => {
    const r = indexedDB.open('heart', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('min');
    r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
  }));
  async function keep(mins) {
    try {
      const d = await db(), t = d.transaction('min', 'readwrite'), st = t.objectStore('min');
      for (const k in mins) st.put(mins[k], +k);
      return await new Promise(ok => { t.oncomplete = () => ok(true); t.onerror = t.onabort = () => ok(false); });
    } catch (_) { return false; }
  }
  async function range(a, b) {
    try {
      const d = await db(), st = d.transaction('min').objectStore('min'), q = IDBKeyRange.bound(a, b), get = r => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
      const [ks, vs] = await Promise.all([get(st.getAllKeys(q)), get(st.getAll(q))]), out = {};
      ks.forEach((k, i) => { out[k] = vs[i]; });
      return out;
    } catch (_) { const m = read(MIN, {}), out = {}; for (const k in m) if (+k >= a && +k <= b) out[k] = m[k]; return out; }
  }
  const listeners = [];
  const changed = () => listeners.forEach(f => f());

  // ---------- maths ----------
  // One minute of readings, boiled down. A beat is good if it's plausible and within 25% of the local median
  // (21 beats); a change counts only between good beats that were next to each other, and only up to 25%.
  function squash(hrs, rr) {
    const ok = rr.map((x, i) => {
      const mid = median(rr.slice(Math.max(0, Math.min(i - 10, rr.length - 21)), Math.max(21, i + 11)));
      return x >= 300 && x <= 2000 && Math.abs(x - mid) <= 0.25 * mid;
    });
    let ss = 0, pairs = 0;
    for (let i = 1; i < rr.length; i++) if (ok[i] && ok[i - 1] && Math.abs(rr[i] - rr[i - 1]) <= 0.25 * rr[i - 1]) { ss += (rr[i] - rr[i - 1]) ** 2; pairs++; }
    return [Math.round(mean(hrs) * 10) / 10, Math.round(ss), pairs, ok.filter(Boolean).length, rr.length];
  }

  // The night that ends on `day`. Looks from 6 pm the evening before to 2 pm.
  // Sleep mode times are used when there are any; otherwise sleep is the longest stretch of low heart rate, so
  // time asleep is an estimate (a quiet evening on the couch can look like sleep).
  function night(mins, day, beds) {
    const [y, m, d] = day.split('-').map(Number);
    let a = Math.floor(new Date(y, m - 1, d - 1, 18) / 6e4), b = Math.floor(new Date(y, m - 1, d, 14) / 6e4);
    const bed = (beds || []).map(([s, e]) => [Math.max(a, Math.floor(s / 6e4)), Math.min(b, Math.floor(e / 6e4))])
      .filter(([s, e]) => e - s >= 120).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    if (bed) [a, b] = bed;
    const hr = [];
    for (let t = a; t <= b; t++) hr.push(mins[t] ? mins[t][0] : null);
    if (hr.filter(x => x != null).length < 120) return null;
    const smooth = hr.map((_, i) => { const w = hr.slice(Math.max(0, i - 3), i + 4).filter(x => x != null); return w.length ? median(w) : null; });
    const sorted = smooth.filter(x => x != null).sort((p, q) => p - q);
    const low = sorted[Math.floor(sorted.length * 0.05)], top = low + Math.max(8, low * 0.2);
    // longest stretch of low heart rate, allowing breaks of up to 30 minutes
    let best = null, s = -1, last = -1;
    const close = () => { if (s >= 0 && (!best || last - s > best[1] - best[0])) best = [s, last]; };
    smooth.forEach((x, i) => { if (x == null || x > top) return; if (s < 0 || i - last > 30) { close(); s = i; } last = i; });
    close();
    if (!best || best[1] - best[0] < 120) return null;
    const [f, l] = best, inBed = smooth.slice(f, l + 1), got = inBed.filter(x => x != null);
    if (got.length / inBed.length < 0.6) return null;
    const asleep = i => smooth[i] != null && smooth[i] <= top;
    const hrs = []; for (let i = f; i <= l; i++) if (asleep(i) && hr[i] != null) hrs.push(hr[i]);
    // resting heart rate: the lowest 30-minute average
    let rhr = Infinity;
    for (let i = f; i + 30 <= l + 1; i++) { const w = hr.slice(i, i + 30).filter(x => x != null); if (w.length >= 20) rhr = Math.min(rhr, mean(w)); }
    // HRV: average of 5-minute RMSSDs, using only blocks with at least 80% good beats, and at least 30 minutes of them
    const blocks = [];
    for (let i = f; i + 5 <= l + 1; i += 5) {
      const w = []; for (let j = i; j < i + 5; j++) if (mins[a + j] && asleep(j)) w.push(mins[a + j]);
      const sum = k => w.reduce((t, x) => t + x[k], 0);
      if (sum(2) >= 60 && sum(3) / sum(4) >= 0.8) blocks.push(Math.sqrt(sum(1) / sum(2)));
    }
    if (!hrs.length || rhr === Infinity) return null;
    return {
      rhr: Math.round(rhr * 10) / 10, hr: Math.round(mean(hrs) * 10) / 10, hrv: blocks.length >= 6 ? Math.round(mean(blocks)) : null,
      sleep: Math.round(inBed.length * (1 - got.filter(x => x > top).length / got.length)), from: (a + f) * 6e4, to: (a + l) * 6e4,
    };
  }

  // Readiness: 50 is your normal. The night is compared with up to 30 nights before it:
  // 60% HRV (higher is better), 25% resting heart rate (lower is better), 15% time asleep.
  function readiness(days, day) {
    const t = days[day];
    if (!t || !t.hrv) return null;
    const past = Object.keys(days).filter(k => k < day && days[k].hrv).sort().slice(-30).map(k => days[k]);
    if (past.length < BASE) return null;
    const z = (v, list, floor) => { const m = mean(list), sd = Math.sqrt(mean(list.map(x => (x - m) ** 2))); return Math.min(Math.max((v - m) / Math.max(sd, floor), -3), 3); };
    const score = 50 + 20 * (0.6 * z(Math.log(t.hrv), past.map(p => Math.log(p.hrv)), 0.12) - 0.25 * z(t.rhr, past.map(p => p.rhr), 1.5) + 0.15 * z(t.sleep, past.map(p => p.sleep), 30));
    return Math.round(Math.min(Math.max(score, 1), 99));
  }

  // ---------- Bluetooth: connect, keep listening, reconnect by itself ----------
  function Band(on) {
    let dev = null, ch = null, gen = 0, mode = 'idle', watch = 0, retry = 0, lastAt = 0, liveAt = 0, count = 0, noPulse = false, showAll = false;
    const log = [];
    const note = t => { log.push(new Date().toLocaleTimeString() + '  ' + t); if (log.length > 200) log.shift(); };
    const set = (m, text) => { mode = m; on.status(m, text); };
    const limit = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what + ' timed out')), ms); })]).finally(() => clearTimeout(t)); };

    function onValue(e) {
      const v = e.target.value, flags = v.getUint8(0);
      let i = 1, hr;
      if (flags & 1) { hr = v.getUint16(1, true); i = 3; } else { hr = v.getUint8(1); i = 2; }
      if (flags & 8) i += 2;
      const rr = [];
      if (flags & 16) for (; i + 1 < v.byteLength; i += 2) rr.push(v.getUint16(i, true) / 1.024);   // 1/1024 s to ms
      lastAt = Date.now();
      if (!count++) note(`First reading: ${hr} bpm, beat-to-beat data: ${flags & 16 ? 'yes' : 'not in this packet'}`);
      if (!hr) { if (!noPulse) { noPulse = true; note('Band is sending 0 bpm'); set('nopulse', 'No pulse found. Tighten the band.'); } return; }
      if (noPulse) { noPulse = false; note('Pulse is back'); set('live', 'Live'); }
      on.sample(hr, rr);
    }
    async function open(g) {
      const check = () => { if (g !== gen) throw new Error('cancelled'); };
      const server = await limit(dev.gatt.connect(), 15000, 'Connecting'); check();
      const svc = await limit(server.getPrimaryService(HR_SERVICE), 10000, 'Finding heart rate'); check();
      const c = await limit(svc.getCharacteristic(HR_MEASUREMENT), 10000, 'Finding heart rate'); check();
      if (ch) ch.removeEventListener('characteristicvaluechanged', onValue);
      ch = c;
      ch.addEventListener('characteristicvaluechanged', onValue);
      await limit(ch.startNotifications(), 10000, 'Subscribing'); check();
      note(mode === 'retry' ? 'Reconnected' : 'Connected');
      liveAt = lastAt = Date.now(); count = 0; noPulse = false;
      set('live', 'Live');
      clearInterval(watch);
      watch = setInterval(() => { if (Date.now() - lastAt > 15000) lost('Still connected, but no data for 15 s'); }, 2000);
    }
    function lost(why) {
      clearInterval(watch);
      note(`${why}, after ${Math.round((Date.now() - liveAt) / 1000)} s and ${count} readings`);
      mode = 'retry';
      try { dev.gatt.disconnect(); } catch (_) {}
      again(gen, 1);
    }
    function again(g, n) {
      set('retry', `Signal lost. Reconnecting (try ${n})`);
      retry = setTimeout(async () => {
        if (g !== gen) return;
        try { await open(g); } catch (e) {
          if (g !== gen) return;
          note(`Try ${n} failed: ${e.message || e}`);
          try { dev.gatt.disconnect(); } catch (_) {}
          again(g, n + 1);
        }
      }, Math.min(15, 2 ** (n - 1)) * 1000);
    }
    function stop() {
      gen++; clearInterval(watch); clearTimeout(retry);
      if (dev) { try { dev.gatt.disconnect(); } catch (_) {} }
      set('idle', '');
    }
    async function connect() {
      stop();
      const g = gen;
      let picked = null;
      try {
        set('busy', 'Pick your WHOOP in the pop-up');
        picked = await navigator.bluetooth.requestDevice(showAll
          ? { acceptAllDevices: true, optionalServices: [HR_SERVICE] }
          : { filters: [{ services: [HR_SERVICE] }, { namePrefix: 'WHOOP' }], optionalServices: [HR_SERVICE] });
        if (g !== gen) return;
        showAll = false; dev = picked;
        dev.addEventListener('gattserverdisconnected', () => { if (g === gen && (mode === 'live' || mode === 'nopulse')) lost('Connection closed'); });
        note('Picked ' + (dev.name || 'unnamed device'));
        set('busy', 'Connecting');
        await open(g);
      } catch (e) {
        if (g !== gen) return;
        note('Connect failed: ' + (e.message || e));
        stop();
        if (!picked && e.name === 'NotFoundError') { showAll = true; set('idle', 'Nothing picked. Connect again to list every device.'); }
        else if (e.name === 'NotFoundError') set('idle', 'Connected, but it isn’t sharing heart rate.');
        else set('idle', e.message || 'Could not connect');
      }
    }
    return { connect, stop, log, mode: () => mode };
  }

  // ---------- tile ----------
  const hm = m => (m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`);
  const time = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const METRICS = {
    ready: { name: 'Readiness', show: v => v, get: (days, k) => readiness(days, k) },
    hrv: { name: 'HRV', show: v => `${v} ms`, get: (days, k) => days[k].hrv, up: 1 },
    rhr: { name: 'Resting HR', tab: 'Resting', show: v => `${Math.round(v)} bpm`, get: (days, k) => days[k].rhr, up: -1 },
    hr: { name: 'Sleeping HR', tab: 'Sleeping', show: v => `${Math.round(v)} bpm`, get: (days, k) => days[k].hr, up: -1 },
    sleep: { name: 'Sleep', show: hm, get: (days, k) => days[k].sleep, up: 1 },
  };

  function mount(root) {
    let hrs = [], rr = [], cur = 0, chart = 'ready', lock = null, sleeping = null;
    const can = !!navigator.bluetooth;
    root.innerHTML = `
      <div class="rc-top">
        <div class="rc-ready"><div class="value" data-h="ready">—</div><div class="rc-word" data-h="word"></div></div>
        ${['hrv', 'rhr', 'hr', 'sleep'].map(k => `<div class="rc-stat"><div class="label">${METRICS[k].name}</div><b data-v="${k}">—</b><i data-n="${k}"></i></div>`).join('')}
      </div>
      <div class="rc-tabs filters">${Object.keys(METRICS).map(k => `<button data-m="${k}"${k === chart ? ' class="on"' : ''}>${METRICS[k].tab || METRICS[k].name}</button>`).join('')}</div>
      <div class="rc-chart" data-h="chart"></div>
      <div class="rc-actions">
        <button class="bj-btn primary" data-a="connect">Connect band</button>
        <button class="bj-btn" data-a="sleep" hidden>Sleep mode</button>
        <span class="rc-now" data-h="now"></span><span class="rc-status" data-h="status" role="status"></span>
      </div>
      <div class="rc-foot"><span data-h="nights"></span>
        <span class="rc-links"><button class="bj-link" data-a="export">Export</button><button class="bj-link" data-a="import">Import</button><button class="bj-link" data-a="log">Copy log</button></span>
        <input type="file" accept=".json,application/json" hidden></div>`;
    const h = {};
    root.querySelectorAll('[data-h]').forEach(e => { h[e.dataset.h] = e; });
    const btn = a => root.querySelector(`[data-a="${a}"]`);
    const say = (t, warn) => { h.status.textContent = t; h.status.classList.toggle('warn', !!warn); };

    // Sleep mode: a black screen that keeps the phone or computer awake and marks when you went to bed and got up
    const dark = document.createElement('div');
    dark.className = 'rc-dark'; dark.hidden = true;
    dark.innerHTML = '<div class="rc-clock"><b></b><span></span></div><button>I’m up</button>';
    document.body.appendChild(dark);
    const [clockEl, darkNote] = [dark.querySelector('b'), dark.querySelector('span')];

    const band = Band({ sample, status });

    function status(mode, text) {
      const on = mode !== 'idle', live = mode === 'live';
      btn('connect').textContent = on ? 'Disconnect' : 'Connect band';
      btn('connect').classList.toggle('primary', !on);
      btn('sleep').hidden = !live; btn('sleep').classList.toggle('primary', live);
      if (!live) h.now.textContent = '';
      say(live ? 'now' : text, mode === 'retry' || mode === 'nopulse' || (mode === 'idle' && text));
      darkNote.textContent = live ? '' : text;
    }

    function sample(hr, beats) {
      const m = Math.floor(Date.now() / 6e4);
      if (m !== cur) { flush(); cur = m; }
      hrs.push(hr); rr.push(...beats);
      h.now.textContent = `${hr} bpm`;
      if (!dark.hidden) darkNote.textContent = `${hr} bpm`;
    }
    // store the finished minute, then see whether it changed last night's numbers
    function flush() {
      if (!hrs.length) return;
      const mins = read(MIN, {}), old = cur - 3 * 1440;
      for (const k in mins) if (+k < old) delete mins[k];
      mins[cur] = squash(hrs, rr);
      hrs = []; rr = [];
      keep({ [cur]: mins[cur] }).then(changed);
      if (!write(MIN, mins)) say('This browser blocked saving', true);
      update(mins);
    }

    function update(mins) {
      const days = read(DAYS, {}), now = Date.now(), beds = read(BED, []).concat(sleeping ? [[sleeping, now]] : []);
      let going = null;
      [dayOf(new Date(now - 864e5)), dayOf(new Date(now + 6 * 36e5))].forEach(k => {   // after 6 pm, count toward tomorrow
        const n = night(mins, k, beds);
        if (!n) return;
        // it's finished once Sleep mode is off and 20 minutes have passed since the last sleep, or it was ended by hand
        const ended = !sleeping && (now - n.to > 20 * 6e4 || beds.some(b => b[1] >= n.to && b[0] <= n.to));
        if (ended && new Date(n.to).getHours() < 14 || k < dayOf(new Date(now))) days[k] = Object.assign({}, days[k], n);
        else going = n;
      });
      write(DAYS, days);
      draw(days, going);
    }

    function draw(days, going) {
      const keys = Object.keys(days).sort(), k = keys[keys.length - 1], t = days[k], past = keys.slice(0, -1).slice(-30).map(x => days[x]);
      const score = k ? readiness(days, k) : null, isToday = k === dayOf(new Date());
      h.ready.textContent = score == null ? '—' : score;
      h.word.textContent = score != null ? (score >= 60 ? 'Above your normal' : score >= 40 ? 'Your normal' : 'Below your normal') : t ? `Readiness after ${BASE + 1} nights` : 'Readiness';
      h.word.className = 'rc-word' + (score == null ? '' : score >= 60 ? ' good' : score >= 40 ? '' : ' low');
      ['hrv', 'rhr', 'hr', 'sleep'].forEach(m => {
        const M = METRICS[m], v = t && M.get(days, k), el = root.querySelector(`[data-n="${m}"]`);
        root.querySelector(`[data-v="${m}"]`).innerHTML = v == null ? '—' : m === 'sleep' ? hm(v) : `${Math.round(v)}<small>${m === 'hrv' ? 'ms' : 'bpm'}</small>`;
        const list = past.map(p => p[m]).filter(x => x != null);
        el.className = '';
        if (v == null || list.length < 3) { el.textContent = m === 'sleep' && t ? 'estimate' : ''; return; }
        const diff = Math.round(v - mean(list));
        el.textContent = diff ? `${diff > 0 ? '+' : '−'}${m === 'sleep' ? hm(Math.abs(diff)) : Math.abs(diff)} vs normal` : 'normal';
        if (diff) el.className = diff * M.up > 0 ? 'good' : 'low';
      });
      h.nights.textContent = going ? `Tonight so far: ${hm(going.sleep)}` : t ? `${isToday ? 'Last night' : new Date(t.to).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${time(t.from)} to ${time(t.to)} · ${keys.length} night${keys.length > 1 ? 's' : ''}` : 'Private: stays in this browser';
      trend(days, keys);
    }

    // last 30 days of one number, with your average as a dashed line
    function trend(days, keys) {
      const M = METRICS[chart], end = new Date(); end.setHours(12, 0, 0, 0);
      const pts = keys.map(k => { const [y, m, d] = k.split('-').map(Number); return { k, x: 29 - Math.round((end - new Date(y, m - 1, d, 12)) / 864e5), v: M.get(days, k) }; }).filter(p => p.v != null && p.x >= 0);
      if (!pts.length) { h.chart.innerHTML = `<p class="hint">${keys.length ? `${M.name} starts after ${BASE + 1} nights.` : 'Your numbers show here after your first night with the band connected.'}</p>`; return; }
      const W = 540, H = 130, vs = pts.map(p => p.v), avg = mean(vs);
      const pad = Math.max((Math.max(...vs) - Math.min(...vs)) * 0.2, chart === 'sleep' ? 30 : 3), lo = Math.min(...vs) - pad, hi = Math.max(...vs) + pad;
      const x = p => 14 + p.x / 29 * (W - 28), y = v => H - 22 - (v - lo) / (hi - lo) * (H - 34);
      const day = k => { const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
      const from = new Date(end - 29 * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      h.chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${M.name}, last 30 days">
        <line class="rc-avg" x1="0" x2="${W}" y1="${y(avg)}" y2="${y(avg)}"/>
        <path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p.v).toFixed(1)}`).join('')}"/>
        ${pts.map(p => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5"/><rect x="${(x(p) - 9).toFixed(1)}" y="0" width="18" height="${H - 18}" fill="transparent" data-tip="<b>${day(p.k)}</b><br>${M.name}: ${M.show(p.v)}"/>`).join('')}
        <text x="0" y="${H - 3}">${from}</text><text x="${W}" y="${H - 3}" text-anchor="end">Today</text>
        <text x="${W / 2}" y="${H - 3}" text-anchor="middle">Average ${M.show(Math.round(avg))}</text></svg>`;
    }

    // ---------- sleep mode ----------
    async function awake() { try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (_) { lock = null; } }
    function tick() {
      if (dark.hidden) return;
      const d = new Date();
      clockEl.textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ [AP]M/, '');
      dark.firstElementChild.style.transform = `translate(${Math.sin(d.getMinutes()) * 24}px, ${Math.cos(d.getMinutes() * 1.7) * 50}px)`;   // moves a little so it can't burn in
      if (!document.hidden) awake();
    }
    setInterval(tick, 5000);
    document.addEventListener('visibilitychange', tick);
    dark.querySelector('button').addEventListener('click', () => {
      flush();
      write(BED, read(BED, []).concat([[sleeping, Date.now()]]).slice(-10));
      sleeping = null; dark.hidden = true;
      if (lock) lock.release().catch(() => {});
      update(read(MIN, {}));
    });

    root.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.m) { chart = b.dataset.m; root.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); trend(read(DAYS, {}), Object.keys(read(DAYS, {})).sort()); return; }
      const a = b.dataset.a;
      if (a === 'connect') { if (band.mode() === 'idle') { band.connect(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } else { flush(); band.stop(); } }
      else if (a === 'sleep') { sleeping = Date.now(); dark.hidden = false; tick(); awake(); }
      else if (a === 'import') root.querySelector('input[type=file]').click();
      else if (a === 'export') {
        const days = read(DAYS, {});
        if (!Object.keys(days).length && !Object.keys(read(MIN, {})).length) { say('Nothing to export yet'); return; }
        const file = new File([JSON.stringify({ kind: 'recovery', days, minutes: await range(0, 1e9) })], 'recovery.json', { type: 'application/json' });
        if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
        const l = document.createElement('a'); l.href = URL.createObjectURL(file); l.download = file.name; l.click();
        setTimeout(() => URL.revokeObjectURL(l.href), 1000);
      } else if (a === 'log') {
        try { await navigator.clipboard.writeText(band.log.join('\n') || 'No connection yet'); b.textContent = 'Copied'; } catch (_) { b.textContent = 'Copy blocked'; }
        setTimeout(() => { b.textContent = 'Copy log'; }, 1500);
      }
    });
    // Import adds nights from another device. A night both have keeps the longer one.
    root.querySelector('input[type=file]').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        const file = JSON.parse(await f.text()), inc = file.days, days = read(DAYS, {}), num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
        let n = 0;
        for (const k in inc) {
          const d = inc[k];
          if (!/^\d{4}-\d\d-\d\d$/.test(k) || !num(d.rhr, 20, 200) || !num(d.hr, 20, 200) || !num(d.sleep, 1, 1440) || !num(d.from, 0, 1e14) || !num(d.to, 0, 1e14) || !(d.hrv == null || num(d.hrv, 1, 500))) continue;
          if (!days[k] || d.sleep > days[k].sleep) { days[k] = { rhr: d.rhr, hr: d.hr, hrv: d.hrv == null ? null : d.hrv, sleep: d.sleep, from: d.from, to: d.to }; n++; }
        }
        const mins = {}, have = await range(0, 1e9);
        for (const k in file.minutes || {}) { const v = file.minutes[k]; if (/^\d{8}$/.test(k) && !have[k] && Array.isArray(v) && v.length === 5 && v.every(x => num(x, 0, 1e9)) && num(v[0], 20, 250)) mins[k] = v; }
        await keep(mins);
        write(DAYS, days); draw(days); changed(); say(n ? `Added ${n} night${n > 1 ? 's' : ''}` : 'No new nights in that file');
      } catch (_) { say('That isn’t a recovery export', true); }
    });
    addEventListener('pagehide', flush);
    if (!can) { btn('connect').hidden = true; say(/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, open this site in the free Bluefy browser to connect the band.' : 'Connecting the band needs Chrome or Edge on a computer, or Chrome on Android.'); }
    update(read(MIN, {}));
    keep(read(MIN, {})).then(changed);   // carry over anything recorded before the archive existed
  }
  return { mount, squash, night, readiness, range, dayOf, days: () => read(DAYS, {}), onChange: f => listeners.push(f) };
})();
