/* ============================================================
   audio-engine.js — 全站唯一持久化音频引擎（window.NCJAudio）
   彻底解决以下顽疾：
     1) 合并原 bgm.js 与 studio.js 两个互相打架的 <audio> 实例为唯一单例；
     2) 配合 transition.js 无刷新 PJAX 转场，跨页切换时音频 0 毫秒不中断；
     3) 修复 preload='metadata' 等待 canplay 永远不触发的死锁；
     4) 使用 playGen 代际隔离 AbortError，杜绝快速切歌误报「播放失败」；
     5) 仅在用户手势解锁且 AudioContext 真正 running 后再挂载频谱图，
        避免 createMediaElementSource 在 suspended 状态下导致「有进度无声音」。
   ============================================================ */
(function () {
  'use strict';

  if (window.NCJAudio) return;

  var STORE_KEY = 'ncj:audio:v2';
  var DEFAULT_KEY = 'featherfall';
  var AUTOPLAY = true;

  function resolveAudio(file) {
    return window.ncjAsset ? window.ncjAsset('audio', file) : ('assets/audio/' + file);
  }

  var TRACK_ORDER = [
    'mirror', 'soda', 'h', 'rainbow', 'illumi', 'featherfall',
    'entorevolution', 'blumepopo', 'timetolove', 'everlasting', 'yorushika', 'rakka'
  ];

  var TRACKS = {
    mirror:         { key: 'mirror',         file: 'Mirror.mp3',            title: 'Mirror — HoneyComeBear' },
    soda:           { key: 'soda',           file: 'soda.mp3',              title: 'SODA — ちびた, そらいろくらぶ' },
    h:              { key: 'h',              file: 'h.mp3',                 title: 'h — 月代 彩' },
    rainbow:        { key: 'rainbow',        file: 'rainbow.mp3',           title: 'Rainbow — 月代 彩' },
    illumi:         { key: 'illumi',         file: 'Illumi.mp3',            title: 'Illumi — 月代 彩' },
    featherfall:    { key: 'featherfall',    file: 'featherfall.mp3',       title: 'Featherfall — Aaron Cherof, Minecraft' },
    entorevolution: { key: 'entorevolution', file: 'entorevolution.mp3',    title: 'Entorevolution — Bernis' },
    blumepopo:      { key: 'blumepopo',      file: 'blume-popo.mp3',        title: '彼方高さから躰放ったあなた — Blume popo' },
    timetolove:     { key: 'timetolove',     file: 'time-to-love.mp3',      title: 'Time To Love — October' },
    everlasting:    { key: 'everlasting',    file: 'everlasting-truth.mp3', title: 'Everlasting Truth -band ver- — re:plus' },
    yorushika:      { key: 'yorushika',      file: 'yorushika-mori.mp3',    title: '森の教会 — ヨルシカ' },
    rakka:          { key: 'rakka',          file: 'rakka.mp3',             title: '落花 — n-buna' }
  };

  TRACK_ORDER.forEach(function (k) {
    TRACKS[k].src = resolveAudio(TRACKS[k].file);
  });

  var audio = new Audio();
  audio.preload = 'metadata';
  audio.volume = 0.6;
  window.__ncjAudioEl = audio;

  var currentKey = DEFAULT_KEY;
  var state = 'idle';          // 'idle' | 'loading' | 'playing' | 'paused' | 'blocked'
  var note = '';
  var playGen = 0;             // 单调递增播放代际：拦截过期的 AbortError
  var lastPlayFromUser = false;
  var userPaused = false;      // 用户主动暂停过 → 不再自动起播
  var userInteracted = false;  // 是否已有真实用户手势（用于安全解锁 Web Audio）
  var unlockArmed = false;
  var leavingHard = false;
  var listeners = [];

  /* ---------- Web Audio 频谱（严格按需且仅在手势解锁后挂接，绝不静音） ---------- */
  var audioCtx = null;
  var analyser = null;
  var srcNode = null;
  var freqData = null;
  var graphFailed = false;

  function canUseWebAudio() {
    if (graphFailed) return false;
    if (location.protocol === 'file:') return false; // file:// 下 mediaElementSource 易因 CORS 静音
    return !!(window.AudioContext || window.webkitAudioContext);
  }

  function ensureSpectrumGraph() {
    if (analyser) {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }
      return (audioCtx && audioCtx.state === 'running') ? analyser : null;
    }
    if (!userInteracted || !canUseWebAudio()) return null;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      var ctx = new AC();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      var an = ctx.createAnalyser();
      an.fftSize = 64;
      an.smoothingTimeConstant = 0.8;
      var node = ctx.createMediaElementSource(audio);
      node.connect(an);
      an.connect(ctx.destination);
      audioCtx = ctx;
      analyser = an;
      srcNode = node;
      freqData = new Uint8Array(an.frequencyBinCount);
      return analyser;
    } catch (e) {
      graphFailed = true;
      return null;
    }
  }

  function resumeAudioContextSync() {
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
  }

  /* ---------- 发布订阅 ---------- */
  function getSnapshot() {
    var tr = TRACKS[currentKey] || TRACKS[DEFAULT_KEY];
    var dur = isFinite(audio.duration) ? audio.duration : 0;
    var pos = isFinite(audio.currentTime) ? audio.currentTime : 0;
    return {
      key: currentKey,
      track: tr,
      state: state,
      note: note,
      playing: state === 'playing',
      loading: state === 'loading',
      muted: !!audio.muted,
      currentTime: pos,
      duration: dur,
      paused: audio.paused
    };
  }

  function emit(eventName) {
    var snap = getSnapshot();
    if (eventName === 'state' || eventName === 'init') syncMediaSessionState(snap);
    else if (eventName === 'time') syncMediaSessionPosition(snap);
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](snap, eventName); } catch (e) {}
    }
  }

  /* ---------- 系统级媒体控制（Media Session API：锁屏 / 音量浮层 / 耳机线控） ---------- */
  var msAvailable = typeof navigator !== 'undefined' && 'mediaSession' in navigator;
  var msLastKey = '';
  var msLastPosSync = 0;

  function resolveAbsUrl(rel) {
    try { return new URL(rel, window.location.href).href; }
    catch (e) { return rel; }
  }

  function parseTrackMeta(tr) {
    var raw = (tr && tr.title) ? tr.title : 'DEVCL Soundtrack';
    var parts = raw.split(' — ');
    return {
      title: (parts[0] || raw).trim(),
      artist: (parts[1] || 'DEVCL Studio').trim()
    };
  }

  function syncMediaSessionState(snap) {
    if (!msAvailable) return;
    try {
      if (snap.key !== msLastKey && typeof window.MediaMetadata === 'function') {
        msLastKey = snap.key;
        var meta = parseTrackMeta(snap.track);
        var coverUrl = window.ncjAsset ? window.ncjAsset('root', 'j_m_DVSP-0160.webp') : 'assets/j_m_DVSP-0160.webp';
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: meta.title,
          artist: meta.artist,
          album: 'DEVCL Studio',
          artwork: [
            { src: resolveAbsUrl('assets/icon-512.png'), sizes: '512x512', type: 'image/png' },
            { src: resolveAbsUrl(coverUrl), sizes: '512x512', type: 'image/webp' }
          ]
        });
      }
      navigator.mediaSession.playbackState = snap.playing ? 'playing' : (snap.state === 'paused' ? 'paused' : 'none');
    } catch (e) {}
  }

  function syncMediaSessionPosition(snap) {
    if (!msAvailable || typeof navigator.mediaSession.setPositionState !== 'function') return;
    var now = Date.now();
    if (now - msLastPosSync < 900) return;
    msLastPosSync = now;
    if (!(snap.duration > 0) || !isFinite(snap.duration)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: snap.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(snap.duration, Math.max(0, snap.currentTime || 0))
      });
    } catch (e) {}
  }

  if (msAvailable) {
    var msHandlers = [
      ['play', function () { play(currentKey); }],
      ['pause', function () { pause(); }],
      ['previoustrack', function () { step(-1); }],
      ['nexttrack', function () { step(1); }],
      ['seekbackward', function (d) {
        var offset = (d && d.seekOffset) || 10;
        try { audio.currentTime = Math.max(0, (audio.currentTime || 0) - offset); } catch (e) {}
        emit('time');
      }],
      ['seekforward', function (d) {
        var offset = (d && d.seekOffset) || 10;
        var dur = isFinite(audio.duration) ? audio.duration : 0;
        try { audio.currentTime = dur > 0 ? Math.min(dur, (audio.currentTime || 0) + offset) : ((audio.currentTime || 0) + offset); } catch (e) {}
        emit('time');
      }],
      ['seekto', function (d) {
        if (!d || typeof d.seekTime !== 'number') return;
        try { audio.currentTime = Math.max(0, d.seekTime); } catch (e) {}
        emit('time');
      }]
    ];
    for (var hi = 0; hi < msHandlers.length; hi++) {
      try { navigator.mediaSession.setActionHandler(msHandlers[hi][0], msHandlers[hi][1]); } catch (e) {}
    }
  }

  /* ---------- 极简全局音频快捷键（M 静音、[ / ] 上下一曲；输入态/灯箱/开场中静默跳过） ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.documentElement.classList.contains('is-intro')) return;
    if (document.body && document.body.classList.contains('lb-on')) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;

    if (e.key === 'm' || e.key === 'M') {
      toggleMute();
    } else if (e.key === '[') {
      step(-1);
    } else if (e.key === ']') {
      step(1);
    }
  });

  function setState(next, customNote) {
    state = next;
    note = customNote || '';
    emit('state');
  }

  /* ---------- 持久化（仅作 F5 刷新 / file:// 硬跳转兜底） ---------- */
  function saveSession(overridePlaying) {
    try {
      var isPlay = typeof overridePlaying === 'boolean'
        ? overridePlaying
        : (!audio.paused || state === 'loading');
      sessionStorage.setItem(STORE_KEY, JSON.stringify({
        key: currentKey,
        t: isFinite(audio.currentTime) ? audio.currentTime : 0,
        at: Date.now(),
        playing: isPlay,
        userPaused: userPaused,
        muted: !!audio.muted
      }));
    } catch (e) {}
  }

  function loadSession() {
    try {
      var raw = sessionStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.key || !TRACKS[s.key]) return null;
      if (Date.now() - (s.at || 0) > 10 * 60 * 1000) return null;
      return s;
    } catch (e) {
      return null;
    }
  }

  /* ---------- 核心音频源切换 ---------- */
  function applyTrackSource(key, resetTime) {
    var tr = TRACKS[key];
    if (!tr) return false;
    var changed = (currentKey !== key) || !audio.getAttribute('src');
    currentKey = key;
    if (changed) {
      if (window.ncjIsRemoteUrl && window.ncjIsRemoteUrl(tr.src)) {
        audio.crossOrigin = 'anonymous';
      } else {
        audio.removeAttribute('crossorigin');
      }
      audio.src = tr.src;
      audio.preload = 'auto';
      audio.load();
    } else if (resetTime) {
      try { audio.currentTime = 0; } catch (e) {}
    }
    // 环境默认曲（Featherfall 且未选其他歌）单曲循环，其余曲目播完自动连播下一首
    audio.loop = false;
    return changed;
  }

  /* ---------- 首次交互解锁（仅在自动播放被浏览器策略拦截时挂载） ---------- */
  function disarmUnlock() {
    if (!unlockArmed) return;
    unlockArmed = false;
    document.removeEventListener('pointerdown', onFirstGesture, true);
    document.removeEventListener('keydown', onFirstGesture, true);
    document.removeEventListener('touchstart', onFirstGesture, true);
  }

  function onFirstGesture(e) {
    userInteracted = true;
    resumeAudioContextSync();
    disarmUnlock();

    // 若用户直接点的是播放器控件（bgm-toggle / soundbar / track / 切歌键），
    // 交给控件自己的 click 处理，避免重复触发或互相抵消！
    var t = e && e.target;
    if (t && t.closest && t.closest('.bgm-toggle, #soundbar, .track[data-play]')) {
      return;
    }
    if (userPaused || !audio.paused) return;
    playInternal(currentKey, { fromUser: false });
  }

  function armUnlock() {
    if (unlockArmed || userPaused) return;
    unlockArmed = true;
    document.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    document.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    document.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  }

  /* 全局监听任意用户手势，标记手势解锁并唤醒挂起的 AudioContext */
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      userInteracted = true;
      resumeAudioContextSync();
    }, { capture: true, passive: true });
  });

  /* ---------- 播放 / 暂停 / 切换 ---------- */
  function playInternal(key, opts) {
    opts = opts || {};
    var targetKey = (key && TRACKS[key]) ? key : currentKey;
    var fromUser = !!opts.fromUser;
    lastPlayFromUser = fromUser;
    if (fromUser) {
      userInteracted = true;
      userPaused = false;
      disarmUnlock();
      resumeAudioContextSync();
    }

    var token = ++playGen;
    applyTrackSource(targetKey, false);
    audio.preload = 'auto';

    if (typeof opts.seekTo === 'number' && opts.seekTo > 0) {
      var seekPos = opts.seekTo;
      var doSeek = function () {
        if (token !== playGen) return;
        try {
          var maxT = isFinite(audio.duration) && audio.duration > 1 ? audio.duration - 0.5 : seekPos;
          audio.currentTime = Math.min(seekPos, maxT);
        } catch (e) {}
      };
      if (audio.readyState >= 1) doSeek();
      else audio.addEventListener('loadedmetadata', doSeek, { once: true });
    }

    setState('loading', TRACKS[currentKey].title);
    saveSession(true);

    var p = null;
    try {
      p = audio.play();
    } catch (err) {
      if (token === playGen) {
        if (fromUser) setState('blocked', '播放失败 · 再点一次');
        else { setState('idle'); armUnlock(); }
      }
      return;
    }

    if (p && typeof p.then === 'function') {
      p.then(function () {
        if (token !== playGen) return;
        setState('playing');
        saveSession(true);
      }).catch(function (err) {
        if (token !== playGen) return;
        // 切歌 / 立即暂停引发的 AbortError 是正常取消，绝不误报失败
        if (err && err.name === 'AbortError') return;
        if (!fromUser || (err && err.name === 'NotAllowedError')) {
          setState(audio.currentTime > 0 ? 'paused' : 'idle');
          saveSession(false);
          if (!userPaused) armUnlock();
        } else {
          // 用户明确点击后遇到瞬时加载异常：自动 reload 重试一次
          if (!opts._retried) {
            audio.load();
            setTimeout(function () {
              if (token !== playGen) return;
              playInternal(targetKey, { fromUser: true, _retried: true });
            }, 120);
          } else {
            setState('blocked', '音频加载受阻 · 再点一次');
            saveSession(false);
          }
        }
      });
    }
  }

  function play(key) {
    playInternal(key || currentKey, { fromUser: true });
  }

  function pause() {
    playGen++;
    userPaused = true;
    disarmUnlock();
    try { audio.pause(); } catch (e) {}
    setState(audio.currentTime > 0 ? 'paused' : 'idle');
    saveSession(false);
  }

  function toggle() {
    // 仅在真正播放中，或用户刚手动发起的加载中时再点才暂停；自动播放未生效时点一下必起播
    if (state === 'playing' || (state === 'loading' && lastPlayFromUser)) {
      pause();
    } else {
      play(currentKey);
    }
  }

  function step(delta) {
    var idx = TRACK_ORDER.indexOf(currentKey);
    if (idx < 0) idx = 0;
    var nextKey = TRACK_ORDER[(idx + delta + TRACK_ORDER.length) % TRACK_ORDER.length];
    play(nextKey);
  }

  function setMuted(flag) {
    audio.muted = !!flag;
    saveSession();
    emit('state');
  }

  function toggleMute() {
    setMuted(!audio.muted);
  }

  function seekRatio(ratio) {
    ratio = Math.min(1, Math.max(0, ratio));
    var dur = isFinite(audio.duration) ? audio.duration : 0;
    if (dur > 0) {
      try { audio.currentTime = ratio * dur; } catch (e) {}
    }
    emit('time');
  }

  /* ---------- 原生 Audio 事件 ---------- */
  audio.addEventListener('loadedmetadata', function () { emit('time'); });
  audio.addEventListener('durationchange', function () { emit('time'); });
  audio.addEventListener('timeupdate', function () { emit('time'); });
  audio.addEventListener('waiting', function () {
    if (!audio.paused && state === 'playing') setState('loading', TRACKS[currentKey].title);
  });
  audio.addEventListener('playing', function () {
    setState('playing');
    saveSession(true);
  });
  audio.addEventListener('pause', function () {
    if (leavingHard || audio.ended) return;
    if (state !== 'blocked') {
      setState(audio.currentTime > 0 ? 'paused' : 'idle');
    }
    saveSession(false);
  });
  audio.addEventListener('ended', function () {
    // 播完自动顺延下一首
    var idx = TRACK_ORDER.indexOf(currentKey);
    var nextKey = TRACK_ORDER[((idx < 0 ? 0 : idx) + 1) % TRACK_ORDER.length];
    playInternal(nextKey, { fromUser: false });
  });
  audio.addEventListener('error', function () {
    if (state === 'playing' || state === 'loading') {
      setState('blocked', '音频载入失败 · 再点一次');
    }
  });

  window.addEventListener('pagehide', function () {
    leavingHard = true;
    saveSession();
  });
  window.addEventListener('beforeunload', function () {
    leavingHard = true;
    saveSession();
  });
  setInterval(function () {
    if (!audio.paused && state === 'playing') saveSession(true);
  }, 2000);

  /* ---------- 初始化恢复（仅整页首次加载时执行一次；PJAX 切页不重复执行） ---------- */
  (function bootstrap() {
    var saved = loadSession();
    if (saved) {
      currentKey = saved.key;
      userPaused = !!saved.userPaused;
      if (typeof saved.muted === 'boolean') audio.muted = saved.muted;
      applyTrackSource(currentKey, false);

      var gap = saved.playing ? Math.min(2.5, Math.max(0, (Date.now() - (saved.at || Date.now())) / 1000)) : 0;
      var targetT = Math.max(0, (saved.t || 0) + gap);

      if (saved.playing && !userPaused) {
        playInternal(currentKey, { fromUser: false, seekTo: targetT });
      } else {
        if (targetT > 0.3) {
          var setIdlePos = function () {
            try { audio.currentTime = targetT; } catch (e) {}
            emit('time');
          };
          if (audio.readyState >= 1) setIdlePos();
          else audio.addEventListener('loadedmetadata', setIdlePos, { once: true });
        }
        setState(targetT > 0.3 ? 'paused' : 'idle');
      }
      return;
    }

    // 首次进站：准备默认曲目 Featherfall
    applyTrackSource(DEFAULT_KEY, false);
    if (AUTOPLAY) {
      playInternal(DEFAULT_KEY, { fromUser: false });
    } else {
      setState('idle');
    }
  })();

  /* ---------- 暴露统一接口 ---------- */
  var api = {
    audio: audio,
    tracks: TRACKS,
    order: TRACK_ORDER,
    play: play,
    pause: pause,
    toggle: toggle,
    next: function () { step(1); },
    prev: function () { step(-1); },
    setMuted: setMuted,
    toggleMute: toggleMute,
    isMuted: function () { return !!audio.muted; },
    seekRatio: seekRatio,
    getState: getSnapshot,
    isPlaying: function () { return state === 'playing' || !audio.paused; },
    getAnalyser: function () {
      var an = ensureSpectrumGraph();
      return an ? { analyser: an, data: freqData } : null;
    },
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      try { fn(getSnapshot(), 'init'); } catch (e) {}
      return function unsubscribe() {
        var idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    }
  };

  window.NCJAudio = api;
  // 兼容旧全局引用
  window.SiteBGM = {
    play: function () { api.play(); },
    pause: function () { api.pause(); },
    toggle: function () { api.toggle(); },
    isPlaying: function () { return api.isPlaying(); },
    syncUI: function () {}
  };
  window.MirrorPlayer = {
    pause: function () { api.pause(); },
    isPlaying: function () { return api.isPlaying(); },
    toggle: function () { api.toggle(); },
    next: function () { api.next(); },
    prev: function () { api.prev(); },
    getCurrentTitle: function () { return api.getState().track.title; }
  };
})();
