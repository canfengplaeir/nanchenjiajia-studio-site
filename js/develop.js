/* ============================================================
   develop.js — 「黑白显影」聚光画廊
   · 作品墙与 ARCHIVE 图片册默认是单色纸面，指针/触摸经过的地方
     通过叠在灰度底图上的彩色图层与径向遮罩，显出原画色彩
   · 仅改当前卡片的 CSS 变量（按帧合并），离开即淡回黑白；也支持键盘焦点
   ============================================================ */
(function () {
  'use strict';

  function initDevelop(ctx) {
    var doc = document;
    var zones = [
      { root: doc.querySelector('.works-grid'), cards: '.work' },
      { root: doc.querySelector('.arc-gal-rows'), cards: '.arc-gal-item' }
    ].filter(function (zone) { return !!zone.root; });
    if (!zones.length) return null;

    var signal = ctx && ctx.signal;
    var addOpts = signal ? { passive: true, signal: signal } : { passive: true };
    var cleanups = [];

    zones.forEach(function (zone) {
      var active = null;
      var queued = null;
      var raf = 0;

      function apply() {
        raf = 0;
        if (!queued) return;
        var e = queued;
        queued = null;
        var card = e.target && e.target.closest ? e.target.closest(zone.cards) : null;
        if (!card || !zone.root.contains(card)) {
          if (active) active.classList.remove('is-developing');
          active = null;
          return;
        }

        if (active !== card) {
          if (active) active.classList.remove('is-developing');
          active = card;
          card.classList.add('is-developing');
        }

        var r = card.getBoundingClientRect();
        if (!r.width || !r.height) return;
        var x = Math.max(0, Math.min(r.width, e.clientX - r.left));
        var y = Math.max(0, Math.min(r.height, e.clientY - r.top));
        card.style.setProperty('--spot-x', x.toFixed(1) + 'px');
        card.style.setProperty('--spot-y', y.toFixed(1) + 'px');
        // 光斑随卡片短边缩放，小图与大图都不会被整片照亮
        var radius = Math.max(78, Math.min(172, Math.min(r.width, r.height) * 0.64));
        card.style.setProperty('--spot-r', radius.toFixed(0) + 'px');
      }

      function onMove(e) {
        queued = e;
        if (!raf) raf = requestAnimationFrame(apply);
      }

      function onLeave(e) {
        if (e && e.relatedTarget && zone.root.contains(e.relatedTarget)) return;
        queued = null;
        if (active) active.classList.remove('is-developing');
        active = null;
      }

      zone.root.addEventListener('pointermove', onMove, addOpts);
      zone.root.addEventListener('pointerdown', onMove, addOpts);
      zone.root.addEventListener('pointerover', onMove, addOpts);
      zone.root.addEventListener('pointerout', onLeave, addOpts);
      zone.root.addEventListener('pointercancel', onLeave, addOpts);
      zone.root.addEventListener('pointerleave', onLeave, addOpts);

      cleanups.push(function () {
        if (raf) cancelAnimationFrame(raf);
        if (active) active.classList.remove('is-developing');
      });
    });

    return function cleanup() {
      while (cleanups.length) cleanups.pop()();
    };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('develop', initDevelop);
  } else {
    initDevelop({});
  }
})();
