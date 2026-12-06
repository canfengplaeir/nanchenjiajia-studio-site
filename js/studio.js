/* ============================================================
   studio.js — STUDIO 页入场动画、共享本地音频播放器与实时频谱
   · 12 首本地曲目共用同一个 Audio 实例，播完自动连播下一首
   · 支持进度条拖拽、上一首/下一首、键盘播放、跨页续播（ncj:track）
   · 经由 window.ncjAsset('audio', ...) 解析本地或外部 CDN 路径
   ============================================================ */
(function () {
  'use strict';

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- 1. 专辑页入场动画 ---------- */
  if (window.gsap && !reduce) {
    gsap.set('.album-cover', { autoAlpha: 0, x: -24 });
    gsap.set('.meta-head', { autoAlpha: 0, y: 12 });
    gsap.set('.meta-row', { autoAlpha: 0, y: 12 });
    gsap.set('.soundbar', { autoAlpha: 0, y: 12 });
    gsap.set('.album-head', { autoAlpha: 0, y: 14 });
    gsap.set('.track', { autoAlpha: 0, y: 14 });

    gsap.to('.album-cover', { autoAlpha: 1, x: 0, duration: 0.85, ease: 'power3.out', delay: 0.2 });
    gsap.to('.meta-head', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out', delay: 0.42 });
    gsap.to('.meta-row', { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out', delay: 0.48, stagger: 0.07 });
    gsap.to('.soundbar', { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power3.out', delay: 0.88 });
    gsap.to('.album-head', { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', delay: 0.36 });
    gsap.to('.track', { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power3.out', delay: 0.6, stagger: 0.07 });
  }

  /* ---------- 2. 本地音频播放与实时频谱 ---------- */
  var bar   = document.getElementById('soundbar');
  var fill  = document.getElementById('sbFill');
  var knob  = document.getElementById('sbKnob');
  var title = document.getElementById('sbTitle');
  var icon  = document.getElementById('sbIcon');
  var time  = document.getElementById('sbTime');
  var prevBtn = document.getElementById('sbPrev');
  var nextBtn = document.getElementById('sbNext');
  var line  = bar ? bar.querySelector('.sb-line') : null;
  if (!bar) return;

  var seeking = false;
  var HOME_TITLE = 'Mirror — HoneyComeBear';

  function audioUrl(filename) {
    return window.ncjAsset ? window.ncjAsset('audio', filename) : ('assets/audio/' + filename);
  }

  var TRACK_ORDER = [
    'mirror', 'soda', 'h', 'rainbow', 'illumi', 'featherfall',
    'entorevolution', 'blumepopo', 'timetolove', 'everlasting', 'yorushika', 'rakka'
  ];

  var localTracks = {
    mirror:         { file: 'Mirror.mp3',            title: 'Mirror — HoneyComeBear' },
    soda:           { file: 'soda.mp3',              title: 'SODA — ちびた, そらいろくらぶ' },
    h:              { file: 'h.mp3',                 title: 'h — 月代 彩' },
    rainbow:        { file: 'rainbow.mp3',           title: 'Rainbow — 月代 彩' },
    illumi:         { file: 'Illumi.mp3',            title: 'Illumi — 月代 彩' },
    featherfall:    { file: 'featherfall.mp3',       title: 'Featherfall — Aaron Cherof, Minecraft' },
    entorevolution: { file: 'entorevolution.mp3',    title: 'Entorevolution — Bernis' },
    blumepopo:      { file: 'blume-popo.mp3',        title: '彼方高さから躰放ったあなた — Blume popo' },
    timetolove:     { file: 'time-to-love.mp3',      title: 'Time To Love — October' },
    everlasting:    { file: 'everlasting-truth.mp3', title: 'Everlasting Truth -band ver- — re:plus' },
    yorushika:      { file: 'yorushika-mori.mp3',    title: '森の教会 — ヨルシカ' },
    rakka:          { file: 'rakka.mp3',             title: '落花 — n-buna' }
  };

  Object.keys(localTracks).forEach(function (k) {
    localTracks[k].src = audioUrl(localTracks[k].file);
  });

  var audio = new Audio();
  audio.preload = 'metadata';

  function setAudioSource(url) {
    if (window.ncjIsRemoteUrl && window.ncjIsRemoteUrl(url)) {
      audio.crossOrigin = 'anonymous';
    } else {
      audio.removeAttribute('crossorigin');
    }
    audio.src = url;
  }

  setAudioSource(localTracks.mirror.src);

  /* ---- 跨页续播状态 ---- */
  var TRACK_STORE = 'ncj:track';
  var noSpectrumUntil = 0;
  var currentKey = 'mirror';
  var leaving = false;

  function saveTrack(playing) {
    var t = localTracks[currentKey];
    if (!t) return;
    try {
      sessionStorage.setItem(TRACK_STORE, JSON.stringify({
        key: currentKey,
        src: t.src,
        title: t.title,
        t: audio.currentTime || 0,
        at: Date.now(),
        playing: typeof playing === 'boolean' ? playing : !audio.paused
      }));
    } catch (e) {}
  }

  window.addEventListener('pagehide', function () {
    leaving = true;
    saveTrack();
    try { hardClearSpectrum(); } catch (e) {}
    try { audio.pause(); } catch (e) {}
  });
  window.addEventListener('beforeunload', function () { saveTrack(); });
  setInterval(function () { if (!audio.paused) saveTrack(true); }, 2500);

  /* ---- 实时频谱可视化（Web Audio API） ---- */
  var specCanvas = document.getElementById('sbSpectrum');
  var specCtx = specCanvas ? specCanvas.getContext('2d') : null;
  var audioCtx = null, analyser = null, srcNode = null, freqData = null, specRAF = 0;
  var specBars = null;

  function setupAudioGraph() {
    if (audioCtx || !specCtx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audioCtx = new AC();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.8;
      srcNode = audioCtx.createMediaElementSource(audio);
      srcNode.connect(analyser);
      analyser.connect(audioCtx.destination);
      freqData = new Uint8Array(analyser.frequencyBinCount);
      specBars = new Float32Array(analyser.frequencyBinCount);
    } catch (e) {
      analyser = null;
    }
  }

  function sizeSpectrum() {
    if (!specCtx) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = specCanvas.clientWidth || (specCanvas.parentElement && specCanvas.parentElement.clientWidth) || 280;
    var h = specCanvas.clientHeight || 30;
    specCanvas.width = Math.max(1, Math.floor(w * dpr));
    specCanvas.height = Math.max(1, Math.floor(h * dpr));
    specCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawSpectrum() {
    var playing = !audio.paused && !audio.ended;
    if (!specCtx || !specBars) return playing;
    if (playing && analyser) analyser.getByteFrequencyData(freqData);

    var n = specBars.length;
    var w = specCanvas.clientWidth, h = specCanvas.clientHeight;
    specCtx.clearRect(0, 0, w, h);
    var gap = 2;
    var barW = (w - gap * (n - 1)) / n;
    var idle = true;

    for (var i = 0; i < n; i++) {
      var target = (playing && freqData) ? freqData[i] / 255 : 0;
      var cur = specBars[i];
      var ease = target > cur ? 0.45 : 0.06;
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

  function specLoop() {
    var cont = drawSpectrum();
    specRAF = cont ? requestAnimationFrame(specLoop) : 0;
  }

  function startSpectrum() {
    if (!specCtx || reduce) return;
    if (Date.now() < noSpectrumUntil) return;
    sizeSpectrum();
    if (!audioCtx) setupAudioGraph();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    if (!analyser) return;
    if (!specRAF) specRAF = requestAnimationFrame(specLoop);
  }

  function stopSpectrum() {
    if (!specCtx || !specBars) { hardClearSpectrum(); return; }
    if (!specRAF) specRAF = requestAnimationFrame(specLoop);
  }

  function hardClearSpectrum() {
    if (specRAF) { cancelAnimationFrame(specRAF); specRAF = 0; }
    if (specCtx) {
      var w = specCanvas.clientWidth, h = specCanvas.clientHeight;
      specCtx.clearRect(0, 0, w, h);
    }
  }

  window.addEventListener('resize', sizeSpectrum);

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function syncTrackRows(playing) {
    document.querySelectorAll('.track[data-play]').forEach(function (el) {
      var isCur = el.getAttribute('data-play') === currentKey;
      el.classList.toggle('active', isCur);
      el.classList.toggle('is-playing', isCur && !!playing);
      el.setAttribute('aria-pressed', (isCur && !!playing) ? 'true' : 'false');
    });
  }

  var albumSection = document.querySelector('.album');
  function setState(next, note) {
    bar.setAttribute('data-state', next);
    bar.setAttribute('aria-pressed', next === 'playing' ? 'true' : 'false');
    if (albumSection) albumSection.classList.toggle('is-playing', next === 'playing');
    var cur = localTracks[currentKey];
    bar.setAttribute('aria-label', (cur ? cur.title : '本地曲目') + (next === 'playing' ? ' 播放中，点击暂停' : '，点击播放'));
    icon.textContent = next === 'playing' ? '❚❚' : (next === 'loading' ? '···' : '▶');
    title.textContent = note || (cur ? cur.title : HOME_TITLE);
    icon.classList.remove('is-pulse');
    void icon.offsetWidth;
    icon.classList.add('is-pulse');
    syncTrackRows(next === 'playing');
  }

  function paint() {
    if (seeking) return;
    var dur = isFinite(audio.duration) ? audio.duration : 0;
    var pos = isFinite(audio.currentTime) ? audio.currentTime : 0;
    var pct = dur ? Math.min(100, Math.max(0, pos / dur * 100)) : 0;
    fill.style.width = pct + '%';
    knob.style.left = pct + '%';
    time.textContent = fmt(pos) + ' / ' + fmt(dur);
  }

  function playTrack(key) {
    var t = localTracks[key];
    if (!t) return;
    if (window.SiteBGM) window.SiteBGM.pause();
    if (currentKey !== key) {
      currentKey = key;
      setAudioSource(t.src);
    }
    noSpectrumUntil = 0;
    setState('loading', t.title);
    var p = audio.play();
    startSpectrum();
    saveTrack(true);
    if (p && p.catch) {
      p.catch(function () { setState('blocked', '播放失败 · 再点一次'); saveTrack(false); });
    }
  }

  function stepTrack(delta) {
    var idx = TRACK_ORDER.indexOf(currentKey);
    if (idx < 0) idx = 0;
    var nextKey = TRACK_ORDER[(idx + delta + TRACK_ORDER.length) % TRACK_ORDER.length];
    playTrack(nextKey);
  }

  function toggle() {
    if (audio.paused) playTrack(currentKey);
    else audio.pause();
  }

  audio.addEventListener('loadedmetadata', paint);
  audio.addEventListener('durationchange', paint);
  audio.addEventListener('timeupdate', paint);
  audio.addEventListener('play', function () {
    var cur = localTracks[currentKey];
    setState('playing');
    startSpectrum();
    saveTrack(true);
    if (window.SiteBGM) window.SiteBGM.syncUI(true, cur ? cur.title : '');
  });
  audio.addEventListener('playing', function () {
    setState('playing');
    startSpectrum();
  });
  audio.addEventListener('pause', function () {
    var cur = localTracks[currentKey];
    if (!leaving) saveTrack(false);
    if (window.SiteBGM) window.SiteBGM.syncUI(false, cur ? cur.title : '');
    if (!audio.ended) {
      setState(audio.currentTime > 0 ? 'paused' : 'idle');
      stopSpectrum();
    }
  });
  audio.addEventListener('ended', function () {
    // 播完自动顺延下一首，形成连续聆听体验
    stepTrack(1);
  });
  audio.addEventListener('error', function () {
    setState('blocked', '音频载入失败');
  });

  /* 曲目行点击 + 键盘可访问性 + 柔和墨波点击反馈 */
  function pulseRow(el) {
    el.classList.remove('is-hit');
    void el.offsetWidth;
    el.classList.add('is-hit');
  }
  document.querySelectorAll('.track[data-play]').forEach(function (t) {
    t.addEventListener('click', function () {
      pulseRow(t);
      var key = t.getAttribute('data-play');
      if (key === currentKey && !audio.paused) audio.pause();
      else playTrack(key);
    });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        pulseRow(t);
        var key = t.getAttribute('data-play');
        if (key === currentKey && !audio.paused) audio.pause();
        else playTrack(key);
      }
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      stepTrack(-1);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      stepTrack(1);
    });
  }

  bar.addEventListener('click', toggle);
  bar.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      toggle();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepTrack(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepTrack(-1);
    }
  });

  /* 进度条拖拽定位 */
  if (line) {
    var dragging = false;
    function seekFromX(clientX) {
      var rect = line.getBoundingClientRect();
      if (!rect.width) return;
      var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      var dur = isFinite(audio.duration) ? audio.duration : 0;
      if (dur > 0) { try { audio.currentTime = ratio * dur; } catch (e) {} }
      var pct = ratio * 100;
      fill.style.width = pct + '%';
      knob.style.left = pct + '%';
      time.textContent = fmt(ratio * dur) + ' / ' + fmt(dur);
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

  window.MirrorPlayer = {
    pause: function () { if (!audio.paused) audio.pause(); },
    isPlaying: function () { return !audio.paused; },
    toggle: toggle,
    next: function () { stepTrack(1); },
    prev: function () { stepTrack(-1); },
    getCurrentTitle: function () {
      var cur = localTracks[currentKey];
      return cur ? cur.title : HOME_TITLE;
    }
  };

  setState('idle');
  paint();

  /* ---- 恢复跨页播放进度 ---- */
  (function restoreSession() {
    var s = null;
    try { s = JSON.parse(sessionStorage.getItem(TRACK_STORE) || 'null'); } catch (e) {}
    if (!s || !s.key || !localTracks[s.key]) return;
    if (Date.now() - (s.at || 0) > 6 * 60 * 1000) return;

    currentKey = s.key;
    var tr = localTracks[s.key];
    if (audio.src.indexOf(tr.src) < 0) {
      setAudioSource(tr.src);
      audio.load();
    }

    var gap = Math.min(3, Math.max(0, (Date.now() - (s.at || Date.now())) / 1000));
    var target = Math.max(0, (s.t || 0) + (s.playing ? gap : 0));

    function applySeek() {
      try { audio.currentTime = target; } catch (e) {}
      audio.addEventListener('seeked', paint, { once: true });
      paint();
    }
    if (audio.readyState >= 1) applySeek();
    else audio.addEventListener('loadedmetadata', applySeek, { once: true });

    if (s.playing) {
      setState('playing');
      noSpectrumUntil = Date.now() + 4000;
      var p = audio.play();
      if (p && p.catch) p.catch(function () {
        setState(audio.currentTime > 0 ? 'paused' : 'idle');
      });
    } else {
      setState(audio.currentTime > 0 ? 'paused' : 'idle');
    }
  })();
})();
