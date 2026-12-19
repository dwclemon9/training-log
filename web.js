// ===== The timeline vine =====
// Everything sits on one big plane. Weeks are nodes on a vine that curves from the stats hub to A-10;
// each run is a leaf off its week. The camera drifts toward whichever edge the mouse is near,
// hovering a week slides the vine so that week comes to the middle, and hovering a leaf blooms its details.
// Needs app.js (data, weeks, STATS, splitsOf).
(function () {
  const viewport = document.getElementById('viewport');
  const plane = document.getElementById('plane');
  const links = document.getElementById('links');
  const bloom = document.getElementById('bloom');
  const tip = document.getElementById('tip');
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia && matchMedia('(pointer: fine)').matches;
  const NSV = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wd = d => d.toLocaleDateString('en-US', { weekday: 'short' });

  // ---------- layout (plane coordinates, px) ----------
  // The vine spirals out from the stats hub: an Archimedean spiral with 760 px between turns,
  // and one week every 560 px along it. Weeks to A-10 lie on the outer arm.
  const STEP = 560, R0 = 660, TURN = 760, MARGIN = 520;
  const spiral = [];
  {
    const b = TURN / (2 * Math.PI);
    let th = -0.35, len = 0, px = null, py = null;
    while (spiral.length < weeks.length) {
      const r = R0 + b * (th + 0.35), x = Math.cos(th) * r, y = Math.sin(th) * r;
      if (px !== null) len += Math.hypot(x - px, y - py);
      if (px === null || len >= STEP) { spiral.push([x, y]); len = 0; }
      px = x; py = y; th += 0.002;
    }
  }
  const ext = Math.max(...spiral.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)))) + MARGIN;
  const PW = 2 * ext, PH = 2 * ext, MID = ext;
  plane.style.width = PW + 'px';
  plane.style.height = PH + 'px';
  links.setAttribute('width', PW);
  links.setAttribute('height', PH);

  const nodes = [];     // every floating thing: { el, x, y, ph, amp, ... }
  function addNode(cls, x, y, html, extra = {}) {
    const el = document.createElement('div');
    el.className = 'node ' + cls;
    el.innerHTML = html;
    plane.appendChild(el);
    const n = Object.assign({ el, x, y, cx: x, cy: y, ph: Math.random() * 6.28, amp: 5 }, extra);
    el._node = n;
    nodes.push(n);
    return n;
  }
  function svg(tag, attrs, parent = links) {
    const e = document.createElementNS(NSV, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }

  // ---------- hub: the stats ----------
  const hub = addNode('hub', MID, MID, `
    <div class="disc"><b>${Math.round(STATS.total)}</b><small>miles</small><i>${STATS.runs} runs since ${short(first)}</i></div>`,
    { kind: 'hub', amp: 3, tipText: `<b>${Math.round(STATS.total)} miles</b> in ${STATS.runs} runs since ${short(first)}` });
  const sats = [
    ['This week', r1(STATS.thisWeek.total), 'mi', -95, `Week of ${short(STATS.thisWeek.start)}`],
    ['4-week avg', r1(STATS.avg), 'mi', -150, 'Last 4 full weeks'],
    ['Biggest week', r1(STATS.biggest), 'mi', 150, `Since ${short(first)}`],
    ['Workouts', STATS.workouts, '', 95, 'Threshold + VO2+ sessions'],
  ].map(([label, v, unit, ang, note]) => {
    const a = ang * Math.PI / 180, R = 190;
    const n = addNode('sat', hub.x + Math.cos(a) * R, hub.y + Math.sin(a) * R,
      `<div class="disc"><b>${v}<small>${unit}</small></b><i>${label}</i></div>`,
      { kind: 'sat', parent: hub, tipText: `<b>${label}: ${v} ${unit}</b><br>${note}` });
    n.link = svg('path', { class: 'filament sat-link' });
    return n;
  });

  // ---------- weeks on the vine ----------
  const weekNodes = weeks.map((w, i) => {
    const x = MID + spiral[i][0], y = MID + spiral[i][1];
    const future = !w.total;
    const champs = i === STATS.champsIdx;
    const now = i === thisIdx;
    const out = STATS.champsIdx - i;
    let html, cls = 'week';
    if (champs) {
      cls += ' champs';
      html = `<div class="disc"><b>${CHAMPS.short}</b><small>${STATS.daysOut >= 0 ? STATS.daysOut + ' days' : CHAMPS.when}</small></div>
        <div class="wk-label">${CHAMPS.when}</div>`;
    } else {
      const d = future ? 34 : Math.round(58 + w.total * 0.55);
      const r = d / 2 - 2, C = 2 * Math.PI * r;
      let off = 0;
      const arcs = future ? '' : TYPES.filter(t => w[t] > .05).map(t => {
        const len = C * w[t] / w.total;
        const s = `<circle cx="${d / 2}" cy="${d / 2}" r="${r}" stroke="var(--${t})" stroke-dasharray="${Math.max(0, len - 2)} ${C}" stroke-dashoffset="${-off}"/>`;
        off += len;
        return s;
      }).join('');
      if (future) cls += ' future';
      if (now) cls += ' now';
      html = `<div class="disc" style="width:${d}px;height:${d}px">
          <svg class="ring" viewBox="0 0 ${d} ${d}">${arcs}</svg>
          ${future ? '' : `<b>${r1(w.total)}</b>`}
        </div>
        <div class="wk-label">${now ? 'This week · ' : ''}${short(w.start)}${future && out > 0 ? `<br><span>${out} wk${out > 1 ? 's' : ''} to ${CHAMPS.short}</span>` : ''}</div>`;
    }
    const lines = TYPES.filter(t => w[t] > .05).map(t => `<span class="k ${t}"></span>${LABEL[t]} ${r1(w[t])} mi`).join('<br>');
    const tipText = champs
      ? `<b>${CHAMPS.name}</b><br>${CHAMPS.when} · ${STATS.daysOut} days to go`
      : `<b>Week of ${short(w.start)}</b>${w.total ? `<br>${lines}<br><b>${r1(w.total)} mi</b> · ${w.runs} runs` : ''}${out > 0 ? `<br><span class="muted">${out} week${out > 1 ? 's' : ''} to ${CHAMPS.short}</span>` : ''}`;
    return addNode(cls, x, y, html, { kind: 'week', i, amp: 6, tipText, leaves: [] });
  });

  // ---------- runs as leaves ----------
  // Mon–Thu fan out above the vine, Fri–Sun below; a double's PM leaf sits further out.
  const ANG = [-150, -112, -68, -30, 145, 90, 35];
  const leaves = RUNS.map(r => {
    const d = parse(r.date);
    const wi = weekIndex(d), w = weekNodes[wi];
    if (!w) return null;
    const day = (d.getDay() + 6) % 7;
    const double = !!r.session && RUNS.filter(o => o.date === r.date).length > 1;
    const second = double && r.session === 'PM';
    // a double splits its day's spoke: AM closer in, PM further out, each nudged to one side
    const a = (ANG[day] + (double ? (second ? 11 : -11) : 0)) * Math.PI / 180;
    const R = second ? 225 : double ? 140 : 160;
    const work = r.type === 'threshold' || r.type === 'vo2';
    const size = r.type === 'off' ? 10 : Math.round((work ? 18 : 12) + (Number(r.miles) || 0) * (work ? 1.5 : 1.3));
    const c = Math.cos(a), s = Math.sin(a);
    const lx = c * (size / 2 + 8), ly = s * (size / 2 + 8);
    const shortWork = work && r.notes ? r.notes.split(/[.,;(]| on /)[0].trim().slice(0, 24) : '';
    const html = `<div class="dot" style="width:${size}px;height:${size}px"></div>
      <div class="leaf-label" style="left:${lx}px;top:${ly}px;transform:translate(${-50 + 50 * c}%,${-50 + 50 * s}%)">
        <b>${wd(d)} ${d.getDate()}</b> ${r.miles ? r1(r.miles) : 'off'}${r.session ? ` <em>${r.session}</em>` : ''}
        ${shortWork ? `<span class="wk-name">${esc(shortWork)}</span>` : ''}
      </div>`;
    const n = addNode('leaf ' + r.type + (work ? ' work' : ''), w.x + c * R, w.y + s * R, html,
      { kind: 'leaf', run: r, parent: w, off: [c * R, s * R], amp: 7 });
    n.link = svg('path', { class: 'filament ' + r.type });
    w.leaves.push(n);
    return n;
  }).filter(Boolean);

  // ---------- content bounds: the camera and the mini-map stay within what's drawn ----------
  const PAD = 300;
  const B = {
    x0: Math.min(...nodes.map(n => n.x)) - PAD, x1: Math.max(...nodes.map(n => n.x)) + PAD,
    y0: Math.min(...nodes.map(n => n.y)) - PAD, y1: Math.max(...nodes.map(n => n.y)) + PAD,
  };

  // ---------- vine ----------
  const vinePast = svg('path', { class: 'vine past' });
  const vineGlow = svg('path', { class: 'vine glow' });
  const vineFuture = svg('path', { class: 'vine future' });
  links.insertBefore(vineGlow, links.firstChild);
  links.insertBefore(vinePast, vineGlow.nextSibling);
  links.insertBefore(vineFuture, vinePast.nextSibling);
  const chain = [hub, ...weekNodes];
  const split = thisIdx + 1;   // index in chain of this week

  function curve(pts, from, to) {
    let d = `M${pts[from].cx.toFixed(1)},${pts[from].cy.toFixed(1)}`;
    for (let i = from; i < to; i++) {
      const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
      d += `C${(p1.cx + (p2.cx - p0.cx) / 6).toFixed(1)},${(p1.cy + (p2.cy - p0.cy) / 6).toFixed(1)} ` +
        `${(p2.cx - (p3.cx - p1.cx) / 6).toFixed(1)},${(p2.cy - (p3.cy - p1.cy) / 6).toFixed(1)} ${p2.cx.toFixed(1)},${p2.cy.toFixed(1)}`;
    }
    return d;
  }
  function filament(a, b, bend) {
    const mx = (a.cx + b.cx) / 2, my = (a.cy + b.cy) / 2;
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    return `M${a.cx.toFixed(1)},${a.cy.toFixed(1)}Q${(mx - dy * bend).toFixed(1)},${(my + dx * bend).toFixed(1)} ${b.cx.toFixed(1)},${b.cy.toFixed(1)}`;
  }

  // ---------- camera ----------
  const zoom = () => (innerWidth < 700 ? 0.78 : innerWidth < 1100 ? 0.9 : 1);
  const cam = { x: hub.x, y: hub.y, tx: null, ty: null };
  let mouse = null, hoverNode = null, overUI = false, dragging = null, lastMove = 0;
  const clampCam = () => {
    const z = zoom(), hw = innerWidth / 2 / z, hh = innerHeight / 2 / z;
    const fit = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));
    cam.x = fit(cam.x, B.x0 + hw, B.x1 - hw);
    cam.y = fit(cam.y, B.y0 + hh, B.y1 - hh);
  };
  // intro: start at the hub, then glide to this week
  cam.tx = (hub.x + weekNodes[thisIdx].x) / 2 * (innerWidth < 700 ? 0 : 0.35) + weekNodes[thisIdx].x * (innerWidth < 700 ? 1 : 0.65);
  cam.ty = (hub.y + weekNodes[thisIdx].y) / 2 * (innerWidth < 700 ? 0 : 0.35) + weekNodes[thisIdx].y * (innerWidth < 700 ? 1 : 0.65);
  let introUntil = performance.now() + 2600;

  // ---------- hover focus + bloom ----------
  let closeTimer = 0, bloomFor = null;
  function focus(n) {
    plane.classList.toggle('focus', !!n);
    nodes.forEach(m => m.el.classList.remove('hot', 'kin'));
    links.querySelectorAll('.hot').forEach(p => p.classList.remove('hot'));
    if (!n) return;
    n.el.classList.add('hot');
    if (n.kind === 'leaf') { n.parent.el.classList.add('kin'); n.link.classList.add('hot'); }
    if (n.kind === 'week') n.leaves.forEach(l => { l.el.classList.add('kin'); l.link.classList.add('hot'); });
    if (n.kind === 'hub') sats.forEach(s => { s.el.classList.add('kin'); s.link.classList.add('hot'); });
    if (n.kind === 'sat') { hub.el.classList.add('kin'); n.link.classList.add('hot'); }
  }
  function openBloom(n) {
    clearTimeout(closeTimer);
    if (bloomFor === n) return;
    bloomFor = n;
    focus(n);
    if (n.kind === 'leaf') {
      const r = n.run, d = parse(r.date);
      const tags = [];
      if (r.label) tags.push(r.label);
      if (r.surface) tags.push(r.surface);
      if (r.strides) tags.push(r.strides === true ? 'strides' : `strides: ${r.strides}`);
      if (r.speed) tags.push(`speed: ${r.speed}`);
      if (r.plyo) tags.push(`plyo: ${r.plyo}`);
      if (r.lift) tags.push(r.lift === true ? 'lift' : `lift: ${r.lift}`);
      bloom.className = 'bloom ' + r.type;
      bloom.innerHTML = `
        <div class="b-head"><span class="k ${r.type}"></span>${wd(d)}, ${short(d)}${r.session ? ` · ${r.session}` : ''}</div>
        <div class="b-mi">${r.miles ? r1(r.miles) + '<small> mi</small>' : 'Off'}<span>${LABEL[r.type] || r.type}</span></div>
        ${r.notes ? `<p>${esc(r.notes)}</p>` : ''}
        ${(r.id && splitsOf(r)) || ''}
        ${tags.length ? `<div class="b-tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}`;
    } else {
      bloom.className = 'bloom small';
      bloom.innerHTML = n.tipText;
    }
    bloom.classList.add('open');
    placeBloom();
  }
  function closeBloomSoon() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      bloomFor = null;
      bloom.classList.remove('open');
      tip.style.opacity = 0;
      focus(null);
    }, 260);
  }
  function screenOf(n) {
    const z = zoom();
    return { x: (n.cx - cam.x) * z + innerWidth / 2, y: (n.cy - cam.y) * z + innerHeight / 2 };
  }
  function placeBloom() {
    if (!bloomFor) return;
    const p = screenOf(bloomFor), w = bloom.offsetWidth, h = bloom.offsetHeight;
    const gap = 34;
    let x = p.x + gap;
    if (x + w > innerWidth - 16) x = p.x - gap - w;
    x = Math.max(12, Math.min(x, innerWidth - w - 12));
    const y = Math.max(64, Math.min(p.y - h / 2, innerHeight - h - 70));
    bloom.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
  }

  plane.addEventListener('mouseover', e => {
    const el = e.target.closest('.node');
    if (!el) return;
    hoverNode = el._node;
    openBloom(hoverNode);
    // hovering a week slides the vine so that week comes to the middle
    if (hoverNode.kind === 'week' && !dragging) { cam.tx = hoverNode.x; cam.ty = hoverNode.y; }
  });
  plane.addEventListener('mouseout', e => {
    const el = e.target.closest('.node');
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    hoverNode = null;
    closeBloomSoon();
  });
  bloom.addEventListener('mouseenter', () => { overUI = true; clearTimeout(closeTimer); });
  bloom.addEventListener('mouseleave', () => { overUI = false; closeBloomSoon(); });
  // the split chips inside a bloom keep their own small tooltip
  bloom.addEventListener('mousemove', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.style.opacity = 0; return; }
    tip.innerHTML = t.dataset.tip;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 10) + 'px';
    tip.style.top = (e.clientY + 14) + 'px';
    tip.style.opacity = 1;
  });
  // touch: tap a node to open it, tap empty water to close
  plane.addEventListener('click', e => {
    const el = e.target.closest('.node');
    if (el) { openBloom(el._node); if (!fine) e.stopPropagation(); }
  });
  viewport.addEventListener('click', e => { if (!fine && !e.target.closest('.node')) closeBloomSoon(); });

  // ---------- pointer: edge drift, drag on touch ----------
  addEventListener('mousemove', e => { mouse = { x: e.clientX, y: e.clientY }; lastMove = performance.now(); document.body.classList.add('moved'); });
  document.addEventListener('mouseleave', () => { mouse = null; });
  viewport.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    dragging = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
    cam.tx = cam.ty = null; introUntil = 0;
  });
  addEventListener('pointermove', e => {
    if (!dragging) return;
    const z = zoom(), dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) dragging.moved = true;
    cam.x = dragging.cx - dx / z;
    cam.y = dragging.cy - dy / z;
    document.body.classList.add('moved');
  });
  addEventListener('pointerup', () => { dragging = null; });
  addEventListener('pointercancel', () => { dragging = null; });
  // wheel and trackpad travel along the vine too
  addEventListener('wheel', e => {
    if (e.target.closest('.bloom')) return;
    e.preventDefault();
    cam.tx = cam.ty = null; introUntil = 0;
    cam.x += (e.shiftKey ? e.deltaY : e.deltaX) / zoom();
    cam.y += (e.shiftKey ? 0 : e.deltaY) / zoom();
    document.body.classList.add('moved');
  }, { passive: false });
  addEventListener('keydown', e => {
    const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!k) return;
    e.preventDefault();
    cam.tx = cam.x + k[0] * 400; cam.ty = cam.y + k[1] * 400;
  });

  // ---------- mini-map: the whole spiral in a corner; hover it to travel there ----------
  const mini = document.getElementById('mini');
  const MS = 150, MSC = Math.max(B.x1 - B.x0, B.y1 - B.y0) / MS;
  const OX = (MS - (B.x1 - B.x0) / MSC) / 2, OY = (MS - (B.y1 - B.y0) / MSC) / 2;
  const mx = x => (OX + (x - B.x0) / MSC).toFixed(1), my = y => (OY + (y - B.y0) / MSC).toFixed(1);
  const ms = v => (v / MSC).toFixed(1);
  const miniPts = [hub, ...weekNodes].map(n => `${mx(n.x)},${my(n.y)}`);
  mini.innerHTML = `<svg viewBox="0 0 ${MS} ${MS}" width="${MS}" height="${MS}">
      <polyline class="m-past" points="${miniPts.slice(0, thisIdx + 2).join(' ')}"/>
      <polyline class="m-future" points="${miniPts.slice(thisIdx + 1).join(' ')}"/>
      <circle class="m-hub" cx="${mx(hub.x)}" cy="${my(hub.y)}" r="4"/>
      ${weekNodes.map((w, i) => `<circle class="${i === STATS.champsIdx ? 'm-champs' : i === thisIdx ? 'm-now' : i < thisIdx ? 'm-week' : 'm-fut'}" cx="${mx(w.x)}" cy="${my(w.y)}" r="${i === STATS.champsIdx ? 4 : i === thisIdx ? 3.5 : 2.2}"/>`).join('')}
      <rect class="m-view" rx="3"/>
    </svg>`;
  const miniView = mini.querySelector('.m-view');
  const miniTo = e => {
    const b = mini.querySelector('svg').getBoundingClientRect();
    cam.tx = B.x0 + ((e.clientX - b.left) / b.width * MS - OX) * MSC;
    cam.ty = B.y0 + ((e.clientY - b.top) / b.height * MS - OY) * MSC;
    introUntil = 0;
  };
  mini.addEventListener('mousemove', miniTo);
  mini.addEventListener('click', miniTo);
  mini.addEventListener('mouseenter', () => { overUI = true; });
  mini.addEventListener('mouseleave', () => { overUI = false; });

  // legend: hover a type to light up every run of that type
  document.querySelectorAll('#legend [data-t]').forEach(b => {
    b.addEventListener('mouseenter', () => { overUI = true; plane.classList.add('focus'); leaves.forEach(l => l.el.classList.toggle('hot', l.run.type === b.dataset.t)); });
    b.addEventListener('mouseleave', () => { overUI = false; plane.classList.remove('focus'); leaves.forEach(l => l.el.classList.remove('hot')); });
  });

  // ---------- frame loop ----------
  // 360° drift: the view moves toward wherever the pointer is, in any direction.
  // Inside the calm circle in the middle nothing moves; past it the speed builds toward the edges and corners.
  const CALM = 0.42, MAXV = 13;
  function driftVec(p) {
    const dx = (p.x - innerWidth / 2) / (innerWidth / 2), dy = (p.y - innerHeight / 2) / (innerHeight / 2);
    const m = Math.min(Math.hypot(dx, dy), 1.15);
    if (m <= CALM) return { x: 0, y: 0, m: 0 };
    const k = Math.pow((m - CALM) / (1.15 - CALM), 1.6) / m;
    return { x: dx * k, y: dy * k, m: (m - CALM) / (1.15 - CALM) };
  }
  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(now - lastT, 50) / 16.7;
    lastT = now;
    const t = now / 1000;
    const z = zoom();

    // camera
    if (introUntil && now >= introUntil) introUntil = 0;
    const dv = fine && mouse ? driftVec(mouse) : { x: 0, y: 0, m: 0 };
    const vx = dv.x, vy = dv.y;
    // hovering something holds the camera still, except out near the edges, where drifting wins
    const deep = dv.m > 0.55;
    const resting = (hoverNode && !deep) || overUI || dragging;
    if (fine && mouse && !resting && now >= introUntil) {
      if (vx || vy) {
        cam.tx = cam.ty = null;
        cam.x += vx * MAXV * dt / z;
        cam.y += vy * MAXV * dt / z;
      }
    }
    if (cam.tx != null) {
      const k = now < introUntil ? 0.022 : 0.07;
      cam.x += (cam.tx - cam.x) * Math.min(1, k * dt);
      if (Math.abs(cam.tx - cam.x) < 0.5) cam.tx = null;
    }
    if (cam.ty != null) {
      cam.y += (cam.ty - cam.y) * Math.min(1, 0.06 * dt);
      if (Math.abs(cam.ty - cam.y) < 0.5) cam.ty = null;
    }
    clampCam();
    // a little parallax: the plane leans away from the mouse
    const px = mouse && fine ? (mouse.x / innerWidth - 0.5) * -14 : 0;
    const py = mouse && fine ? (mouse.y / innerHeight - 0.5) * -10 : 0;
    plane.style.transform = `translate(${(innerWidth / 2 - cam.x * z + px).toFixed(1)}px,${(innerHeight / 2 - cam.y * z + py).toFixed(1)}px) scale(${z})`;
    document.documentElement.style.setProperty('--mx', (px / 14).toFixed(3));
    document.documentElement.style.setProperty('--my', (py / 10).toFixed(3));

    // nodes sway like they're under water
    for (const n of nodes) {
      let bx = n.x, by = n.y;
      if (n.parent && n.off) { bx = n.parent.cx + n.off[0]; by = n.parent.cy + n.off[1]; }
      const a = still ? 0 : n.amp;
      n.cx = bx + Math.cos(t * 0.45 + n.ph) * a;
      n.cy = by + Math.sin(t * 0.6 + n.ph * 1.3) * a;
      n.el.style.transform = `translate(${n.cx.toFixed(1)}px,${n.cy.toFixed(1)}px)`;
    }
    vinePast.setAttribute('d', curve(chain, 0, split));
    vineGlow.setAttribute('d', vinePast.getAttribute('d'));
    vineFuture.setAttribute('d', curve(chain, split, chain.length - 1));
    sats.forEach(s => s.link.setAttribute('d', filament(hub, s, 0.12)));
    leaves.forEach((l, i) => l.link.setAttribute('d', filament(l.parent, l, (i % 2 ? 0.18 : -0.18))));

    placeBloom();
    // mini-map view box
    const vw = innerWidth / z, vh = innerHeight / z;
    miniView.setAttribute('x', mx(cam.x - vw / 2)); miniView.setAttribute('y', my(cam.y - vh / 2));
    miniView.setAttribute('width', ms(vw)); miniView.setAttribute('height', ms(vh));
    // compass: shows which way you're drifting
    const moving = resting ? 0 : dv.m;
    compass.style.opacity = moving ? Math.min(1, 0.25 + moving) : 0;
    if (mouse) compass.style.transform = `translate(${mouse.x}px,${mouse.y}px) rotate(${Math.atan2(vy, vx)}rad)`;
    raf = requestAnimationFrame(frame);
  }
  const compass = document.getElementById('compass');
  let raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });

  const hint = document.getElementById('hint');
  if (hint && !fine) hint.textContent = 'Drag any direction to travel · tap anything to open it';
})();
