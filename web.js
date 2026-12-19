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
  const STEP = 560, X0 = 800, MID = 720, AMP = 80, PH = 1440;
  const PW = X0 + (weeks.length - 1) * STEP + 460;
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
  const hub = addNode('hub', 300, MID, `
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
    const x = X0 + i * STEP, y = MID + AMP * Math.sin(i * 0.82 + 0.6);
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
  const cam = { x: hub.x + 260, y: MID, tx: null, ty: null };
  let mouse = null, hoverNode = null, overUI = false, dragging = null, lastMove = 0;
  const clampCam = () => {
    const z = zoom(), hw = innerWidth / 2 / z, hh = innerHeight / 2 / z;
    cam.x = Math.min(Math.max(cam.x, Math.min(hw - 40, PW / 2)), Math.max(PW - hw + 40, PW / 2));
    cam.y = Math.min(Math.max(cam.y, Math.min(hh - 60, PH / 2)), Math.max(PH - hh + 60, PH / 2));
  };
  // intro: start at the hub, then glide to this week
  cam.tx = weekNodes[thisIdx].x - (innerWidth < 700 ? 0 : 120);
  cam.ty = MID;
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
    if (hoverNode.kind === 'week' && !dragging) { cam.tx = hoverNode.x; cam.ty = null; }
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
    cam.x += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / zoom();
    document.body.classList.add('moved');
  }, { passive: false });
  addEventListener('keydown', e => {
    const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!k) return;
    e.preventDefault();
    cam.tx = cam.x + k[0] * STEP; cam.ty = cam.y + k[1] * 200;
  });

  // ---------- scrubber: a small map of the vine; hover it to travel ----------
  const scrub = document.getElementById('scrub');
  scrub.innerHTML = `<div class="track">${weekNodes.map((w, i) =>
    `<i class="${w.el.classList.contains('champs') ? 'champs' : i <= thisIdx ? 'past' : ''}${i === thisIdx ? ' now' : ''}" style="left:${(w.x / PW * 100).toFixed(2)}%"></i>`).join('')}
    <div class="win"></div></div>
    <div class="ticks"><span>${short(first)}</span><span>Today</span><span>${CHAMPS.short}</span></div>`;
  const scrubWin = scrub.querySelector('.win');
  scrub.querySelector('.ticks span:nth-child(2)').style.left = (weekNodes[thisIdx].x / PW * 100) + '%';
  scrub.addEventListener('mousemove', e => {
    const b = scrub.querySelector('.track').getBoundingClientRect();
    cam.tx = Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * PW;
    cam.ty = MID;
    introUntil = 0;
  });
  scrub.addEventListener('mouseenter', () => { overUI = true; });
  scrub.addEventListener('mouseleave', () => { overUI = false; });
  scrub.addEventListener('click', e => {
    const b = scrub.querySelector('.track').getBoundingClientRect();
    cam.tx = (e.clientX - b.left) / b.width * PW; cam.ty = MID;
  });

  // legend: hover a type to light up every run of that type
  document.querySelectorAll('#legend [data-t]').forEach(b => {
    b.addEventListener('mouseenter', () => { overUI = true; plane.classList.add('focus'); leaves.forEach(l => l.el.classList.toggle('hot', l.run.type === b.dataset.t)); });
    b.addEventListener('mouseleave', () => { overUI = false; plane.classList.remove('focus'); leaves.forEach(l => l.el.classList.remove('hot')); });
  });

  // ---------- frame loop ----------
  const EDGE = 0.16, MAXV = 12;
  function drift(p, size) {   // 0 in the middle, up to ±1 inside the edge band
    const f = p / size;
    if (f < EDGE) return -Math.pow(1 - f / EDGE, 2);
    if (f > 1 - EDGE) return Math.pow((f - 1 + EDGE) / EDGE, 2);
    return 0;
  }
  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(now - lastT, 50) / 16.7;
    lastT = now;
    const t = now / 1000;
    const z = zoom();

    // camera
    if (introUntil && now >= introUntil) introUntil = 0;
    const vx = fine && mouse ? drift(mouse.x, innerWidth) : 0, vy = fine && mouse ? drift(mouse.y, innerHeight) * 0.7 : 0;
    // hovering something holds the camera still, except right at the edge, where drifting wins
    const deep = Math.max(Math.abs(vx), Math.abs(vy / 0.7)) > 0.3;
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
    // scrubber window
    const vw = innerWidth / z;
    scrubWin.style.left = ((cam.x - vw / 2) / PW * 100).toFixed(2) + '%';
    scrubWin.style.width = (vw / PW * 100).toFixed(2) + '%';
    raf = requestAnimationFrame(frame);
  }
  let raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });

  const hint = document.getElementById('hint');
  if (hint && !fine) hint.textContent = 'Drag to travel · tap anything to open it';
})();
