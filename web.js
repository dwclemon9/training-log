// ===== The tile field =====
// Glass tiles float on a navy field around the weekly mileage chart, loosely placed and gently drifting,
// joined to the chart by thin threads. On a computer the camera drifts toward wherever the mouse points
// (360°, with a calm circle in the middle) and the corner mini-map travels on hover. On a phone the tiles stack.
// Needs app.js (data, weeks, STATS, splitsOf), blackjack.js, heart.js and lab.js.
(function () {
  const plane = document.getElementById('plane');
  const links = document.getElementById('links');
  const tip = document.getElementById('tip');
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia && matchMedia('(pointer: fine)').matches;
  const NSV = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(NSV, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const stackMode = () => innerWidth < 760;

  // ---------- tiles: id, centre (x, y) around the chart at 0,0, size, tilt ----------
  // Loosely after Daniel's sketch: blackjack top-left, calendar top-right, run log big at bottom-right,
  // stat tiles filling the gaps, the A-10 countdown above the chart.
  const TILES = [
    { id: 'chart',  x: 0,    y: 0,    w: 800, h: 470, rot: -0.6, title: 'Weekly mileage' },
    { id: 'jack',   x: -880, y: -520, w: 660, h: 540, rot: -2.2, title: 'Blackjack' },
    { id: 'champs', x: -40,  y: -440, w: 280, h: 170, rot: 1.4 },
    { id: 'cal',    x: 690,  y: -500, w: 440, h: 400, rot: 2.0, title: 'Every day' },
    { id: 'week',   x: -690, y: 10,   w: 270, h: 175, rot: 1.8 },
    { id: 'avg',    x: -740, y: 245,  w: 260, h: 170, rot: -1.5 },
    { id: 'log',    x: 820,  y: 430,  w: 560, h: 700, rot: 1.1, title: 'Run log' },
    { id: 'big',    x: -330, y: 420,  w: 270, h: 175, rot: 2.4 },
    { id: 'total',  x: 0,    y: 455,  w: 270, h: 175, rot: -1.9 },
    { id: 'work',   x: 330,  y: 410,  w: 240, h: 165, rot: 1.0 },
    { id: 'heart',  x: -810, y: 630,  w: 620, h: 470, rot: 1.2, title: 'Recovery' },
    { id: 'lab',    x: 10,   y: 790,  w: 900, h: 430, rot: -0.8, title: 'Body & training' },
  ];
  const T = {};
  TILES.forEach((t, i) => {
    const e = document.createElement('section');
    e.className = 'tile t-' + t.id;
    e.style.width = t.w + 'px';
    e.style.height = t.h + 'px';
    // a slightly different curve on every corner keeps them from looking machine-cut
    const rr = [0, 1, 2, 3].map(k => 22 + ((i * 7 + k * 11) % 5) * 5 + 'px');
    e.style.borderRadius = rr.join(' ');
    e.innerHTML = t.title ? `<h2>${t.title}</h2><div class="tile-body"></div>` : '<div class="tile-body"></div>';
    plane.appendChild(e);
    Object.assign(t, { el: e, body: e.querySelector('.tile-body'), ph: i * 1.7, cx: t.x, cy: t.y });
    T[t.id] = t;
  });

  // ---------- stat tiles ----------
  const stat = (id, label, v, unit, note) => {
    T[id].body.innerHTML = `<div class="label">${label}</div><div class="value">${v}<small>${unit}</small></div><div class="note">${note}</div>`;
  };
  stat('week', 'This week', r1(STATS.thisWeek.total), 'mi', `Week of ${short(STATS.thisWeek.start)}`);
  stat('avg', '4-week average', r1(STATS.avg), 'mi', 'Last 4 full weeks');
  stat('big', 'Biggest week', r1(STATS.biggest), 'mi', `Since ${short(first)}`);
  stat('total', 'Total', Math.round(STATS.total), 'mi', `${STATS.runs} runs`);
  stat('work', 'Workouts', STATS.workouts, '', 'Threshold + VO2+');
  stat('champs', `${CHAMPS.short} Championships`, STATS.daysOut >= 0 ? STATS.daysOut : '—', STATS.daysOut >= 0 ? 'days' : '', CHAMPS.when);

  // ---------- weekly mileage chart ----------
  function drawWeekly() {
    const box = T.chart.body;
    box.innerHTML = `<div class="legend"><span><i class="k easy"></i>Easy</span><span><i class="k threshold"></i>Threshold</span><span><i class="k vo2"></i>VO2+</span></div>`;
    const W = Math.max(box.clientWidth, 300), H = Math.max(box.clientHeight - 30, 220), m = { t: 24, r: 8, b: 26, l: 30 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, box);
    const max = Math.ceil(Math.max(...weeks.map(w => w.total), 10) / 20) * 20;
    const y = v => H - m.b - (v / max) * (H - m.t - m.b);
    const band = (W - m.l - m.r) / weeks.length;
    const bw = Math.min(40, band * 0.62);
    const labelEvery = Math.ceil(46 / band);
    const ci = STATS.champsIdx;
    if (ci >= 0 && ci < weeks.length) {
      el('rect', { x: m.l + band * ci, y: m.t - 18, width: band, height: H - m.b - m.t + 18, class: 'champs-band' }, svg);
      el('text', { x: m.l + band * ci + band / 2, y: m.t - 6, 'text-anchor': 'middle', class: 'champs-label' }, svg).textContent = CHAMPS.short;
    }
    const g = el('g', { class: 'axis' }, svg);
    for (let v = 0; v <= max; v += 20) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g);
      el('text', { x: m.l - 7, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = v;
    }
    weeks.forEach((w, i) => {
      const x = m.l + band * i + (band - bw) / 2;
      const out = ci - i;
      const lines = TYPES.filter(t => w[t] > .05).map(t => `${LABEL[t]}: ${r1(w[t])} mi`).join('<br>');
      const head = `<b>Week of ${short(w.start)}</b>`;
      const toGo = out > 0 ? `<br><span class="muted">${out} week${out > 1 ? 's' : ''} to ${CHAMPS.short}</span>` : '';
      if (!w.total) el('rect', { x, width: bw, y: m.t, height: H - m.b - m.t, fill: 'transparent', 'data-tip': head + toGo }, svg);
      let base = 0;
      TYPES.forEach(t => {
        if (w[t] <= .05) return;
        el('rect', {
          x, width: bw, y: y(base + w[t]), height: Math.max(0, y(base) - y(base + w[t]) - (base ? 1.5 : 0)),
          rx: 3, class: 'bar ' + t, 'data-tip': `${head}<br>${lines}<br>Total: ${r1(w.total)} mi${toGo}`,
        }, svg);
        base += w[t];
      });
      if (w.total && band >= 30) el('text', { x: x + bw / 2, y: y(w.total) - 6, 'text-anchor': 'middle', class: 'bar-total' }, svg).textContent = r1(w.total);
      if ((ci - i) % labelEvery === 0) {
        el('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-x' + (i === thisIdx ? ' now' : '') }, svg).textContent = short(w.start);
      }
    });
  }

  // ---------- calendar ----------
  (function drawCalendar() {
    const byDay = {};
    RUNS.forEach(r => {
      const d = byDay[r.date] || (byDay[r.date] = { miles: 0, types: new Set(), notes: [] });
      d.miles += Number(r.miles) || 0;
      d.types.add(r.type);
      if (r.notes) d.notes.push(esc(r.notes));
    });
    const maxDay = Math.max(...Object.values(byDay).map(d => d.miles));
    const cal = document.createElement('div');
    cal.className = 'cal';
    cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow' }));
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(d => cal.appendChild(Object.assign(document.createElement('div'), { className: 'dow', textContent: d })));
    dataWeeks.forEach(w => {
      cal.appendChild(Object.assign(document.createElement('div'), { className: 'wk', textContent: short(w.start) }));
      for (let i = 0; i < 7; i++) {
        const date = iso(addDays(w.start, i)), d = byDay[date];
        const cell = document.createElement('div');
        cell.className = 'day';
        if (d && d.miles > 0) {
          const a = 0.2 + 0.8 * (d.miles / maxDay);
          cell.style.background = `rgba(79,184,255,${a})`;
          cell.style.boxShadow = `0 0 ${Math.round(10 * a)}px rgba(79,184,255,${a * .5})`;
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
    T.cal.body.appendChild(cal);
    T.cal.body.insertAdjacentHTML('beforeend', '<p class="hint">Brighter = more miles · ring = workout</p>');
  })();

  // ---------- run log ----------
  let filter = 'all';
  T.log.el.querySelector('h2').insertAdjacentHTML('afterend', `<div class="filters">
      <button data-f="all" class="on">All</button><button data-f="easy">Easy</button>
      <button data-f="threshold">Threshold</button><button data-f="vo2">VO2+</button></div>`);
  T.log.body.classList.add('scroll');
  function drawLog() {
    const box = T.log.body;
    box.innerHTML = '';
    RUNS.slice().reverse().filter(r => filter === 'all' || r.type === filter).forEach(r => {
      const d = parse(r.date);
      const row = document.createElement('div');
      row.className = `row ${r.type}`;
      const tags = [r.label || LABEL[r.type] || r.type];
      if (r.session) tags.push(r.session);
      if (r.surface) tags.push(r.surface);
      if (r.strides) tags.push(r.strides === true ? 'strides' : `strides: ${r.strides}`);
      if (r.speed) tags.push(`speed: ${r.speed}`);
      if (r.plyo) tags.push(`plyo: ${r.plyo}`);
      if (r.lift) tags.push(r.lift === true ? 'lift' : `lift: ${r.lift}`);
      row.innerHTML = `<div class="date"><b>${d.toLocaleDateString('en-US', { weekday: 'short' })}</b>${short(d)}</div>
        <div class="mi">${r.miles || '—'}<small>${r.miles ? ' mi' : ''}</small></div><div class="body"></div>`;
      const body = row.querySelector('.body');
      if (r.notes) body.appendChild(Object.assign(document.createElement('div'), { textContent: r.notes }));
      const sp = r.id && splitsOf(r);
      if (sp) body.insertAdjacentHTML('beforeend', sp);
      tags.forEach(t => body.appendChild(Object.assign(document.createElement('span'), { className: 'tag', textContent: t })));
      box.appendChild(row);
    });
  }
  T.log.el.querySelector('.filters').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    filter = b.dataset.f;
    T.log.el.querySelectorAll('.filters button').forEach(x => x.classList.toggle('on', x === b));
    drawLog();
  });
  drawLog();

  // ---------- blackjack ----------
  Blackjack.mount(T.jack.body);

  // ---------- recovery (WHOOP over Bluetooth) ----------
  Heart.mount(T.heart.body);
  Lab.mount(T.lab.body);

  // ---------- tooltip for bars, calendar days and splits ----------
  document.addEventListener('mousemove', e => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { tip.style.opacity = 0; return; }
    tip.innerHTML = t.dataset.tip;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 10) + 'px';
    tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 10) + 'px';
    tip.style.opacity = 1;
  });

  // ---------- layout: field (computer) or stack (phone) ----------
  const B = {
    x0: Math.min(...TILES.map(t => t.x - t.w / 2)) - 220, x1: Math.max(...TILES.map(t => t.x + t.w / 2)) + 220,
    y0: Math.min(...TILES.map(t => t.y - t.h / 2)) - 200, y1: Math.max(...TILES.map(t => t.y + t.h / 2)) + 200,
  };
  const threads = TILES.filter(t => t.id !== 'chart').map(() => el('path', { class: 'thread' }, links));
  let stacked = null;
  function layout() {
    const s = stackMode();
    if (!s) zt = focused ? focusZoom(focused) : viewZoom();
    if (s === stacked) { drawWeekly(); return; }
    stacked = s;
    document.body.classList.toggle('stack', s);
    if (s) {
      // phone: one column in reading order
      ['heart', 'lab', 'champs', 'chart', 'week', 'avg', 'big', 'total', 'work', 'cal', 'log', 'jack'].forEach(id => {
        const t = T[id];
        t.el.style.transform = '';
        t.el.style.width = ''; t.el.style.height = '';
        plane.appendChild(t.el);
      });
      plane.style.transform = '';
    } else {
      TILES.forEach(t => { t.el.style.width = t.w + 'px'; t.el.style.height = t.h + 'px'; });
    }
    drawWeekly();
  }

  // ---------- camera ----------
  // Base zoom makes the mileage chart fill most of the screen; resting on a tile zooms in further to focus it.
  const baseZoom = () => Math.min(Math.max(Math.min(innerWidth * 0.8 / T.chart.w, innerHeight * 0.78 / T.chart.h), 0.6), 2.4);
  const focusZoom = t => Math.min(innerWidth * 0.8 / t.w, innerHeight * 0.78 / t.h, 3);
  // uz is your own zoom (Ctrl + scroll wheel, or + and -), on top of the base zoom
  let uz = 1, zc = baseZoom(), zt = zc, zEase = 0.09, anchor = null, zoomedAt = 0;
  const zoom = () => zc;
  const viewZoom = () => Math.min(Math.max(baseZoom() * uz, 0.3), 4);
  const vel = { x: 0, y: 0 };   // drift keeps a little momentum so it glides in and out
  const cam = { x: 0, y: 0, tx: null, ty: null };
  let mouse = null, overTile = null, overUI = false, focused = null, dwell = 0, lastMoveAt = 0, speed = 0;
  function setFocus(t) {
    if (focused === t) return;
    if (focused) focused.el.classList.remove('focused');
    focused = t;
    document.body.classList.toggle('focusing', !!t);
    if (t) { t.el.classList.add('focused'); zt = focusZoom(t); cam.tx = t.x; cam.ty = t.y; }
    else zt = viewZoom();
    zEase = 0.09; anchor = null;
  }
  // zoom in or out around a point on screen (the pointer), keeping that spot under it
  function zoomBy(f, at) {
    if (focused) { focused.el.classList.remove('focused'); focused = null; document.body.classList.remove('focusing'); uz = zc / baseZoom(); }
    uz = Math.min(Math.max(uz * f, 0.3 / baseZoom()), 4 / baseZoom());
    zt = viewZoom(); zEase = 0.22; zoomedAt = performance.now();
    anchor = at || { x: innerWidth / 2, y: innerHeight / 2 };
    cam.tx = cam.ty = null;
  }
  function clampCam() {
    const z = zoom(), hw = innerWidth / 2 / z, hh = innerHeight / 2 / z;
    const fit = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));
    cam.x = fit(cam.x, B.x0 + hw, B.x1 - hw);
    cam.y = fit(cam.y, B.y0 + hh, B.y1 - hh);
  }
  addEventListener('mousemove', e => {
    const now = performance.now();
    if (mouse) speed = speed * 0.8 + Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) / Math.max(now - lastMoveAt, 1) * 0.2;
    lastMoveAt = now;
    mouse = { x: e.clientX, y: e.clientY };
    const te = e.target.closest && e.target.closest('.tile');
    if (te !== overTile) { overTile = te; dwell = now; }
    // leaving the focused tile lets go of the focus
    if (focused && te !== focused.el) setFocus(null);
    // light follows the pointer across the tile
    if (te) {
      const r = te.getBoundingClientRect();
      te.style.setProperty('--gx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      te.style.setProperty('--gy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    }
    document.body.classList.add('moved');
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') setFocus(null); });
  document.addEventListener('mouseleave', () => { mouse = null; });
  // wheel: scrolls the run log when over it, otherwise travels
  addEventListener('wheel', e => {
    if (stacked) return;
    const sc = e.target.closest && e.target.closest('.scroll');
    if (sc && sc.scrollHeight > sc.clientHeight + 1) {
      const up = e.deltaY < 0;
      if ((up && sc.scrollTop > 0) || (!up && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1)) return;
    }
    e.preventDefault();
    // Ctrl (or ⌘, or a trackpad pinch) + wheel zooms toward the pointer
    if (e.ctrlKey || e.metaKey) {
      const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomBy(Math.exp(-Math.max(Math.min(d, 120), -120) * 0.0035), { x: e.clientX, y: e.clientY });
      return;
    }
    cam.tx = cam.ty = null;
    const k = (e.deltaMode === 1 ? 33 : 1) * 1.6 / zoom();
    cam.x += (e.shiftKey ? e.deltaY : e.deltaX) * k;
    cam.y += (e.shiftKey ? 0 : e.deltaY) * k;
  }, { passive: false });
  addEventListener('keydown', e => {
    if (stacked || e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(1.25); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(0.8); return; }
    if (e.key === '0') { e.preventDefault(); zoomBy(1 / uz); return; }
    const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!k || stacked) return;
    e.preventDefault();
    cam.tx = cam.x + k[0] * 420; cam.ty = cam.y + k[1] * 360;
  });
  // touch on a tablet in field mode: drag to travel
  let drag = null;
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !stacked && !e.target.closest('.scroll, button')) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; });
  addEventListener('pointermove', e => { if (drag) { cam.x = drag.cx - (e.clientX - drag.x) / zoom(); cam.y = drag.cy - (e.clientY - drag.y) / zoom(); } });
  addEventListener('pointerup', () => { drag = null; });

  // 360° drift: the calm circle in the middle doesn't move; past it, speed builds toward the edges and corners.
  // Over a tile the calm circle is wider, so you can read and click without sliding away.
  const MAXV = 26;
  function driftVec(p, calm) {
    const dx = (p.x - innerWidth / 2) / (innerWidth / 2), dy = (p.y - innerHeight / 2) / (innerHeight / 2);
    const m = Math.min(Math.hypot(dx, dy), 1.15);
    if (m <= calm) return { x: 0, y: 0, m: 0 };
    const k = Math.pow((m - calm) / (1.15 - calm), 1.35) / m;
    return { x: dx * k, y: dy * k, m: (m - calm) / (1.15 - calm) };
  }

  // lay out now that the camera exists
  layout();
  let rsz;
  addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(layout, 150); });

  // ---------- mini-map ----------
  const mini = document.getElementById('mini');
  const MW = 170, MSC = (B.x1 - B.x0) / MW, MH = (B.y1 - B.y0) / MSC;
  const mx = x => ((x - B.x0) / MSC).toFixed(1), my = y => ((y - B.y0) / MSC).toFixed(1), ms = v => (v / MSC).toFixed(1);
  mini.innerHTML = `<svg viewBox="0 0 ${MW} ${MH.toFixed(0)}" width="${MW}" height="${MH.toFixed(0)}">
    ${TILES.map(t => `<rect class="m-tile m-${t.id}" x="${mx(t.x - t.w / 2)}" y="${my(t.y - t.h / 2)}" width="${ms(t.w)}" height="${ms(t.h)}" rx="3"/>`).join('')}
    <rect class="m-view" rx="3"/></svg>`;
  const miniView = mini.querySelector('.m-view');
  const miniTo = e => {
    const b = mini.querySelector('svg').getBoundingClientRect();
    cam.tx = B.x0 + (e.clientX - b.left) / b.width * (B.x1 - B.x0);
    cam.ty = B.y0 + (e.clientY - b.top) / b.height * (B.y1 - B.y0);
  };
  mini.addEventListener('mousemove', miniTo);
  mini.addEventListener('click', miniTo);
  mini.addEventListener('mouseenter', () => { overUI = true; });
  mini.addEventListener('mouseleave', () => { overUI = false; });
  const compass = document.getElementById('compass');

  // ---------- frame loop ----------
  let lastT = performance.now(), raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (stacked) return;
    const dt = Math.min(now - lastT, 50) / 16.7;
    lastT = now;
    const t = now / 1000, z = zoom();

    // rest on a tile for a moment (pointer slow) and it comes forward
    if (fine && overTile && !focused && !overUI && uz < 1.05 && now - zoomedAt > 1500 && now - dwell > 550 && speed < 0.25) {
      const t0 = TILES.find(x => x.el === overTile);
      // focus when it would change something: a different zoom, or the tile sits off-centre
      const sx = t0 ? (t0.x - cam.x) * zc : 0, sy = t0 ? (t0.y - cam.y) * zc : 0;
      if (t0 && (Math.abs(focusZoom(t0) / zc - 1) > 0.06 || Math.abs(sx) > innerWidth * 0.12 || Math.abs(sy) > innerHeight * 0.12)) setFocus(t0);
    }
    const zPrev = zc;
    zc += (zt - zc) * Math.min(1, zEase * dt);
    if (Math.abs(zt - zc) < 0.0005) zc = zt;
    if (anchor) {
      // keep the point under the pointer still while zooming
      const ax = anchor.x - innerWidth / 2, ay = anchor.y - innerHeight / 2;
      cam.x += ax / zPrev - ax / zc; cam.y += ay / zPrev - ay / zc;
      if (zc === zt) anchor = null;
    }
    speed *= Math.pow(0.9, dt);   // pointer speed fades while it rests
    const dv = fine && mouse && !overUI && !focused && !anchor ? driftVec(mouse, overTile ? 0.62 : 0.3) : { x: 0, y: 0, m: 0 };
    // velocity eases toward where the pointer says, so the view glides rather than snaps
    const ease = Math.min(1, (dv.m ? 0.1 : 0.07) * dt);
    vel.x += (dv.x * MAXV / z - vel.x) * ease;
    vel.y += (dv.y * MAXV / z - vel.y) * ease;
    if (dv.m) cam.tx = cam.ty = null;
    if (Math.abs(vel.x) + Math.abs(vel.y) > 0.01) { cam.x += vel.x * dt; cam.y += vel.y * dt; }
    if (cam.tx != null) { cam.x += (cam.tx - cam.x) * Math.min(1, 0.12 * dt); if (Math.abs(cam.tx - cam.x) < .5) cam.tx = null; }
    if (cam.ty != null) { cam.y += (cam.ty - cam.y) * Math.min(1, 0.12 * dt); if (Math.abs(cam.ty - cam.y) < .5) cam.ty = null; }
    clampCam();
    const px = mouse && fine ? (mouse.x / innerWidth - 0.5) * -12 : 0, py = mouse && fine ? (mouse.y / innerHeight - 0.5) * -9 : 0;
    plane.style.transform = `translate(${(innerWidth / 2 - cam.x * z + px).toFixed(1)}px,${(innerHeight / 2 - cam.y * z + py).toFixed(1)}px) scale(${z})`;
    document.documentElement.style.setProperty('--mx', (px / 12).toFixed(3));
    document.documentElement.style.setProperty('--my', (py / 9).toFixed(3));

    // tiles bob like they're floating; a hovered tile settles flat
    for (const tl of TILES) {
      const hot = overTile === tl.el;
      // floating tiles bob; the one under the pointer settles so it's easy to read and click
      tl.amp = tl.amp == null ? 6 : tl.amp + ((hot || still ? 0 : 6) - tl.amp) * Math.min(1, 0.08 * dt);
      const a = tl.amp;
      tl.cx = tl.x + Math.cos(t * 0.35 + tl.ph) * a;
      tl.cy = tl.y + Math.sin(t * 0.5 + tl.ph * 1.3) * a;
      const r = hot ? 0 : tl.rot + (still ? 0 : Math.sin(t * 0.3 + tl.ph) * 0.4);
      // the hovered tile leans toward the pointer
      tl.tx = tl.tx || 0; tl.ty = tl.ty || 0;
      let wantX = 0, wantY = 0;
      if (hot && mouse && !still) {
        const rc = tl.el.getBoundingClientRect();
        wantY = ((mouse.x - rc.left) / rc.width - 0.5) * (focused === tl ? 3 : 7);
        wantX = -((mouse.y - rc.top) / rc.height - 0.5) * (focused === tl ? 3 : 7);
      }
      tl.tx += (wantX - tl.tx) * Math.min(1, 0.12 * dt);
      tl.ty += (wantY - tl.ty) * Math.min(1, 0.12 * dt);
      // a focused tile sits flat (2D only), so the browser draws its text and cards at full sharpness
      tl.el.style.transform = focused === tl && zc === zt
        ? `translate(${Math.round(tl.cx - tl.w / 2)}px,${Math.round(tl.cy - tl.h / 2)}px)`
        : `translate(${(tl.cx - tl.w / 2).toFixed(1)}px,${(tl.cy - tl.h / 2).toFixed(1)}px) perspective(1400px) rotate(${r.toFixed(2)}deg) rotateX(${tl.tx.toFixed(2)}deg) rotateY(${tl.ty.toFixed(2)}deg)${hot ? ' scale(1.02)' : ''}`;
    }
    // threads from the chart to every tile
    const c = T.chart;
    TILES.filter(t => t.id !== 'chart').forEach((tl, i) => {
      const ang = Math.atan2(tl.cy - c.cy, tl.cx - c.cx);
      const sx = c.cx + Math.cos(ang) * Math.min(c.w / 2, Math.abs((c.h / 2) / (Math.sin(ang) || 1e-6))) * 0.98;
      const sy = c.cy + Math.sin(ang) * Math.min(c.h / 2, Math.abs((c.w / 2) / (Math.cos(ang) || 1e-6))) * 0.98;
      const ex = tl.cx - Math.cos(ang) * Math.min(tl.w / 2, Math.abs((tl.h / 2) / (Math.sin(ang) || 1e-6))) * 0.98;
      const ey = tl.cy - Math.sin(ang) * Math.min(tl.h / 2, Math.abs((tl.w / 2) / (Math.cos(ang) || 1e-6))) * 0.98;
      const bend = (i % 2 ? 0.22 : -0.22) + (still ? 0 : Math.sin(t * 0.6 + i) * 0.05);
      const qx = (sx + ex) / 2 - (ey - sy) * bend, qy = (sy + ey) / 2 + (ex - sx) * bend;
      threads[i].setAttribute('d', `M${sx.toFixed(1)},${sy.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
      threads[i].classList.toggle('hot', overTile === tl.el || overTile === c.el);
    });

    const vw = innerWidth / z, vh = innerHeight / z;
    miniView.setAttribute('x', mx(cam.x - vw / 2)); miniView.setAttribute('y', my(cam.y - vh / 2));
    miniView.setAttribute('width', ms(vw)); miniView.setAttribute('height', ms(vh));
    compass.style.opacity = dv.m ? Math.min(1, 0.25 + dv.m) : 0;
    if (mouse) compass.style.transform = `translate(${mouse.x}px,${mouse.y}px) rotate(${Math.atan2(dv.y, dv.x)}rad)`;
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });
})();
