// Explore mode: the dashboard is a 2 × 2 map of scenes, and the "camera" travels between them.
// Scroll or swipe to follow the path (Overview → Mileage → Every day → Run log), use the arrow keys,
// hover an edge portal until its ring fills, or click the mini-map.
(function () {
  if (!document.documentElement.classList.contains('explore')) return;
  const world = document.getElementById('world');
  const camera = document.getElementById('camera');
  const hud = document.getElementById('hud');
  const root = document.documentElement;
  const scenes = [...document.querySelectorAll('.scene')].map((el, i) => ({
    el, i, id: el.id, name: el.dataset.name, x: +el.dataset.x, y: +el.dataset.y,
  }));
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIRS = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
  const at = (x, y) => scenes.find(s => s.x === x && s.y === y);
  let cur = scenes.find(s => '#' + s.id === location.hash) || scenes[0];
  let busyUntil = 0;

  scenes.forEach(s => {
    s.el.style.setProperty('--sx', s.x);
    s.el.style.setProperty('--sy', s.y);
    // stagger index for the fly-in animation
    s.el.querySelectorAll('.hero, .stat, .card, .explore-hint').forEach((p, k) => p.style.setProperty('--i', k));
  });

  // ---------- HUD: title, frame, portals, mini-map ----------
  hud.innerHTML = `
    <div class="hud-frame"></div>
    <div class="hud-title"><b id="hud-num"></b><span id="hud-name"></span></div>
    ${Object.keys(DIRS).map(d => `
      <div class="portal ${d}" data-dir="${d}" role="button" tabindex="0">
        <svg viewBox="0 0 26 26"><circle class="ring-bg" cx="13" cy="13" r="11"/><circle class="ring" cx="13" cy="13" r="11" transform="rotate(-90 13 13)"/>
          <path class="arrow" d="M10.5 9 L15.5 13 L10.5 17 Z"/></svg>
        <span class="portal-name"></span>
      </div>`).join('')}
    <nav class="minimap" aria-label="Dashboard map">
      ${[...scenes].sort((a, b) => a.y - b.y || a.x - b.x)
        .map(s => `<button data-go="${s.id}" data-name="${s.name}" aria-label="${s.name}"></button>`).join('')}
    </nav>`;
  const portals = [...hud.querySelectorAll('.portal')];
  // the portal arrows point right by default; rotate each so it points its own way
  portals.forEach(p => {
    const a = p.querySelector('.arrow');
    a.setAttribute('transform', `rotate(${{ right: 0, down: 90, left: 180, up: 270 }[p.dataset.dir]} 13 13)`);
  });

  function neighbor(dir) { const [dx, dy] = DIRS[dir]; return at(cur.x + dx, cur.y + dy); }

  function updateHud() {
    document.getElementById('hud-num').textContent = String(cur.i + 1).padStart(2, '0') + ' / ' + String(scenes.length).padStart(2, '0');
    document.getElementById('hud-name').textContent = cur.name;
    portals.forEach(p => {
      const n = neighbor(p.dataset.dir);
      p.classList.toggle('hidden', !n);
      p.querySelector('.portal-name').textContent = n ? n.name : '';
      p.setAttribute('aria-label', n ? 'Go to ' + n.name : '');
    });
    hud.querySelectorAll('.minimap button').forEach(b => b.classList.toggle('on', b.dataset.go === cur.id));
  }

  function go(next, instant) {
    if (!next || next === cur) return;
    const fx = Math.sign(next.x - cur.x), fy = Math.sign(next.y - cur.y);
    cur.el.classList.remove('active', 'arrive');
    cur = next;
    root.style.setProperty('--cx', cur.x);
    root.style.setProperty('--cy', cur.y);
    cur.el.style.setProperty('--fx', fx);
    cur.el.style.setProperty('--fy', fy);
    cur.el.classList.add('active');
    void cur.el.offsetWidth;                // restart the fly-in animation
    cur.el.classList.add('arrive');
    cur.el.querySelector('.scene-inner').scrollTop = 0;
    history.replaceState(null, '', '#' + cur.id);
    updateHud();
    clearCharge();
    document.getElementById('tip').style.opacity = 0;
    if (!instant && !still) {
      // pull back, travel, push in
      camera.animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)', offset: .45 }, { transform: 'scale(1)' }],
        { duration: 1150, easing: 'cubic-bezier(.65,0,.35,1)' });
      root.style.setProperty('--bgz', 1.08);
      setTimeout(() => root.style.setProperty('--bgz', 1), 600);
    }
    busyUntil = performance.now() + (still ? 300 : 1000);
  }
  const step = d => go(scenes[cur.i + d]);
  const move = dir => go(neighbor(dir));

  const fine = window.matchMedia && matchMedia('(pointer: fine)').matches;
  const hint = document.querySelector('.explore-hint');
  if (hint && !fine) hint.lastChild.textContent = 'Swipe to explore';

  // ---------- start ----------
  world.style.transition = 'none';
  root.style.setProperty('--cx', cur.x);
  root.style.setProperty('--cy', cur.y);
  cur.el.classList.add('active', 'arrive');
  cur.el.style.setProperty('--fx', 0);
  cur.el.style.setProperty('--fy', 1);
  updateHud();
  requestAnimationFrame(() => requestAnimationFrame(() => { world.style.transition = ''; }));

  // ---------- wheel / trackpad ----------
  // A scene that has more to scroll scrolls first; at its end the next wheel travels.
  function canScroll(el, dy) {
    const sc = el.closest && el.closest('.scene.active .scroll');
    if (!sc || sc.scrollHeight <= sc.clientHeight + 1) return false;
    return dy < 0 ? sc.scrollTop > 0 : sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1;
  }
  let acc = 0, lastWheel = 0;
  addEventListener('wheel', e => {
    const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!horiz && canScroll(e.target, e.deltaY)) { acc = 0; return; }
    e.preventDefault();
    const now = performance.now();
    if (now < busyUntil) { busyUntil = Math.max(busyUntil, now + 220); acc = 0; return; }  // swallow trackpad momentum
    if (now - lastWheel > 300) acc = 0;
    lastWheel = now;
    acc += horiz ? e.deltaX : e.deltaY;
    if (Math.abs(acc) < 40) return;
    if (horiz) move(acc > 0 ? 'right' : 'left'); else step(acc > 0 ? 1 : -1);
    acc = 0;
  }, { passive: false });

  // ---------- touch ----------
  let t0 = null;
  addEventListener('touchstart', e => {
    const t = e.touches[0];
    const sc = e.target.closest && e.target.closest('.scene.active .scroll');
    t0 = { x: t.clientX, y: t.clientY, top: sc ? sc.scrollTop <= 0 : true,
      bottom: sc ? sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1 : true };
  }, { passive: true });
  addEventListener('touchend', e => {
    if (!t0) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 60 && performance.now() > busyUntil) {
      if (Math.abs(dx) > Math.abs(dy) * 1.3) move(dx < 0 ? 'right' : 'left');
      else if (dy < 0 && t0.bottom) step(1);
      else if (dy > 0 && t0.top) step(-1);
    }
    t0 = null;
  }, { passive: true });

  // ---------- keys ----------
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const k = e.key;
    if (k.startsWith('Arrow')) {
      const dir = k.slice(5).toLowerCase();
      if ((dir === 'up' || dir === 'down') && canScroll(document.querySelector('.scene.active .scroll'), dir === 'up' ? -1 : 1)) return;
      e.preventDefault();
      if (neighbor(dir)) move(dir); else step(dir === 'down' || dir === 'right' ? 1 : -1);
    } else if (k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); step(1); }
    else if (k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); step(-1); }
    else if ((k === 'Enter' || k === ' ') && e.target.classList && e.target.classList.contains('portal')) move(e.target.dataset.dir);
  });

  // ---------- mouse: parallax, edge portals that charge on hover ----------
  let charging = null, chargeTimer = 0, raf = 0, mx = 0, my = 0;
  function clearCharge() {
    clearTimeout(chargeTimer);
    if (charging) charging.classList.remove('charging');
    charging = null;
  }
  function charge(p) {
    if (charging === p) return;
    clearCharge();
    if (!p || p.classList.contains('hidden')) return;
    charging = p;
    p.classList.add('charging');
    chargeTimer = setTimeout(() => { const d = p.dataset.dir; clearCharge(); move(d); }, 750);
  }
  addEventListener('mousemove', e => {
    if (!fine) return;
    mx = e.clientX / innerWidth * 2 - 1;
    my = e.clientY / innerHeight * 2 - 1;
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      if (!still) { root.style.setProperty('--mx', mx.toFixed(3)); root.style.setProperty('--my', my.toFixed(3)); }
    });
    // light up the portal you are heading toward when the pointer nears an edge
    const ex = Math.min(e.clientX, innerWidth - e.clientX), ey = Math.min(e.clientY, innerHeight - e.clientY);
    let dir = null;
    if (ex < 110 && ex <= ey) dir = e.clientX < innerWidth / 2 ? 'left' : 'right';
    else if (ey < 80) dir = e.clientY < innerHeight / 2 ? 'up' : 'down';
    portals.forEach(p => p.classList.toggle('near', p.dataset.dir === dir));
    const over = e.target.closest && e.target.closest('.portal');
    charge(over || null);
  });
  document.addEventListener('mouseleave', () => { portals.forEach(p => p.classList.remove('near')); clearCharge(); });
  portals.forEach(p => p.addEventListener('click', () => move(p.dataset.dir)));
  hud.querySelectorAll('.minimap button').forEach(b =>
    b.addEventListener('click', () => go(scenes.find(s => s.id === b.dataset.go))));

  addEventListener('hashchange', () => go(scenes.find(s => '#' + s.id === location.hash)));
})();
