/* ============================================================
   顶部导航：竖屏折叠菜单
   · 宽屏（>720px）由 CSS 直接隐藏 .menu-toggle，菜单项横排带「/」分隔
   · 竖屏点三条横线展开下拉，再点 / 点空白 / 按 Esc 收起
   ============================================================ */
(function () {
  'use strict';

  var nav = document.getElementById('navbar');
  if (!nav) return;

  var btn = nav.querySelector('.menu-toggle');
  var menu = nav.querySelector('.menu');
  if (!btn || !menu) return;

  var OPEN = 'menu-open';

  function setOpen(open) {
    if (open) nav.classList.add(OPEN);
    else nav.classList.remove(OPEN);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
  }

  function close() { setOpen(false); }

  btn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    setOpen(!nav.classList.contains(OPEN));
  });

  // 点菜单项后立即收起：站内跳转会转场，避免返回时菜单还开着
  menu.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (a) close();
  });

  // 点导航以外的区域 / 按 Esc 收起
  document.addEventListener('click', function (e) {
    if (!nav.contains(e.target)) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.keyCode === 27) {
      if (nav.classList.contains(OPEN) && menu.contains(document.activeElement)) btn.focus();
      close();
    }
  });

  // 拉宽窗口回到宽屏时自动收起，避免留下一个不可见但占着状态的菜单
  var mq = window.matchMedia('(max-width: 720px)');
  function onChange() { if (!mq.matches) close(); }
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);

  // 顶部 1px 极简滚动进度细线（纯 transform scaleX，零回流）
  var prog = document.createElement('span');
  prog.className = 'nav-progress';
  prog.setAttribute('aria-hidden', 'true');
  nav.appendChild(prog);

  var backTop = document.getElementById('backTop');
  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // 跳到主内容：除锚点滚动外，把键盘焦点也交给 <main>
  var skipLink = document.querySelector('.skip-link');
  if (skipLink) {
    skipLink.addEventListener('click', function (e) {
      var main = document.getElementById('mainContent');
      if (!main) return;
      e.preventDefault();
      main.focus();
      try {
        history.replaceState(null, '', '#mainContent');
      } catch (err) {}
    });
  }

  var pTicking = false;
  function updateProgress() {
    pTicking = false;
    var docEl = document.documentElement;
    var sy = window.scrollY || docEl.scrollTop || 0;
    var max = (docEl.scrollHeight || document.body.scrollHeight) - window.innerHeight;
    if (backTop) {
      backTop.classList.toggle('is-shown', sy > 420);
    }
    if (max <= 8) {
      prog.style.opacity = '0';
      prog.style.transform = 'scaleX(0)';
      return;
    }
    var p = Math.min(1, Math.max(0, sy / max));
    prog.style.opacity = p > 0.003 ? '1' : '0';
    prog.style.transform = 'scaleX(' + p.toFixed(4) + ')';
  }

  window.addEventListener('scroll', function () {
    if (!pTicking) {
      pTicking = true;
      requestAnimationFrame(updateProgress);
    }
  }, { passive: true });
  window.addEventListener('resize', updateProgress, { passive: true });
  window.addEventListener('load', updateProgress);
  updateProgress();

  // 供 PJAX 切换页面时同步导航栏品牌链接、菜单激活态与进度条（不破坏常驻的 .bgm-toggle）
  window.NCJNav = {
    updateProgress: updateProgress,
    close: close,
    sync: function (targetDoc) {
      close();
      if (!targetDoc) return;

      var curBrand = nav.querySelector('.brand');
      var nextBrand = targetDoc.querySelector('.navbar .brand');
      if (curBrand && nextBrand) {
        curBrand.setAttribute('href', nextBrand.getAttribute('href') || '#top');
        if (nextBrand.getAttribute('aria-label')) {
          curBrand.setAttribute('aria-label', nextBrand.getAttribute('aria-label'));
        }
      }

      var curLinks = menu.querySelectorAll('a');
      var nextLinks = targetDoc.querySelectorAll('#siteMenu a');
      for (var i = 0; i < curLinks.length && i < nextLinks.length; i++) {
        curLinks[i].setAttribute('href', nextLinks[i].getAttribute('href') || '#');
        curLinks[i].className = nextLinks[i].className || '';
        if (nextLinks[i].hasAttribute('aria-current')) {
          curLinks[i].setAttribute('aria-current', nextLinks[i].getAttribute('aria-current'));
        } else {
          curLinks[i].removeAttribute('aria-current');
        }
      }

      if (window.NCJBgmUI && window.NCJBgmUI.place) {
        window.NCJBgmUI.place();
      }
      updateProgress();
    }
  };
})();
