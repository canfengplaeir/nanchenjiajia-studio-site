/* ============================================================
   全站漂浮粒子：白色微光点从下往上缓缓浮起
   · 固定在窗口上（不随页面滚动），黑底处最清晰，不拦截点击
   · 桌面端指针经过时产生柔和微风散逸，滚动时叠加细腻纵向惯性漂移
   · 播放音乐时读取全局音频引擎的实时低频能量：星尘随节拍微微呼吸、增亮、上扬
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
  const root = document.documentElement;
  const audioEngine = window.NCJAudio || null;
  let audioPlaying = false;
  let audioUnsub = null;
  let energy = 0;
  let lastCssAt = 0;
  let lastCssEnergy = -1;
  let audioLive = false;

  // —— 可调参数 ——
  const DENSITY = 11000;   // 越小粒子越密（每颗平均占多少 CSS 像素）
  const MIN_N   = 60;      // 最少粒子数
  const MAX_N   = 190;     // 最多粒子数
  const SPEED   = 0.34;    // 上浮速度倍率（越大越快）

  // 交互微风与滚动惯性状态
  const ptr = { x: -9999, y: -9999, vx: 0, vy: 0, on: false };
  let lastScrollY = window.scrollY || 0;
  let scrollBoost = 0;

  if (!reduce && audioEngine && typeof audioEngine.subscribe === 'function') {
    audioUnsub = audioEngine.subscribe(function (snap) {
      audioPlaying = !!(snap && snap.playing && !snap.muted);
    });
  }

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

  function readAudioEnergy(now) {
    let target = 0;
    if (audioPlaying) {
      const pack = audioEngine.getAnalyser ? audioEngine.getAnalyser() : null;
      if (pack && pack.analyser && pack.data) {
        pack.analyser.getByteFrequencyData(pack.data);
        const d = pack.data;
        const lowN = Math.min(6, d.length);
        const midN = Math.min(15, d.length);
        let low = 0, mid = 0;
        for (let i = 0; i < lowN; i++) low += d[i] || 0;
        for (let i = 0; i < midN; i++) mid += d[i] || 0;
        low = low / Math.max(1, lowN * 255);
        mid = mid / Math.max(1, midN * 255);
        target = Math.max(0, Math.min(1, low * 0.92 + mid * 0.28 - 0.09));
      } else {
        // 未挂接 Web Audio 的降级：给一段克制的合成律动，而不是完全静止
        const sec = now * 0.001;
        target = 0.18 + 0.12 * Math.sin(sec * 2.5) + 0.07 * Math.sin(sec * 5.1);
      }
    }
    // 低频起音快、落点慢，像呼吸而不是闪烁
    energy += (target - energy) * (target > energy ? 0.2 : 0.045);
    if (energy < 0.002) energy = 0;
    return energy;
  }

  function syncAudioCss(now) {
    if (reduce || now - lastCssAt < 66) return;
    lastCssAt = now;
    const liveNow = energy > 0.035;
    if (Math.abs(energy - lastCssEnergy) < 0.012 && liveNow === audioLive) return;
    lastCssEnergy = energy;
    audioLive = liveNow;
    root.classList.toggle('audio-live', liveNow);
    root.style.setProperty('--audio-pulse', energy.toFixed(3));
    root.style.setProperty('--audio-glow', (16 + energy * 36).toFixed(1) + 'px');
  }

  function tick(now) {
    if (now === undefined) now = performance.now();
    const pulse = readAudioEnergy(now);
    syncAudioCss(now);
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
      p.y += p.vy + p.by + sb * p.d - pulse * (0.24 + p.d * 0.5) * dpr;
      p.pa += p.ps;

      if (p.y < -18 * dpr) { dots[i] = makeDot(true, false); continue; }
      if (p.y > H + 72 * dpr) { dots[i] = makeDot(false, true); continue; }
      if (p.x < -12 * dpr) p.x = W + 12 * dpr;
      if (p.x >  W + 12 * dpr) p.x = -12 * dpr;

      const glow = Math.min(0.28, (Math.abs(p.bx) + Math.abs(p.by)) * 0.08);
      const beat = pulse * (0.10 + 0.10 * p.d);
      ctxCanvas.globalAlpha = Math.min(0.94, Math.max(0.03, p.a + Math.sin(p.pa) * 0.12 + glow + beat));
      ctxCanvas.beginPath();
      ctxCanvas.arc(p.x, p.y, p.r * (1 + pulse * (0.22 + 0.24 * p.d)), 0, Math.PI * 2);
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
    if (audioUnsub) { audioUnsub(); audioUnsub = null; }
    root.classList.remove('audio-live');
    root.style.removeProperty('--audio-pulse');
    root.style.removeProperty('--audio-glow');
  };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('particles', initParticles);
  } else {
    initParticles({});
  }
})();
