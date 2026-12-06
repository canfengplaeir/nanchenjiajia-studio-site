/* ============================================================
   motion.js — 全站黑白极简微动效与物理交互系统
   严格保持纯黑/线稿白美学，不引入任何多余色彩，全部遵循 prefers-reduced-motion：
     1) 桌面端极简光环随动光标（静止即停帧，零常驻 CPU 消耗；悬浮元素柔和形变 + 微标签）
     2) 磁吸微回弹（Logo / BGM / 切换按钮 / 联系图标 / 灯箱控制键）
     3) 暗面卡片单色追光质感（.gh-repo / .gh-graph-wrap / .about-avatar）
     4) STUDIO 专辑封面细腻 3D 微倾 + 单色高光扫掠
     5) 导航栏滚动沉降态 + 分区表头与友情链接页脚滚动编排入场
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var FINE_POINTER = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  var HAS_GSAP = typeof window.gsap !== 'undefined';

  /* ---------- 1. 导航栏滚动沉降态（轻微加深毛玻璃与顶部光泽） ---------- */
  var navbar = doc.getElementById('navbar');
  if (navbar) {
    var navTicking = false;
    function syncNavScroll() {
      navTicking = false;
      var y = window.scrollY || doc.documentElement.scrollTop || 0;
      navbar.classList.toggle('is-scrolled', y > 24);
    }
    window.addEventListener('scroll', function () {
      if (!navTicking) {
        navTicking = true;
        requestAnimationFrame(syncNavScroll);
      }
    }, { passive: true });
    syncNavScroll();
  }

  if (REDUCE) return;

  /* ---------- 2. 桌面端极简随动光环光标（不隐藏系统指针，保留精准手感） ---------- */
  if (FINE_POINTER) {
    var ring = doc.createElement('div');
    ring.className = 'ncj-cursor';
    ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = '<span class="ncj-cursor-label"></span>';
    doc.body.appendChild(ring);

    var labelEl = ring.querySelector('.ncj-cursor-label');
    var tx = -200, ty = -200;
    var cx = -200, cy = -200;
    var visible = false;
    var raf = 0;

    function tickCursor() {
      cx += (tx - cx) * 0.17;
      cy += (ty - cy) * 0.17;
      ring.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';

      if (Math.abs(tx - cx) > 0.15 || Math.abs(ty - cy) > 0.15) {
        raf = requestAnimationFrame(tickCursor);
      } else {
        cx = tx;
        cy = ty;
        ring.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';
        raf = 0;
      }
    }

    function kickCursor() {
      if (!raf && !doc.hidden) raf = requestAnimationFrame(tickCursor);
    }

    function classifyTarget(el) {
      if (!el || !el.closest) return { mode: '', label: '' };
      if (el.closest('.work-lb-close, .work-lb-nav')) return { mode: 'link', label: '' };
      if (el.closest('.work, .arc-gal-item')) return { mode: 'media', label: 'VIEW' };
      if (el.closest('.track[data-play]')) return { mode: 'media', label: 'PLAY' };
      if (el.closest('.gh-repo, .hi-card')) return { mode: 'media', label: 'OPEN' };
      if (el.closest('a, button, .soundbar, [role="button"], [role="tab"]')) {
        return { mode: 'link', label: '' };
      }
      return { mode: '', label: '' };
    }

    var lastMode = '', lastLabel = '';
    function updateCursorMode(target) {
      var info = classifyTarget(target);
      if (info.mode !== lastMode) {
        ring.classList.toggle('is-link', info.mode === 'link');
        ring.classList.toggle('is-media', info.mode === 'media');
        lastMode = info.mode;
      }
      if (info.label !== lastLabel) {
        labelEl.textContent = info.label;
        lastLabel = info.label;
      }
    }

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      tx = e.clientX;
      ty = e.clientY;
      if (!visible) {
        cx = tx;
        cy = ty;
        visible = true;
        ring.classList.add('is-on');
      }
      updateCursorMode(e.target);
      kickCursor();
    }, { passive: true });

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      ring.classList.add('is-down');
    }, { passive: true });

    window.addEventListener('pointerup', function () {
      ring.classList.remove('is-down');
    }, { passive: true });

    doc.addEventListener('mouseleave', function () {
      visible = false;
      ring.classList.remove('is-on', 'is-down', 'is-link', 'is-media');
      lastMode = '';
      lastLabel = '';
    });

    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
    });
  }

  /* ---------- 3. 磁吸微回弹（通过独立 CSS 变量或子图标位移，绝不与现有 transform 冲突） ---------- */
  if (FINE_POINTER) {
    function bindMagnetic(selector, strength, targetChild) {
      doc.querySelectorAll(selector).forEach(function (el) {
        if (el.dataset.magBound) return;
        el.dataset.magBound = '1';
        var host = targetChild ? el.querySelector(targetChild) : el;
        if (!host) return;

        el.addEventListener('pointermove', function (e) {
          var r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          var dx = ((e.clientX - r.left) / r.width - 0.5) * 2;
          var dy = ((e.clientY - r.top) / r.height - 0.5) * 2;
          var mx = (dx * strength).toFixed(2) + 'px';
          var my = (dy * strength).toFixed(2) + 'px';
          host.style.setProperty('--mx', mx);
          host.style.setProperty('--my', my);
        }, { passive: true });

        el.addEventListener('pointerleave', function () {
          host.style.setProperty('--mx', '0px');
          host.style.setProperty('--my', '0px');
        });
      });
    }

    function initMagnetics() {
      bindMagnetic('.logo', 5);
      bindMagnetic('.bgm-toggle', 4);
      bindMagnetic('.works-shuffle', 4);
      bindMagnetic('.arc-soc', 4.5, 'svg');
      bindMagnetic('.ps-bar', 3.5);
      bindMagnetic('.gs-bar', 3.5);
      bindMagnetic('.back-top', 5);
    }

    initMagnetics();
    // 动态注入的按钮（如 bgm-toggle / ps-bar / gs-bar）在下一帧补挂
    setTimeout(initMagnetics, 350);
  }

  /* ---------- 4. 暗面卡片单色追光质感（事件委托，支持动态重建的 .gh-repo） ---------- */
  if (FINE_POINTER) {
    var SPOT_SEL = '.gh-repo, .gh-graph-wrap, .about-avatar, .hi-card';
    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var card = e.target && e.target.closest ? e.target.closest(SPOT_SEL) : null;
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--sx', (e.clientX - r.left).toFixed(1) + 'px');
      card.style.setProperty('--sy', (e.clientY - r.top).toFixed(1) + 'px');
    }, { passive: true });
  }

  /* ---------- 5. STUDIO 专辑封面细腻 3D 微倾 + 单色高光扫掠 ---------- */
  function bindAlbumTilt() {
    if (!FINE_POINTER) return;
    var cover = doc.querySelector('.album-cover');
    if (!cover || cover.dataset.tiltBound) return;
    cover.dataset.tiltBound = '1';

    var sheen = cover.querySelector('.album-cover-sheen');
    if (!sheen) {
      sheen = doc.createElement('span');
      sheen.className = 'album-cover-sheen';
      sheen.setAttribute('aria-hidden', 'true');
      cover.appendChild(sheen);
    }

    cover.addEventListener('pointermove', function (e) {
      var r = cover.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      var rx = ((0.5 - py) * 7.5).toFixed(2);
      var ry = ((px - 0.5) * 7.5).toFixed(2);
      cover.style.setProperty('--rx', rx + 'deg');
      cover.style.setProperty('--ry', ry + 'deg');
      cover.style.setProperty('--glx', (px * 100).toFixed(1) + '%');
      cover.style.setProperty('--gly', (py * 100).toFixed(1) + '%');
      cover.classList.add('is-tilting');
    }, { passive: true });

    cover.addEventListener('pointerleave', function () {
      cover.classList.remove('is-tilting');
      cover.style.setProperty('--rx', '0deg');
      cover.style.setProperty('--ry', '0deg');
    });
  }
  bindAlbumTilt();

  /* ---------- 6. 分区标题与友情链接页脚滚动编排入场 ---------- */
  function initScrollReveals() {
    if (!HAS_GSAP || !window.ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);

    doc.querySelectorAll('.works-head, .arc-gal-head').forEach(function (head) {
      if (head.dataset.revealBound) return;
      head.dataset.revealBound = '1';
      head.classList.add('has-reveal');
      gsap.fromTo(head,
        { y: 18, autoAlpha: 0 },
        {
          y: 0, autoAlpha: 1, duration: 0.75, ease: 'power3.out',
          clearProps: 'transform',
          scrollTrigger: {
            trigger: head,
            start: 'top 88%',
            once: true,
            onEnter: function () { head.classList.add('is-revealed'); }
          }
        });
    });

    doc.querySelectorAll('.home-index').forEach(function (idxEl) {
      if (idxEl.dataset.revealBound) return;
      idxEl.dataset.revealBound = '1';
      var cards = idxEl.querySelectorAll('.hi-card');
      if (!cards.length) return;
      gsap.set(cards, { y: 18, autoAlpha: 0 });
      gsap.to(cards, {
        y: 0, autoAlpha: 1, duration: 0.65, ease: 'power3.out', stagger: 0.09,
        clearProps: 'transform',
        scrollTrigger: { trigger: idxEl, start: 'top 90%', once: true }
      });
    });

    doc.querySelectorAll('.footer--links').forEach(function (foot) {
      if (foot.dataset.revealBound) return;
      foot.dataset.revealBound = '1';
      var head = foot.querySelector('.fl-head');
      var cols = foot.querySelectorAll('.fl-col');
      var copy = foot.querySelector('.fl-copy');
      var targets = [];
      if (head) targets.push(head);
      cols.forEach(function (c) { targets.push(c); });
      if (copy) targets.push(copy);
      if (!targets.length) return;

      gsap.set(targets, { y: 20, autoAlpha: 0 });
      gsap.timeline({
        scrollTrigger: {
          trigger: foot,
          start: 'top 86%',
          once: true
        }
      })
        .to(head, { y: 0, autoAlpha: 1, duration: 0.65, ease: 'power3.out', clearProps: 'transform' }, 0)
        .to(cols, { y: 0, autoAlpha: 1, duration: 0.65, ease: 'power3.out', stagger: 0.08, clearProps: 'transform' }, 0.12)
        .to(copy, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'power2.out', clearProps: 'transform' }, 0.35);
    });
  }
  initScrollReveals();
  if (HAS_GSAP && window.ScrollTrigger) {
    window.addEventListener('load', function () { ScrollTrigger.refresh(); });
  }

  /* 对外暴露微调接口，供动态 DOM 挂载或 PJAX 切页后复用 */
  window.NCJMotion = {
    refreshMagnetics: function () {
      if (!FINE_POINTER) return;
      doc.querySelectorAll('.work-lb-close, .work-lb-nav').forEach(function (el) {
        if (el.dataset.magBound) return;
        el.dataset.magBound = '1';
        el.addEventListener('pointermove', function (e) {
          var r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          var dx = ((e.clientX - r.left) / r.width - 0.5) * 2;
          var dy = ((e.clientY - r.top) / r.height - 0.5) * 2;
          el.style.setProperty('--mx', (dx * 4).toFixed(2) + 'px');
          el.style.setProperty('--my', (dy * 4).toFixed(2) + 'px');
        }, { passive: true });
        el.addEventListener('pointerleave', function () {
          el.style.setProperty('--mx', '0px');
          el.style.setProperty('--my', '0px');
        });
      });
    },
    refreshPage: function () {
      if (navbar) navbar.classList.toggle('is-scrolled', (window.scrollY || 0) > 24);
      if (typeof ring !== 'undefined' && ring) {
        ring.classList.remove('is-link', 'is-media', 'is-down');
        if (typeof labelEl !== 'undefined' && labelEl) labelEl.textContent = '';
        lastMode = '';
        lastLabel = '';
      }
      if (typeof initMagnetics === 'function') {
        initMagnetics();
        setTimeout(initMagnetics, 220);
      }
      bindAlbumTilt();
      initScrollReveals();
    }
  };
})();
