/* ============================================================
   typewriter-sfx.js — 老式打字机 Web Audio 现场合成音效（零外部音频文件）
   由首页「关于我」代码块（script.js）与 ARCHIVE 页（archive.js）共用：
     · 铅字击打：带通白噪 + 高频高通，极短衰减 → 「嗒」
     · 字杆回弹：下滑三角波 → 闷闷的「笃」
     · 回车铃：双频正弦长衰减 → 「叮咚」
   浏览器限制无手势出声：自动监听首次交互解锁，未解锁前静默跳过、不报错。
   ============================================================ */
(function () {
  'use strict';

  function createTypist() {
    var AC = window.AudioContext || window.webkitAudioContext;
    var api = { clack: function () {}, bell: function () {}, unlock: function () {} };
    if (!AC) return api;

    var ctx = null;
    var master = null;
    var noiseBuf = null;

    function build() {
      if (ctx) return ctx;
      try { ctx = new AC(); } catch (e) { return null; }
      var g = ctx.createGain();
      g.gain.value = 0.15;
      g.connect(ctx.destination);
      master = g;

      var len = Math.floor(ctx.sampleRate * 0.2);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return ctx;
    }

    function ready() {
      if (!build()) return false;
      if (ctx.state === 'running') return true;
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return false;
    }

    api.unlock = function () {
      if (!build()) return;
      if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
    };

    api.clack = function (level) {
      if (!ready()) return;
      try {
        level = level || 1;
        var t = ctx.currentTime + 0.001 + Math.random() * 0.005;

        // 1) 铅字击打
        var src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.playbackRate.value = 0.85 + Math.random() * 0.4;

        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 2000 + Math.random() * 1600;
        bp.Q.value = 1.3;

        var hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 800;

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime((0.42 + Math.random() * 0.3) * level, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);

        src.connect(bp); bp.connect(hp); hp.connect(g); g.connect(master);
        src.start(t); src.stop(t + 0.09);

        // 2) 字杆落下的闷响
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(210 + Math.random() * 50, t);
        o.frequency.exponentialRampToValueAtTime(92, t + 0.05);

        var g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.linearRampToValueAtTime(0.11 * level, t + 0.004);
        g2.gain.exponentialRampToValueAtTime(0.0004, t + 0.06);

        o.connect(g2); g2.connect(master);
        o.start(t); o.stop(t + 0.08);
      } catch (e) {}
    };

    api.bell = function () {
      if (!ready()) return;
      try {
        var t = ctx.currentTime + 0.005;
        [1318.5, 1975.5].forEach(function (f, i) {
          var o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = f;
          var g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.07 / (i + 1), t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0003, t + 0.9);
          o.connect(g); g.connect(master);
          o.start(t); o.stop(t + 0.95);
        });
      } catch (e) {}
    };

    var events = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    function wake() {
      api.unlock();
      events.forEach(function (ev) {
        document.removeEventListener(ev, wake, true);
      });
    }
    events.forEach(function (ev) {
      document.addEventListener(ev, wake, { capture: true, passive: true });
    });

    return api;
  }

  window.NCJTypeSFX = createTypist();
})();
