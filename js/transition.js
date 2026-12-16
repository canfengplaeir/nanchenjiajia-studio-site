/* ============================================================
   transition.js — 轻量无刷新转场（PJAX）+ 统一页面生命周期（window.NCJPage）
   · 在 http(s):// 环境下拦截站内页面切换：黑幕淡入同时并行 fetch 目标页 HTML，
     替换 #pjaxRoot 内容并清理旧页定时器/监听/rAF/ScrollTrigger，再挂载新页模块。
   · 全程不刷新 window，window.NCJAudio 持久化音频 0 毫秒不断音！
   · 支持浏览器前进/后退（popstate）；在 file:// 或网络异常时自动优雅降级为整页跳转。
   ============================================================ */
(function () {
  'use strict';

  var LEAVE_KEY = 'ncj:leaving';
  var veil = document.getElementById('pageVeil');
  var root = document.documentElement;
  root.classList.add('js-on');

  /* ---------- 1. 页面生命周期与模块注册中心（window.NCJPage） ---------- */
  var modules = {};
  var cleanups = [];
  var loadedScripts = {};
  var deferModuleRun = false;
  var currentAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;

  function scanLoadedScripts() {
    document.querySelectorAll('script[src]').forEach(function (s) {
      var src = (s.getAttribute('src') || '').split('?')[0];
      if (src) loadedScripts[src] = true;
    });
  }
  scanLoadedScripts();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanLoadedScripts, { once: true });
  }

  function makeCtx() {
    return {
      signal: currentAbort ? currentAbort.signal : undefined,
      onCleanup: registerCleanup
    };
  }

  function registerCleanup(fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  }

  function runModule(name) {
    var initFn = modules[name];
    if (typeof initFn !== 'function') return;
    try {
      var ret = initFn(makeCtx());
      if (typeof ret === 'function') cleanups.push(ret);
    } catch (err) {
      if (window.console && console.error) console.error('[NCJPage] module error:', name, err);
    }
  }

  function teardownPage() {
    // 1) 执行旧页注册的所有清理函数（停 rAF / 定时器 / Observer / ticker）
    while (cleanups.length) {
      var fn = cleanups.pop();
      try { fn(); } catch (e) {}
    }
    // 2) 一键释放通过 ctx.signal 绑定的所有 window/document 事件监听
    if (currentAbort) {
      try { currentAbort.abort(); } catch (e) {}
      currentAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    }
    // 3) 清理所有旧页 ScrollTrigger 与挂在 body 上的旧灯箱
    if (window.ScrollTrigger && window.ScrollTrigger.getAll) {
      try {
        window.ScrollTrigger.getAll().forEach(function (st) { st.kill(); });
      } catch (e) {}
    }
    document.querySelectorAll('.work-lb').forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    document.body.classList.remove('lb-on');
    root.classList.remove('gal-on', 'is-intro', 'is-entering');
    root.style.scrollBehavior = '';
  }

  window.NCJPage = {
    define: function (name, initFn) {
      if (document.currentScript && document.currentScript.getAttribute('src')) {
        var curSrc = document.currentScript.getAttribute('src').split('?')[0];
        if (curSrc) loadedScripts[curSrc] = true;
      }
      modules[name] = initFn;
      if (!deferModuleRun) runModule(name);
    },
    onCleanup: registerCleanup,
    getSignal: function () { return currentAbort ? currentAbort.signal : undefined; }
  };

  /* 各页面按顺序需要的脚本与模块列表 */
  var PAGE_MANIFEST = {
    home: {
      scripts: ['js/particles.js?v=5', 'js/script.js?v=65', 'js/worlds.js?v=2'],
      modules: ['particles', 'home', 'worlds']
    },
    studio: {
      scripts: ['js/particles.js?v=5', 'js/ribbon.js?v=7', 'js/works-list.js?v=3', 'js/works.js?v=12', 'js/studio.js?v=5', 'js/develop.js?v=1'],
      modules: ['particles', 'ribbon', 'works', 'studio', 'develop']
    },
    github: {
      scripts: ['js/contours.js?v=2', 'js/github.js?v=19', 'js/github-anim.js?v=3'],
      modules: ['contours', 'github', 'githubAnim']
    },
    archive: {
      scripts: ['js/particles.js?v=5', 'js/archive.js?v=50', 'js/gallery-list.js?v=2', 'js/gallery.js?v=12', 'js/develop.js?v=1'],
      modules: ['particles', 'archive', 'gallery', 'develop']
    }
  };

  function loadScriptOnce(srcWithQuery) {
    var clean = srcWithQuery.split('?')[0];
    if (loadedScripts[clean]) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = srcWithQuery;
      s.async = false;
      s.onload = function () { loadedScripts[clean] = true; resolve(); };
      s.onerror = function () { reject(new Error('Failed to load ' + srcWithQuery)); };
      document.body.appendChild(s);
    });
  }

  function loadScriptsSequential(list) {
    return list.reduce(function (p, src) {
      return p.then(function () { return loadScriptOnce(src); });
    }, Promise.resolve());
  }

  function detectPageKey(doc) {
    var container = doc.getElementById('pjaxRoot');
    if (container && container.getAttribute('data-page')) {
      return container.getAttribute('data-page');
    }
    if (doc.querySelector('.music-page')) return 'studio';
    if (doc.querySelector('.gh-page')) return 'github';
    if (doc.querySelector('.archive-page')) return 'archive';
    return 'home';
  }

  /* ---------- 2. 首次进入新页面：黑幕淡出 ---------- */
  if (veil) {
    var wasLeaving = false;
    try {
      wasLeaving = sessionStorage.getItem(LEAVE_KEY) === '1';
      sessionStorage.removeItem(LEAVE_KEY);
    } catch (e) {}

    if (wasLeaving) {
      var fadeOutInitial = function () {
        root.classList.remove('veil-on');
        veil.classList.add('is-on');
        requestAnimationFrame(function () {
          veil.classList.remove('is-on');
        });
      };
      requestAnimationFrame(function () { requestAnimationFrame(fadeOutInitial); });
      setTimeout(fadeOutInitial, 120);
    } else {
      root.classList.remove('veil-on');
    }
  }

  /* ---------- 3. 无刷新 PJAX 转场核心 ---------- */
  var CAN_PJAX = (location.protocol === 'http:' || location.protocol === 'https:') &&
                 typeof window.fetch === 'function' &&
                 typeof window.DOMParser === 'function' &&
                 !!(window.history && window.history.pushState);

  var FADE_MS = 220;
  var navGen = 0;
  var pageCache = {};
  var pendingFetches = {};
  var preloadedScripts = {};

  function sameSite(href) {
    var a = document.createElement('a');
    a.href = href;
    if (a.target === '_blank') return false;
    if (a.protocol === 'http:' || a.protocol === 'https:') {
      return a.host === location.host;
    }
    return a.protocol === 'file:' || a.protocol === '';
  }

  function isPlainClick(e) {
    return !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey ||
             e.shiftKey || e.altKey);
  }

  function waitMs(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /* ---------- 章节幕间：跨页时像翻过一页画册 ---------- */
  var REDUCE_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var CHAPTER_MIN = 860;
  var CHAPTERS = {
    home:    { num: '01', title: 'HOME',    sub: 'INDEX / WELCOME',                  meta: 'VOL. 01 / 07' },
    studio:  { num: '03', title: 'STUDIO',  sub: 'SOUNDTRACK / ILLUSTRATION',        meta: 'SECTIONS 03 — 04 / 07' },
    github:  { num: '05', title: 'GITHUB',  sub: 'OPEN SOURCE / MEMBERS',            meta: 'SECTION 05 / 07' },
    archive: { num: '06', title: 'ARCHIVE', sub: 'SWAV / CONTACT',                   meta: 'SECTIONS 06 — 07 / 07' }
  };
  var chapterCurtain = null;
  var cc = {};
  var ccShownAt = 0;
  var ccCleanupTimer = 0;

  function ensureCurtain() {
    if (chapterCurtain) return chapterCurtain;
    chapterCurtain = document.createElement('div');
    chapterCurtain.className = 'chapter-curtain';
    chapterCurtain.setAttribute('aria-hidden', 'true');
    chapterCurtain.innerHTML = [
      '<div class="cc-top"><span>DEVCL / CHAPTER TRANSITION</span><span id="ccMeta">VOL. 01 / 07</span></div>',
      '<div class="cc-main">',
      '  <span class="cc-kicker">NOW ENTERING</span>',
      '  <div class="cc-title-wrap"><span class="cc-title" id="ccTitle">HOME</span></div>',
      '  <span class="cc-sub" id="ccSub">INDEX / WELCOME</span>',
      '</div>',
      '<span class="cc-num" id="ccNum">01</span>',
      '<div class="cc-bottom"><span>NEXT SPREAD</span><i></i><span>WWW.DEVCL.TOP</span></div>'
    ].join('');
    document.body.appendChild(chapterCurtain);
    cc.title = chapterCurtain.querySelector('#ccTitle');
    cc.num   = chapterCurtain.querySelector('#ccNum');
    cc.sub   = chapterCurtain.querySelector('#ccSub');
    cc.meta  = chapterCurtain.querySelector('#ccMeta');
    return chapterCurtain;
  }

  function setChapterContent(key) {
    var ch = CHAPTERS[key] || CHAPTERS.home;
    if (!chapterCurtain) return;
    cc.title.textContent = ch.title;
    cc.num.textContent = ch.num;
    cc.sub.textContent = ch.sub;
    cc.meta.textContent = ch.meta;
    chapterCurtain.setAttribute('data-chapter', key);
  }

  function showChapter(key) {
    if (REDUCE_MOTION) return false;
    var el = ensureCurtain();
    setChapterContent(key);
    clearTimeout(ccCleanupTimer);
    el.classList.remove('is-leaving', 'is-active');
    void el.offsetWidth;                 // 重新触发 clip-path / 标题入场
    el.classList.add('is-active');
    root.classList.add('is-chaptering');
    ccShownAt = performance.now();
    return true;
  }

  function leaveChapter(token) {
    if (!chapterCurtain || !chapterCurtain.classList.contains('is-active')) return;
    chapterCurtain.classList.add('is-leaving');
    clearTimeout(ccCleanupTimer);
    ccCleanupTimer = setTimeout(function () {
      if (token !== undefined && token !== navGen) return;
      chapterCurtain.classList.remove('is-active', 'is-leaving');
      root.classList.remove('is-chaptering');
    }, 580);
  }

  function abortChapter() {
    clearTimeout(ccCleanupTimer);
    if (chapterCurtain) chapterCurtain.classList.remove('is-active', 'is-leaving');
    root.classList.remove('is-chaptering');
  }

  function fetchHtml(url) {
    var cleanUrl = url.split('#')[0];
    if (pageCache[cleanUrl]) return Promise.resolve(pageCache[cleanUrl]);
    if (pendingFetches[cleanUrl]) return pendingFetches[cleanUrl];
    var req = fetch(cleanUrl, { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      pageCache[cleanUrl] = text;
      delete pendingFetches[cleanUrl];
      return text;
    }, function (err) {
      delete pendingFetches[cleanUrl];
      throw err;
    });
    pendingFetches[cleanUrl] = req;
    return req;
  }

  function inferPageKeyFromPath(pathname) {
    var p = String(pathname || '').toLowerCase();
    if (p.indexOf('studio') >= 0) return 'studio';
    if (p.indexOf('github') >= 0) return 'github';
    if (p.indexOf('archive') >= 0) return 'archive';
    return 'home';
  }

  function canPrefetch() {
    if (!CAN_PJAX) return false;
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn) {
      if (conn.saveData) return false;
      if (conn.effectiveType && /2g/.test(conn.effectiveType)) return false;
    }
    return true;
  }

  function preloadScriptHint(srcWithQuery) {
    var clean = srcWithQuery.split('?')[0];
    if (loadedScripts[clean] || preloadedScripts[clean]) return;
    preloadedScripts[clean] = true;
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'script';
    link.href = srcWithQuery;
    document.head.appendChild(link);
  }

  function prefetchLink(el) {
    if (!el || el.tagName !== 'A' || !canPrefetch()) return;
    var href = el.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    if (el.target === '_blank' || el.hasAttribute('download')) return;
    if (el.classList.contains('no-transition') || !sameSite(href)) return;

    var a = document.createElement('a');
    a.href = href;
    if (a.pathname === location.pathname && a.search === location.search) return;

    fetchHtml(a.href).catch(function () {});
    var key = inferPageKeyFromPath(a.pathname);
    var manifest = PAGE_MANIFEST[key];
    if (manifest && manifest.scripts) {
      for (var i = 0; i < manifest.scripts.length; i++) {
        preloadScriptHint(manifest.scripts[i]);
      }
    }
  }

  function hardNavigate(href) {
    try { sessionStorage.setItem(LEAVE_KEY, '1'); } catch (e) {}
    if (veil) veil.classList.add('is-on');
    setTimeout(function () { location.href = href; }, FADE_MS + 40);
    setTimeout(function () { if (veil) veil.classList.remove('is-on'); }, FADE_MS + 2000);
  }

  function forceScrollTop() {
    root.style.scrollBehavior = 'auto';
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
    catch (e) { window.scrollTo(0, 0); }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }

  function pjaxNavigate(href, pushHistory) {
    var host = document.getElementById('pjaxRoot');
    if (!CAN_PJAX || !host) {
      hardNavigate(href);
      return;
    }

    var a = document.createElement('a');
    a.href = href;
    var targetUrl = a.href;
    var targetHash = a.hash || '';
    var token = ++navGen;

    var chapterOn = showChapter(inferPageKeyFromPath(a.pathname));
    if (veil) veil.classList.add('is-on');

    // 黑幕淡入与 HTML fetch 并行进行，最大化缩减视觉等待
    Promise.all([
      fetchHtml(targetUrl),
      waitMs(FADE_MS)
    ]).then(function (res) {
      if (token !== navGen) return;
      var htmlText = res[0];
      var parsed = new DOMParser().parseFromString(htmlText, 'text/html');
      var nextRoot = parsed.getElementById('pjaxRoot');
      if (!nextRoot) throw new Error('Missing #pjaxRoot in target page');

      var pageKey = detectPageKey(parsed);
      var manifest = PAGE_MANIFEST[pageKey] || PAGE_MANIFEST.home;
      if (chapterOn) setChapterContent(pageKey);

      // 1) 彻底销毁旧页动画/监听/定时器（音频引擎不受任何影响！）
      teardownPage();

      // 2) 替换 DOM 前先强制把滚动条清零（防止浏览器 scroll anchoring 保留旧页面滚动位置）
      if (!targetHash) forceScrollTop();

      // 3) 更新标题、历史记录与导航栏选中态
      if (parsed.title) document.title = parsed.title;
      if (pushHistory) {
        try { history.pushState({ url: targetUrl }, '', targetUrl); } catch (e) {}
      }
      if (window.NCJNav && window.NCJNav.sync) {
        window.NCJNav.sync(parsed);
      }

      // 4) 替换主内容区（仅替换 #pjaxRoot，保留 #navbar、.bgm-toggle 与全局音频）
      host.setAttribute('data-page', pageKey);
      host.innerHTML = nextRoot.innerHTML;

      // 若配置了外部图床，立即刷新静态图片 src/srcset
      if (window.ncjHydrateStaticAssets) window.ncjHydrateStaticAssets();

      // 5) 替换后立刻二次定位滚动位置
      if (targetHash) {
        root.style.scrollBehavior = 'auto';
        var anchor = document.getElementById(targetHash.slice(1));
        if (anchor) anchor.scrollIntoView();
        else forceScrollTop();
      } else {
        forceScrollTop();
      }

      // 6) 加载目标页缺失脚本，再按序执行目标页模块
      deferModuleRun = true;
      return loadScriptsSequential(manifest.scripts).then(function () {
        deferModuleRun = false;
        if (token !== navGen) return;

        manifest.modules.forEach(function (modName) {
          runModule(modName);
        });

        if (!targetHash) forceScrollTop();

        if (window.NCJMotion && window.NCJMotion.refreshPage) {
          window.NCJMotion.refreshPage(makeCtx());
        }
        if (window.NCJNav && window.NCJNav.updateProgress) {
          window.NCJNav.updateProgress();
        }
        if (window.ScrollTrigger && window.ScrollTrigger.refresh) {
          setTimeout(function () {
            if (token !== navGen) return;
            window.ScrollTrigger.refresh();
            if (!targetHash) {
              forceScrollTop();
              if (window.NCJNav && window.NCJNav.updateProgress) window.NCJNav.updateProgress();
            }
            root.style.scrollBehavior = '';
          }, 90);
        } else {
          setTimeout(function () {
            if (token === navGen) root.style.scrollBehavior = '';
          }, 90);
        }

        // 7) 等章节幕间停稳后，再收起幕布并把新页面交还给用户
        var revealPage = function () {
          if (token !== navGen) return;
          if (!targetHash) forceScrollTop();
          if (window.NCJNav && window.NCJNav.updateProgress) window.NCJNav.updateProgress();
          if (veil) veil.classList.remove('is-on');
          if (chapterOn) leaveChapter(token);
        };
        if (chapterOn) {
          var remain = Math.max(0, CHAPTER_MIN - (performance.now() - ccShownAt));
          setTimeout(function () {
            if (token !== navGen) return;
            requestAnimationFrame(revealPage);
          }, remain);
        } else {
          requestAnimationFrame(function () { requestAnimationFrame(revealPage); });
        }
      });
    }).catch(function () {
      deferModuleRun = false;
      root.style.scrollBehavior = '';
      if (token !== navGen) return;
      abortChapter();
      hardNavigate(targetUrl);
    });
  }

  /* 拦截站内链接点击 */
  document.addEventListener('click', function (e) {
    if (!isPlainClick(e)) return;
    var el = e.target;
    while (el && el !== document) {
      if (el.tagName === 'A' && el.getAttribute('href')) break;
      el = el.parentNode;
    }
    if (!el || el.tagName !== 'A') return;

    var href = el.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    if (el.target === '_blank' || el.hasAttribute('download')) return;
    if (!sameSite(href)) return;
    if (el.classList.contains('no-transition')) return;

    var a = document.createElement('a');
    a.href = href;
    if (a.pathname === location.pathname && a.search === location.search) {
      if (a.hash) { e.preventDefault(); location.hash = a.hash; }
      return;
    }

    e.preventDefault();
    pjaxNavigate(href, true);
  });

  /* 悬浮 / 聚焦 / 轻触站内链接时静默预热 HTML 与目标页脚本，点击切页零等待 */
  if (CAN_PJAX) {
    var onPrefetchIntent = function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a) prefetchLink(a);
    };
    document.addEventListener('pointerover', onPrefetchIntent, { passive: true });
    document.addEventListener('focusin', onPrefetchIntent, { passive: true });
    document.addEventListener('touchstart', onPrefetchIntent, { passive: true });
  }

  /* 浏览器前进 / 后退也走无缝 PJAX，音乐同样不断；关闭浏览器自动恢复滚动位置避免错位 */
  if (CAN_PJAX) {
    if ('scrollRestoration' in history) {
      try { history.scrollRestoration = 'manual'; } catch (e) {}
    }
    try { history.replaceState({ url: location.href }, '', location.href); } catch (e) {}
    window.addEventListener('popstate', function () {
      pjaxNavigate(location.href, false);
    });
  }

  /* bfcache 恢复保护 */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && veil) {
      root.classList.remove('veil-on');
      veil.classList.remove('is-on');
      try { sessionStorage.removeItem(LEAVE_KEY); } catch (err) {}
    }
  });
})();
