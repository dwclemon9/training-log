// Moving-water background: animated light caustics over a deep-water gradient.
// Drawn small (1 canvas pixel per SCALE screen pixels) and stretched by the browser, so it stays cheap.
(function () {
  const canvas = document.getElementById('water');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const SCALE = 7, FPS = 24, TAU = Math.PI * 2;
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, img, shade;

  function size() {
    w = Math.max(40, Math.ceil(innerWidth / SCALE));
    h = Math.max(40, Math.ceil(innerHeight / SCALE));
    canvas.width = w; canvas.height = h;
    img = ctx.createImageData(w, h);
    // depth: brighter near the surface (top), darker toward the bottom
    shade = new Float32Array(h);
    for (let y = 0; y < h; y++) shade[y] = 1 - y / h;
  }

  function frame(time) {
    const t = time * 0.00035 + 23;
    const d = img.data;
    const aspect = w / h;
    let k = 0;
    for (let y = 0; y < h; y++) {
      const s = shade[y];
      // base water color, mixed by depth
      const br = 1 + 4 * s, bg = 10 + 38 * s, bb = 18 + 56 * s;
      const v = (y / h) * 1.6;
      for (let x = 0; x < w; x++) {
        // tileable caustic pattern (iterated sine warping)
        const px = ((x / w) * aspect * 1.6 * TAU) % TAU - 250;
        const py = (v * TAU) % TAU - 250;
        let ix = px, iy = py, c = 1;
        for (let n = 0; n < 4; n++) {
          const tt = t * (1 - 3.5 / (n + 1));
          const nx = px + Math.cos(tt - ix) + Math.sin(tt + iy);
          const ny = py + Math.sin(tt - iy) + Math.cos(tt + ix);
          ix = nx; iy = ny;
          const ax = px / (Math.sin(ix + tt) / 0.005), ay = py / (Math.cos(iy + tt) / 0.005);
          c += 1 / Math.sqrt(ax * ax + ay * ay);
        }
        c = 1.17 - Math.pow(c / 4, 1.4);
        let l = Math.pow(Math.abs(c), 7);
        if (l > 1) l = 1;
        l *= 0.35 + 0.65 * s;           // light fades with depth
        d[k++] = br + 20 * l;
        d[k++] = bg + 170 * l;
        d[k++] = bb + 190 * l;
        d[k++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  let last = 0, raf = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 1000 / FPS) return;
    last = now;
    frame(now);
  }

  size();
  frame(performance.now());
  let rt;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { size(); frame(performance.now()); }, 150);
  });
  if (still) return;
  raf = requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(loop);
  });
})();
