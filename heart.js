// ===== Heart rate tile =====
// Live heart rate and HRV from Daniel's WHOOP 5.0 over Web Bluetooth (Chrome or Edge on a computer, Chrome on Android).
// It only listens to the band's standard heart-rate service; nothing is ever written to the band.
// Private by design: recordings stay in this browser's localStorage and never go into data.js or the public repo.
// Mount: Heart.mount(element).
window.Heart = (function () {
  const KEY = 'heart_sessions_v1', CFG = 'heart_config_v1';
  const HR_SERVICE = 0x180d, HR_MEASUREMENT = 0x2a37;
  const REST_READINGS = 6;   // resting recordings needed before Readiness shows (5 for a normal, 1 to compare)

  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };

  // ---------- maths ----------
  // HRV as RMSSD. A beat counts if it's plausible and within 25% of the local median (11 beats), and only
  // beats that were truly next to each other are compared. Too few or too many bad beats: no number.
  function hrv(rr) {
    const n = rr.length, out = { rmssd: null, total: n, used: 0, noisy: false };
    const ok = rr.map((x, i) => {
      if (x < 300 || x > 2000) return false;
      const w = rr.slice(Math.max(0, i - 5), i + 6).sort((a, b) => a - b), mid = w[w.length >> 1];
      return Math.abs(x - mid) <= 0.25 * mid;
    });
    let sum = 0, pairs = 0;
    for (let i = 0; i < n; i++) {
      if (ok[i]) out.used++;
      if (i && ok[i] && ok[i - 1]) { sum += (rr[i] - rr[i - 1]) ** 2; pairs++; }
    }
    if (n < 25 || pairs < 20) return out;
    if (out.used / n < 0.8) { out.noisy = true; return out; }
    out.rmssd = Math.sqrt(sum / pairs);
    return out;
  }
  // share of heart-rate reserve, 0 to 1
  const reserve = (hr, c) => Math.min(Math.max((hr - c.rest) / Math.max(1, c.max - c.rest), 0), 1);
  // the site's own three zones: easy under 80% of reserve, threshold 80-90%, VO2+ above
  const zoneOfHr = (hr, c) => { const p = reserve(hr, c); return p < 0.8 ? 'easy' : p < 0.9 ? 'threshold' : 'vo2'; };
  // Banister training load (TRIMP) for dt seconds
  const loadOf = (hr, c, dt) => { const p = reserve(hr, c); return dt / 60 * p * 0.64 * Math.exp(1.92 * p); };
  // 50 = your normal. Compares the latest resting HRV and heart rate with the resting recordings before it.
  function readiness(sessions) {
    const rest = sessions.filter(s => s.resting && s.hrv);
    if (rest.length < REST_READINGS) return { score: null, have: rest.length };
    const last = rest[rest.length - 1], base = rest.slice(0, -1).slice(-30);
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    const ln = base.map(s => Math.log(s.hrv)), m = mean(ln);
    const sd = Math.max(0.08, Math.sqrt(mean(ln.map(x => (x - m) ** 2))));
    const score = 50 + 20 * (Math.log(last.hrv) - m) / sd - 1.5 * (last.avg - mean(base.map(s => s.avg)));
    return { score: Math.round(Math.min(Math.max(score, 1), 100)), have: rest.length };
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
  const mmss = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  const ZONE = { easy: 'Easy', threshold: 'Threshold', vo2: 'VO2+' };

  function mount(root) {
    const cfg = Object.assign({ max: 195, rest: 42 }, read(CFG, {}));
    let rec = null, trace = [], beats = [], lastSave = 0;
    const can = !!navigator.bluetooth;
    root.innerHTML = `
      <div class="hr-top">
        <div class="hr-now"><div class="value"><span data-h="hr">—</span><small>bpm</small></div><div class="hr-zone" data-h="zone"></div></div>
        <div class="hr-stat"><div class="label">HRV</div><b data-h="hrv">—</b><i data-h="hrvnote">ms</i></div>
        <div class="hr-stat"><div class="label">Recording</div><b data-h="time">—</b><i data-h="load">load —</i></div>
        <div class="hr-stat"><div class="label">Readiness</div><b data-h="ready">—</b><i data-h="readynote"></i></div>
      </div>
      <svg class="hr-trace" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path data-h="path"/></svg>
      <div class="hr-actions">
        <button class="bj-btn primary" data-a="connect">Connect band</button>
        <button class="bj-btn" data-a="record" hidden>Record</button>
        <span class="hr-status" data-h="status" role="status"></span>
      </div>
      <div class="hr-list scroll" data-h="list"></div>
      <div class="hr-foot">
        <label>Max <input type="number" min="120" max="230" data-c="max"></label>
        <label>Resting <input type="number" min="25" max="100" data-c="rest"></label>
        <span class="hr-links"><button class="bj-link" data-a="csv">Export</button><button class="bj-link" data-a="log">Copy log</button></span>
      </div>`;
    const h = {};
    root.querySelectorAll('[data-h]').forEach(e => { h[e.dataset.h] = e; });
    const btn = a => root.querySelector(`[data-a="${a}"]`);
    const say = (t, warn) => { h.status.textContent = t; h.status.classList.toggle('warn', !!warn); };

    const band = Band({ sample, status });

    function status(mode, text) {
      const on = mode !== 'idle';
      btn('connect').textContent = on ? 'Disconnect' : 'Connect band';
      btn('connect').classList.toggle('primary', !on);
      btn('record').hidden = !on && !rec;
      root.classList.toggle('live', mode === 'live');
      say(text, mode === 'retry' || mode === 'nopulse' || (mode === 'idle' && text));
      if (mode !== 'live') { h.hr.textContent = '—'; h.zone.textContent = ''; h.hrv.textContent = '—'; h.hrvnote.textContent = 'ms'; beats = []; }
      if (rec) rec.last = 0;   // a gap isn't training time
    }

    function sample(hr, rr) {
      const now = Date.now(), z = zoneOfHr(hr, cfg);
      h.hr.textContent = hr;
      h.zone.textContent = ZONE[z]; h.zone.className = 'hr-zone ' + z;
      trace.push(hr); if (trace.length > 180) trace.shift();
      const lo = Math.min(...trace) - 5, hi = Math.max(...trace) + 5;
      if (trace.length > 1) h.path.setAttribute('d', trace.map((v, i) => `${i ? 'L' : 'M'}${(i / (trace.length - 1) * 300).toFixed(1)},${(58 - (v - lo) / (hi - lo) * 56).toFixed(1)}`).join(''));
      beats.push(...rr); if (beats.length > 120) beats.splice(0, beats.length - 120);
      const v = hrv(beats);
      h.hrv.textContent = v.rmssd ? Math.round(v.rmssd) : '—';
      h.hrvnote.textContent = v.rmssd ? 'ms' : v.noisy ? 'noisy, sit still' : `${Math.min(v.total, 25)} of 25 beats`;
      if (!rec) return;
      const dt = rec.last ? Math.min((now - rec.last) / 1000, 5) : 1;
      rec.last = now; rec.sec += dt; rec.sum += hr * dt; rec.max = Math.max(rec.max, hr); rec.load += loadOf(hr, cfg, dt); rec.zones[z] += dt;
      rec.rr.push(...rr);
      h.time.textContent = mmss(rec.sec); h.load.textContent = 'load ' + Math.round(rec.load);
      if (now - lastSave > 15000) { lastSave = now; keep(); }   // so closing the tab loses 15 s at most
    }

    // add or update the current recording in storage
    function keep() {
      if (!rec || rec.sec < 10) return false;
      const avg = rec.sum / rec.sec, resting = avg <= cfg.rest + 25;
      const v = resting ? hrv(rec.rr).rmssd : null;   // HRV only means something at rest
      const s = { id: rec.id, sec: Math.round(rec.sec), avg: Math.round(avg), max: rec.max, load: Math.round(rec.load), resting, hrv: v && Math.round(v), zones: rec.zones };
      return write(KEY, read(KEY, []).filter(x => x.id !== s.id).concat(s));
    }

    function list() {
      const all = read(KEY, []);
      h.list.innerHTML = all.length ? all.slice().reverse().map(s => {
        const d = new Date(s.id);
        return `<div class="hr-row"><span class="muted">${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
          <span>${mmss(+s.sec)}</span><span>${+s.avg} avg</span><span>${s.resting ? (s.hrv ? 'HRV ' + (+s.hrv) : 'HRV —') : +s.max + ' max'}</span><span>load ${+s.load}</span>
          <button class="bj-link" data-del="${+s.id}" aria-label="Delete recording">×</button></div>`;
      }).join('') : '<p class="hint">Recordings show here. They stay in this browser and aren’t published.</p>';
      const r = readiness(all);
      h.ready.textContent = r.score == null ? '—' : r.score;
      h.readynote.textContent = r.score == null ? `${Math.min(r.have, REST_READINGS)} of ${REST_READINGS} rest readings` : '50 is your normal';
    }

    root.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.del) {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '×'; } }, 3000); return; }
        write(KEY, read(KEY, []).filter(s => s.id !== +b.dataset.del)); list(); return;
      }
      const a = b.dataset.a;
      if (a === 'connect') { if (band.mode() === 'idle') { trace = []; band.connect(); } else { band.stop(); finish(); } }
      else if (a === 'record') { if (rec) finish(); else begin(); }
      else if (a === 'csv') {
        const rows = read(KEY, []);
        if (!rows.length) { say('No recordings yet'); return; }
        const csv = ['date,seconds,avg_hr,max_hr,hrv_ms,load,resting'].concat(rows.map(s => [new Date(s.id).toISOString(), s.sec, s.avg, s.max, s.hrv || '', s.load, s.resting].join(','))).join('\n');
        const l = document.createElement('a');
        l.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); l.download = 'heart-rate.csv'; l.click();
        setTimeout(() => URL.revokeObjectURL(l.href), 1000);
      } else if (a === 'log') {
        try { await navigator.clipboard.writeText((band.log.join('\n') || 'No connection yet') + '\nLast beats (ms): ' + beats.map(Math.round).join(' ')); b.textContent = 'Copied'; }
        catch (_) { b.textContent = 'Copy blocked'; }
        setTimeout(() => { b.textContent = 'Copy log'; }, 1500);
      }
    });
    function begin() {
      rec = { id: Date.now(), sec: 0, sum: 0, max: 0, load: 0, rr: [], last: 0, zones: { easy: 0, threshold: 0, vo2: 0 } };
      lastSave = Date.now();
      h.time.textContent = '0:00'; h.load.textContent = 'load 0';
      btn('record').textContent = 'Stop & save'; btn('record').classList.add('rec');
    }
    function finish() {
      if (!rec) return;
      const short = rec.sec < 10, ok = keep();
      rec = null;
      btn('record').textContent = 'Record'; btn('record').classList.remove('rec');
      if (band.mode() === 'idle') btn('record').hidden = true;
      say(short ? 'Under 10 seconds, not saved' : ok ? 'Saved' : 'This browser blocked saving', !short && !ok);
      list();
    }
    root.querySelectorAll('[data-c]').forEach(i => {
      i.value = cfg[i.dataset.c];
      i.addEventListener('change', () => {
        const v = +i.value, k = i.dataset.c, next = Object.assign({}, cfg, { [k]: v });
        if (v >= +i.min && v <= +i.max && next.max > next.rest + 40) { cfg[k] = v; write(CFG, cfg); } else i.value = cfg[k];
      });
    });
    addEventListener('pagehide', keep);

    if (!can) { btn('connect').hidden = true; say(/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, open this site in the free Bluefy browser to connect the band.' : 'Live heart rate needs Chrome or Edge on a computer, or Chrome on Android.'); }
    list();
  }
  return { mount, hrv, readiness, zoneOfHr };
})();
