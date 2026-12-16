/* ============================================================
   studio.js — STUDIO 页入场动画、曲目视图绑定与实时频谱
   · 音频播放完全委托给全局持久化引擎 window.NCJAudio
   · 进入/离开 STUDIO 页时音频 0 毫秒不中断，回来即无缝接管进度与频谱绘制
   ============================================================ */
(function () {
  'use strict';

  function initStudio(ctx) {
    var bar     = document.getElementById('soundbar');
    var fill    = document.getElementById('sbFill');
    var knob    = document.getElementById('sbKnob');
    var titleEl = document.getElementById('sbTitle');
    var iconEl  = document.getElementById('sbIcon');
    var timeEl  = document.getElementById('sbTime');
    var prevBtn = document.getElementById('sbPrev');
    var nextBtn = document.getElementById('sbNext');
    var muteBtn = document.getElementById('sbMute');
    var line    = bar ? bar.querySelector('.sb-line') : null;
    var albumEl = document.querySelector('.album');
    if (!bar) return null;

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var signal = ctx && ctx.signal;
    var engine = window.NCJAudio;
    if (!engine) return null;

    /* ---------- 1. 专辑页入场动画 ---------- */
    if (window.gsap && !reduce) {
      gsap.set('.album-cover', { autoAlpha: 0, x: -24 });
      gsap.set('.meta-head', { autoAlpha: 0, y: 12 });
      gsap.set('.meta-row', { autoAlpha: 0, y: 12 });
      gsap.set('.soundbar', { autoAlpha: 0, y: 12 });
      gsap.set('.album-head', { autoAlpha: 0, y: 14 });
      gsap.set('.track', { autoAlpha: 0, y: 14 });

      gsap.to('.album-cover', { autoAlpha: 1, x: 0, duration: 0.85, ease: 'power3.out', delay: 0.14 });
      gsap.to('.meta-head', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out', delay: 0.34 });
      gsap.to('.meta-row', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out', delay: 0.40, stagger: 0.06 });
      gsap.to('.soundbar', { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power3.out', delay: 0.72 });
      gsap.to('.album-head', { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', delay: 0.28 });
      gsap.to('.track', { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power3.out', delay: 0.46, stagger: 0.055 });
    }

    /* ---------- 2. 实时频谱绘制（复用引擎唯一 Analyser；未挂图时平滑柔和律动兜底） ---------- */
    var specCanvas = document.getElementById('sbSpectrum');
    var specCtx = specCanvas ? specCanvas.getContext('2d') : null;
    var specRAF = 0;
    var BIN_N = 32;
    var specBars = new Float32Array(BIN_N);

    function sizeSpectrum() {
      if (!specCtx || !specCanvas) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = specCanvas.clientWidth || (specCanvas.parentElement && specCanvas.parentElement.clientWidth) || 280;
      var h = specCanvas.clientHeight || 30;
      specCanvas.width = Math.max(1, Math.floor(w * dpr));
      specCanvas.height = Math.max(1, Math.floor(h * dpr));
      specCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawSpectrum(now) {
      var snap = engine.getState();
      var playing = snap.playing;
      if (!specCtx) return false;

      var anPack = playing ? engine.getAnalyser() : null;
      if (anPack && anPack.analyser && anPack.data) {
        anPack.analyser.getByteFrequencyData(anPack.data);
      }

      var w = specCanvas.clientWidth || 280;
      var h = specCanvas.clientHeight || 30;
      specCtx.clearRect(0, 0, w, h);
      var gap = 2;
      var barW = (w - gap * (BIN_N - 1)) / BIN_N;
      var idle = true;
      var t = (now || performance.now()) * 0.004;

      for (var i = 0; i < BIN_N; i++) {
        var target = 0;
        if (playing) {
          if (anPack && anPack.data && i < anPack.data.length) {
            target = anPack.data[i] / 255;
          } else {
            // 浏览器自动播放阶段暂未挂接 Web Audio 时，用极克制的实时波形律动兜底
            var bell = Math.sin((i + 0.5) / BIN_N * Math.PI);
            target = (0.18 + 0.24 * Math.sin(t + i * 0.55) + 0.14 * Math.cos(t * 1.7 - i * 0.31)) * bell;
            if (target < 0.05) target = 0.05;
          }
        }
        var cur = specBars[i];
        var ease = target > cur ? 0.42 : 0.07;
        cur += (target - cur) * ease;
        if (cur < 0.004) cur = 0;
        specBars[i] = cur;
        if (cur > 0) idle = false;

        var barH = cur * (h - 2);
        if (barH < 1.5 && cur > 0) barH = 1.5;
        var x = i * (barW + gap);
        specCtx.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.75 * cur).toFixed(3) + ')';
        specCtx.fillRect(x, h - barH, barW, barH);
      }
      return playing || !idle;
    }

    function specLoop(now) {
      if (document.hidden) { specRAF = requestAnimationFrame(specLoop); return; }
      var cont = drawSpectrum(now);
      specRAF = cont ? requestAnimationFrame(specLoop) : 0;
    }

    function startSpectrum() {
      if (!specCtx || reduce) return;
      sizeSpectrum();
      if (!specRAF) specRAF = requestAnimationFrame(specLoop);
    }

    function stopSpectrum() {
      if (!specCtx) return;
      if (!specRAF) specRAF = requestAnimationFrame(specLoop);
    }

    window.addEventListener('resize', sizeSpectrum, signal ? { signal: signal } : undefined);
    sizeSpectrum();

    /* ---------- 3. UI 同步 ---------- */
    var seeking = false;
    var lastStateKey = '';

    function fmt(sec) {
      sec = Math.max(0, Math.floor(sec || 0));
      var m = Math.floor(sec / 60), s = sec % 60;
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }

    function paintTime(pos, dur) {
      if (seeking) return;
      var pct = dur > 0 ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;
      fill.style.width = pct + '%';
      knob.style.left = pct + '%';
      timeEl.textContent = fmt(pos) + ' / ' + fmt(dur);
    }

    function syncUI(snap, ev) {
      paintTime(snap.currentTime, snap.duration);
      if (ev === 'time') return;

      var sig = snap.state + '|' + snap.key + '|' + snap.note + '|' + (snap.muted ? '1' : '0');
      var stateChanged = sig !== lastStateKey;
      lastStateKey = sig;

      if (muteBtn) {
        muteBtn.classList.toggle('is-muted', !!snap.muted);
        muteBtn.setAttribute('aria-pressed', snap.muted ? 'true' : 'false');
        muteBtn.title = snap.muted ? '取消静音' : '静音';
      }

      bar.setAttribute('data-state', snap.state);
      bar.setAttribute('aria-pressed', snap.playing ? 'true' : 'false');
      if (albumEl) albumEl.classList.toggle('is-playing', snap.playing);

      var displayTitle = snap.note || (snap.track ? snap.track.title : 'Mirror — HoneyComeBear');
      bar.setAttribute('aria-label', displayTitle + (snap.playing ? ' 播放中，点击暂停' : '，点击播放'));
      titleEl.textContent = displayTitle;
      iconEl.textContent = snap.playing ? '❚❚' : (snap.loading ? '···' : '▶');

      if (stateChanged) {
        iconEl.classList.remove('is-pulse');
        void iconEl.offsetWidth;
        iconEl.classList.add('is-pulse');
      }

      document.querySelectorAll('.track[data-play]').forEach(function (el) {
        var isCur = el.getAttribute('data-play') === snap.key;
        el.classList.toggle('active', isCur);
        el.classList.toggle('is-playing', isCur && snap.playing);
        el.setAttribute('aria-pressed', (isCur && snap.playing) ? 'true' : 'false');
      });

      if (snap.playing) startSpectrum();
      else stopSpectrum();
    }

    var unsub = engine.subscribe(syncUI);

    /* ---------- 4. 曲目交互与进度拖拽 ---------- */
    function pulseRow(el) {
      el.classList.remove('is-hit');
      void el.offsetWidth;
      el.classList.add('is-hit');
    }

    function onTrackActivate(el) {
      pulseRow(el);
      var key = el.getAttribute('data-play');
      var snap = engine.getState();
      if (key === snap.key && (snap.playing || snap.loading)) {
        engine.pause();
      } else {
        engine.play(key);
      }
    }

    document.querySelectorAll('.track[data-play]').forEach(function (t) {
      t.addEventListener('click', function () { onTrackActivate(t); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          onTrackActivate(t);
        }
      });
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        engine.prev();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        engine.next();
      });
    }
    if (muteBtn) {
      muteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (engine.toggleMute) engine.toggleMute();
      });
    }

    bar.addEventListener('click', function () { engine.toggle(); });
    bar.addEventListener('keydown', function (e) {
      if (e.target !== bar) return;   // 子按钮自行处理键盘激活，避免触发两次
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        engine.toggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        engine.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        engine.prev();
      }
    });

    if (line) {
      var dragging = false;
      function seekFromX(clientX) {
        var rect = line.getBoundingClientRect();
        if (!rect.width) return;
        var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        engine.seekRatio(ratio);
        var snap = engine.getState();
        var pct = ratio * 100;
        fill.style.width = pct + '%';
        knob.style.left = pct + '%';
        timeEl.textContent = fmt(ratio * snap.duration) + ' / ' + fmt(snap.duration);
      }
      line.addEventListener('pointerdown', function (e) {
        e.stopPropagation(); e.preventDefault();
        dragging = true; seeking = true;
        try { line.setPointerCapture(e.pointerId); } catch (err) {}
        seekFromX(e.clientX);
      });
      line.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        e.stopPropagation();
        seekFromX(e.clientX);
      });
      line.addEventListener('pointerup', function (e) {
        if (!dragging) return;
        dragging = false; seeking = false;
        seekFromX(e.clientX);
        try { line.releasePointerCapture(e.pointerId); } catch (err) {}
      });
      line.addEventListener('pointercancel', function () { dragging = false; seeking = false; });
      line.addEventListener('click', function (e) { e.stopPropagation(); });
    }

    return function cleanup() {
      unsub();
      if (specRAF) { cancelAnimationFrame(specRAF); specRAF = 0; }
    };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('studio', initStudio);
  } else {
    initStudio({});
  }
})();
