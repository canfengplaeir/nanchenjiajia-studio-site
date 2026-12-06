/* ============================================================
   全站漂浮粒子：白色微光点从下往上缓缓浮起
   · 固定在窗口上（不随页面滚动），黑底处最清晰，不拦截点击
   · 桌面端指针经过时产生柔和微风散逸，滚动时叠加细腻纵向惯性漂移
   · 遵循 prefers-reduced-motion，标签页切到后台自动停帧省电
   ============================================================ */
(function () {
  function initParticles(ctx) {
  const cvs = document.getElementById('bgParticles');
  if (!cvs || !cvs.getContext) return null;

  const signal = ctx && ctx.signal;
  const sigOpt = signal ? { signal: signal } : undefined;
  const sigPassive = signal ? { passive: true, signal: signal } : { passive: true };
  const ctx2d = cvs.getContext('2d');
  const ctxCanvas = ctx2d;
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  let W = 0, H = 0, dpr = 1, dots = [], raf = null;

  // —— 可调参数 ——
  const DENSITY = 11000;   // 越小粒子越密（每颗平均占多少 CSS 像素）
  const MIN_N   = 60;      // 最少粒子数
  const MAX_N   = 190;     // 最多粒子数
  const SPEED   = 0.34;    // 上浮速度倍率（越大越快）

  // 交互微风与滚动惯性状态
  const ptr = { x: -9999, y: -9999, vx: 0, vy: 0, on: false };
  let lastScrollY = window.scrollY || 0;
  let scrollBoost = 0;

  if (!reduce && fine) {
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const nx = e.clientX * dpr;
      const ny = e.clientY * dpr;
      if (ptr.on) {
        ptr.vx = Math.max(-18 * dpr, Math.min(18 * dpr, nx - ptr.x));
        ptr.vy = Math.max(-18 * dpr, Math.min(18 * dpr, ny - ptr.y));
      }
      ptr.x = nx;
      ptr.y = ny;
      ptr.on = true;
    }, sigPassive);
    document.addEventListener('mouseleave', function () {
      ptr.on = false;
      ptr.vx = 0;
      ptr.vy = 0;
    }, sigOpt);
  }

  if (!reduce) {
    window.addEventListener('scroll', function () {
      const sy = window.scrollY || document.documentElement.scrollTop || 0;
      const dy = sy - lastScrollY;
      lastScrollY = sy;
      scrollBoost = Math.max(-2.6, Math.min(2.6, scrollBoost - dy * 0.018));
    }, sigPassive);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cvs.width  = Math.floor(window.innerWidth  * dpr);
    H = cvs.height = Math.floor(window.innerHeight * dpr);
  }

  function makeDot(atBottom, atTop) {
    const depth = 0.55 + Math.random() * 0.75; // 景深权重：亮一点的大点受滚动/微风影响更明显
    return {
      x: Math.random() * W,
      y: atBottom ? H + Math.random() * 60 * dpr : (atTop ? -Math.random() * 40 * dpr : Math.random() * H),
      r: (Math.random() * 1.65 + 0.75) * dpr,
      vx: (Math.random() - 0.5) * 0.14 * dpr,
      vy: -(Math.random() * 0.30 + 0.10) * dpr * SPEED,
      bx: 0,                                    // 微风瞬时附加速度
      by: 0,
      d: depth,
      a: Math.random() * 0.40 + 0.12,
      pa: Math.random() * Math.PI * 2,
      ps: Math.random() * 0.012 + 0.004
    };
  }

  function seed() {
    const n = Math.max(MIN_N, Math.min(MAX_N, Math.round(W * H / (DENSITY * dpr))));
    dots = [];
    for (let i = 0; i < n; i++) dots.push(makeDot(false, false));
  }

  function tick() {
    ctxCanvas.clearRect(0, 0, W, H);
    ctxCanvas.fillStyle = '#ffffff';

    const R = 120 * dpr;
    const R2 = R * R;
    const sb = scrollBoost * dpr;
    scrollBoost *= 0.88;
    if (Math.abs(scrollBoost) < 0.004) scrollBoost = 0;
    ptr.vx *= 0.8;
    ptr.vy *= 0.8;

    for (let i = 0; i < dots.length; i++) {
      const p = dots[i];

      if (ptr.on) {
        const dx = p.x - ptr.x;
        const dy = p.y - ptr.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 0.01) {
          const dist = Math.sqrt(d2);
          const falloff = (1 - dist / R);
          const push = falloff * falloff * 0.22 * dpr * p.d;
          p.bx += (dx / dist) * push + ptr.vx * falloff * 0.012 * p.d;
          p.by += (dy / dist) * push + ptr.vy * falloff * 0.012 * p.d;
        }
      }

      p.bx *= 0.92;
      p.by *= 0.92;

      p.x += p.vx + p.bx;
      p.y += p.vy + p.by + sb * p.d;
      p.pa += p.ps;

      if (p.y < -18 * dpr) { dots[i] = makeDot(true, false); continue; }
      if (p.y > H + 72 * dpr) { dots[i] = makeDot(false, true); continue; }
      if (p.x < -12 * dpr) p.x = W + 12 * dpr;
      if (p.x >  W + 12 * dpr) p.x = -12 * dpr;

      const glow = Math.min(0.28, (Math.abs(p.bx) + Math.abs(p.by)) * 0.08);
      ctxCanvas.globalAlpha = Math.min(0.88, Math.max(0.03, p.a + Math.sin(p.pa) * 0.12 + glow));
      ctxCanvas.beginPath();
      ctxCanvas.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctxCanvas.fill();
    }
    ctxCanvas.globalAlpha = 1;
    raf = requestAnimationFrame(tick);
  }

  function start() {
    if (reduce) {
      ctxCanvas.clearRect(0, 0, W, H);
      ctxCanvas.fillStyle = '#ffffff';
      for (let i = 0; i < dots.length; i++) {
        const p = dots[i];
        ctxCanvas.globalAlpha = Math.max(0.03, p.a);
        ctxCanvas.beginPath();
        ctxCanvas.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctxCanvas.fill();
      }
      ctxCanvas.globalAlpha = 1;
      return;
    }
    if (!raf) tick();
  }
  function stop()  { if (raf) { cancelAnimationFrame(raf); raf = null; } }

  resize();
  seed();
  start();

  let resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resize();
      seed();
      if (reduce) start();
    }, 150);
  }, sigOpt);
  document.addEventListener('visibilitychange', function () {
    if (reduce) return;
    if (document.hidden) stop(); else start();
  }, sigOpt);

  return function cleanup() {
    stop();
    clearTimeout(resizeTimer);
  };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('particles', initParticles);
  } else {
    initParticles({});
  }
})();
