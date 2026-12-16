/* ============================================================
   worlds.js — 首页「三重世界」横向滚动故事
   · 宽屏 + 允许动效：垂直滚动被翻译成横向翻页的粘性画廊
   · 触屏 / 窄屏 / prefers-reduced-motion：退回为纵向章节，无脚本也完整可读
   ============================================================ */
(function () {
  'use strict';

  function initWorlds(ctx) {
    var sec = document.querySelector('.worlds');
    var track = document.getElementById('worldsTrack');
    if (!sec || !track) return null;

    var panels = [].slice.call(track.querySelectorAll('.world-panel'));
    if (!panels.length) return null;
    var bar = document.getElementById('worldsBar');
    var idxEl = document.getElementById('worldsIdx');
    var nameEl = document.getElementById('worldsName');
    var dots = [].slice.call(sec.querySelectorAll('.wf-dots i'));
    var names = panels.map(function (p) { return p.getAttribute('data-world-name') || ''; });
    var mq = window.matchMedia('(min-width: 1025px) and (prefers-reduced-motion: no-preference)');
    var signal = ctx && ctx.signal;
    var sigOpt = signal ? { signal: signal } : undefined;
    var sigPassive = signal ? { passive: true, signal: signal } : { passive: true };

    var horizontal = false;
    var raf = 0;
    var cur = 0, target = 0;
    var maxTrack = 1;
    var activeIdx = -1;
    var resizeTimer = 0;

    function setActive(idx) {
      if (idx === activeIdx) return;
      activeIdx = idx;
      if (idxEl) idxEl.textContent = idx < 9 ? '0' + (idx + 1) : String(idx + 1);
      if (nameEl) nameEl.textContent = names[idx] || '';
      for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('is-on', i === idx);
      sec.setAttribute('data-active-world', names[idx] || '');
    }

    function render(p) {
      track.style.transform = 'translate3d(' + (-p * maxTrack).toFixed(2) + 'px,0,0)';
      if (bar) bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      var center = window.innerWidth * 0.5;
      var best = 0, bestDist = Infinity;
      for (var i = 0; i < panels.length; i++) {
        var c = panels[i].offsetLeft + panels[i].offsetWidth * 0.5 - p * maxTrack;
        var d = Math.abs(c - center);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      setActive(best);
    }

    function measure() {
      if (!horizontal) return;
      maxTrack = Math.max(1, track.scrollWidth - window.innerWidth);
    }

    function pullTarget() {
      var rect = sec.getBoundingClientRect();
      var span = sec.offsetHeight - window.innerHeight;
      var t = span > 0 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;
      target = t;
    }

    function tick() {
      raf = 0;
      cur += (target - cur) * 0.16;
      if (Math.abs(target - cur) < 0.0007) cur = target;
      render(cur);
      if (cur !== target) raf = requestAnimationFrame(tick);
    }

    function kick() {
      if (!raf) raf = requestAnimationFrame(tick);
    }

    function readScroll() {
      if (!horizontal) return;
      pullTarget();
      kick();
    }

    function enable() {
      if (horizontal) return;
      horizontal = true;
      sec.classList.add('is-horizontal');
      measure();
      pullTarget();
      cur = target;
      render(cur);
    }

    function disable() {
      if (!horizontal) return;
      horizontal = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      sec.classList.remove('is-horizontal');
      track.style.transform = '';
      if (bar) bar.style.transform = '';
      activeIdx = -1;
    }

    function syncLayout() {
      if (mq.matches) enable(); else disable();
    }

    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (!mq.matches) return;
        measure();
        pullTarget();
        cur = target;
        render(cur);
      }, 120);
    }

    function onFocusIn(e) {
      if (!horizontal) return;
      var panel = e.target && e.target.closest ? e.target.closest('.world-panel') : null;
      if (!panel) return;
      var panelCenter = panel.offsetLeft + panel.offsetWidth * 0.5;
      var shift = Math.min(1, Math.max(0, (panelCenter - window.innerWidth * 0.5) / maxTrack));
      var top = sec.getBoundingClientRect().top + window.scrollY + shift * (sec.offsetHeight - window.innerHeight);
      window.scrollTo({ top: top, behavior: 'smooth' });
    }

    window.addEventListener('scroll', readScroll, sigPassive);
    window.addEventListener('resize', onResize, sigOpt);
    track.addEventListener('focusin', onFocusIn, sigOpt);
    if (mq.addEventListener) mq.addEventListener('change', syncLayout, sigOpt);
    else if (mq.addListener) mq.addListener(syncLayout);

    syncLayout();
    activeIdx = -1;

    return function cleanup() {
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      if (mq.removeEventListener) mq.removeEventListener('change', syncLayout);
      else if (mq.removeListener) mq.removeListener(syncLayout);
      sec.classList.remove('is-horizontal');
      track.style.transform = '';
      if (bar) bar.style.transform = '';
    };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('worlds', initWorlds);
  } else {
    initWorlds({});
  }
})();
