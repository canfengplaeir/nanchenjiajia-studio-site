/* ============================================================
   bgm.js — 顶部导航栏全局播放/频谱按钮（持久化驻留 #navbar）
   只做纯 UI 视图绑定，全部播放状态统一由 window.NCJAudio 驱动：
     · 任意页面（含 STUDIO）点此按钮都是直接播放/暂停当前激活曲目，不再冲突
     · PJAX 跨页切页时按钮与音频均不销毁，频谱跳动与音乐全程连贯不断档
   ============================================================ */
(function () {
  'use strict';

  function init() {
    var menu = document.querySelector('.navbar .menu') || document.querySelector('.menu');
    if (!menu) return;
    if (document.querySelector('.bgm-toggle')) return;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bgm-toggle';
    btn.setAttribute('aria-label', '网站音乐：播放');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = 'Featherfall — Aaron Cherof, Minecraft';
    btn.setAttribute('data-tip', 'Featherfall — Aaron Cherof, Minecraft');
    btn.innerHTML =
      '<span class="bgm-tri" aria-hidden="true"></span>' +
      '<span class="bgm-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';

    var navbar = document.querySelector('.navbar');
    var narrowMQ = window.matchMedia('(max-width: 720px)');
    function placeBtn() {
      var curMenu = document.querySelector('.navbar .menu') || menu;
      if (narrowMQ.matches && navbar) {
        if (btn.parentNode !== navbar) navbar.appendChild(btn);
      } else if (curMenu && btn.parentNode !== curMenu) {
        curMenu.insertBefore(btn, curMenu.firstElementChild);
      }
    }
    placeBtn();
    if (narrowMQ.addEventListener) narrowMQ.addEventListener('change', placeBtn);
    else if (narrowMQ.addListener) narrowMQ.addListener(placeBtn);

    /* ---- 三角 ⇄ 迷你频谱 GSAP 形变动画 ---- */
    var gsapOK = !!(window.gsap && window.gsap.to);
    var tri    = btn.querySelector('.bgm-tri');
    var bars   = btn.querySelector('.bgm-bars');
    var barItems = bars ? Array.prototype.slice.call(bars.querySelectorAll('i')) : [];
    var loopTweens = [];
    var toggleTL = null;
    var lastPlaying = false;

    if (gsapOK) {
      btn.classList.add('is-gsap');
      gsap.set(tri,  { autoAlpha: 1, scale: 1, rotate: 0 });
      gsap.set(bars, { autoAlpha: 0, scale: 0.6 });
      gsap.set(barItems, { scaleY: 0 });
    }

    function startBarsLoop() {
      if (!gsapOK) return;
      stopBarsLoop();
      barItems.forEach(function (bar, i) {
        loopTweens.push(gsap.to(bar, {
          scaleY: 'random(0.2, 1)',
          duration: 0.42 + Math.random() * 0.42,
          repeat: -1,
          yoyo: true,
          repeatDelay: 0.04,
          ease: 'sine.inOut',
          delay: i * 0.04
        }));
      });
    }
    function stopBarsLoop() {
      loopTweens.forEach(function (t) { if (t) t.kill(); });
      loopTweens = [];
    }

    function animateToggle(playing) {
      if (!gsapOK) return;
      if (toggleTL) { toggleTL.kill(); toggleTL = null; }
      stopBarsLoop();
      gsap.killTweensOf([tri, bars].concat(barItems));

      if (playing) {
        gsap.set(barItems, { scaleY: 0 });
        toggleTL = gsap.timeline()
          .to(tri, { autoAlpha: 0, scale: 0.2, rotate: -110, duration: 0.22, ease: 'power2.in' })
          .fromTo(bars, { autoAlpha: 0, scale: 0.6 },
            { autoAlpha: 1, scale: 1, duration: 0.34, ease: 'back.out(2.4)' }, '-=0.08')
          .fromTo(barItems, { scaleY: 0 },
            { scaleY: 1, duration: 0.34, ease: 'back.out(3)', stagger: 0.03 }, '-=0.3')
          .add(startBarsLoop);
      } else {
        toggleTL = gsap.timeline()
          .to(barItems, { scaleY: 0, duration: 0.2, ease: 'power2.in', stagger: 0.02 })
          .to(bars, { autoAlpha: 0, scale: 0.6, duration: 0.2, ease: 'power2.in' }, '-=0.1')
          .fromTo(tri, { autoAlpha: 0, scale: 0.2, rotate: 110 },
            { autoAlpha: 1, scale: 1, rotate: 0, duration: 0.4, ease: 'back.out(2.6)' }, '-=0.12');
      }
    }

    function render(snap) {
      var playing = !!snap.playing;
      var loading = !!snap.loading;
      var label = (snap.track && snap.track.title) ? snap.track.title : '音乐';
      btn.classList.toggle('is-playing', playing);
      btn.classList.toggle('is-loading', loading);
      btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      btn.title = (playing ? '正在播放：' : (loading ? '加载中：' : '点击播放：')) + label;
      btn.setAttribute('data-tip', label);
      btn.setAttribute('aria-label', playing ? ('正在播放 ' + label + '，点击暂停') : ('点击播放 ' + label));
      if (playing !== lastPlaying) {
        lastPlaying = playing;
        animateToggle(playing);
      }
    }

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (window.NCJAudio) window.NCJAudio.toggle();
    });

    if (window.NCJAudio) {
      window.NCJAudio.subscribe(function (snap, ev) {
        if (ev === 'init' || ev === 'state') render(snap);
      });
    }

    window.NCJBgmUI = { place: placeBtn };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
