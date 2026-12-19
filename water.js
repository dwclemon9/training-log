// Background video: real underwater footage served by Pexels (free to use, credited in the footer).
// Phones get the smaller 960 px file; it is dimmed and blurred slightly by .bg-shade in style.css.
(function () {
  const v = document.getElementById('water');
  if (!v) return;
  const base = 'https://videos.pexels.com/video-files/32790667/';
  const small = Math.max(screen.width, screen.height) * (devicePixelRatio || 1) < 1400 || innerWidth < 700;
  v.src = base + (small ? '13977643_960_540_60fps.mp4' : '13977644_1280_720_60fps.mp4');
  v.playbackRate = 0.75;                       // a touch slower reads calmer behind the data
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) {
    v.removeAttribute('autoplay'); v.pause();
    v.addEventListener('loadeddata', () => { v.currentTime = 3; }, { once: true });
  } else {
    v.addEventListener('loadeddata', () => { v.playbackRate = 0.75; v.play().catch(() => {}); });
  }
  v.addEventListener('playing', () => document.body.classList.add('video-on'), { once: true });
})();
