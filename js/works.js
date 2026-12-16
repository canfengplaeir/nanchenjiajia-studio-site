/* ============================================================
   works.js — STUDIO 页「作品图片墙」+ 极简灯箱
   ① 每次加载洗牌，也支持点击 SHUFFLE 按钮重新随机排列；
   ② 按真实宽高比排瀑布流，横向作品按比例跨两列；
   ③ 缩略图使用 WebP 懒加载 + 暗色骨架占位，点开灯箱先以缩略图垫底，
      高清图加载解码完成后无缝切换，并显示真实作品名与计数；
   ④ 支持键盘（Enter/Space/←/→/Esc）、滚轮与移动端左右滑屏切换。
   ============================================================ */
(function () {
  'use strict';

  function initWorks(pageCtx) {
  var root = document.getElementById('works');
  var grid = document.getElementById('worksGrid');
  if (!root || !grid) return null;
  var signal = pageCtx && pageCtx.signal;
  var sigOpt = signal ? { signal: signal } : undefined;
  var sigPassive = signal ? { passive: true, signal: signal } : { passive: true };
  var sigActive = signal ? { passive: false, signal: signal } : { passive: false };

  var DIR      = root.getAttribute('data-works') || 'assets/works-thumb/';
  var FULL_DIR = 'assets/works/';
  var COUNT    = parseInt(root.getAttribute('data-work-count'), 10) || 63;
  var EXT      = root.getAttribute('data-ext') || 'webp';

  function thumbUrl(file) {
    return window.ncjAsset ? window.ncjAsset('worksThumb', file) : (DIR + file);
  }
  function fullUrl(file) {
    return window.ncjAsset ? window.ncjAsset('works', file) : (FULL_DIR + file);
  }

  var LIST = (window.NCJ_WORKS && window.NCJ_WORKS.length) ? window.NCJ_WORKS : null;

  function wantsBig(r) {
    if (r > 1.55) return true;
    if (r >= 1.15) return Math.random() < 0.34;
    return false;
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function labelOf(file, fallback) {
    var m = String(file).match(/(\d+)/);
    return m ? m[1] : pad(fallback);
  }

  function shuffleArr(n) {
    var a = [], i, j, t;
    for (i = 0; i < n; i++) a.push(i);
    for (i = n - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function colsFor(w) {
    if (w >= 1240) return 6;
    if (w >= 1000) return 5;
    if (w >= 760)  return 4;
    if (w >= 520)  return 3;
    return 2;
  }
  function gapFor(w) { return w >= 900 ? 14 : (w >= 620 ? 11 : 8); }

  var items = [];

  function layout() {
    var W = grid.clientWidth;
    if (!W || !items.length) return;

    var N = colsFor(W);
    var G = gapFor(W);
    var colW = (W - G * (N - 1)) / N;
    if (colW < 40) return;

    var bottoms = [], i, c;
    for (i = 0; i < N; i++) bottoms.push(0);

    var TOL = Math.min(colW * 0.34, 68);

    for (i = 0; i < items.length; i++) {
      var it = items[i];
      var span = 1, col = 0, top = 0;

      var c1 = 0;
      for (c = 1; c < N; c++) if (bottoms[c] < bottoms[c1] - 0.5) c1 = c;

      if (it.big && N >= 3) {
        var best = -1, bestTop = Infinity, bestSpread = Infinity;
        var starts = [];
        if (c1 > 0) starts.push(c1 - 1);
        if (c1 < N - 1) starts.push(c1);
        for (var s = 0; s < starts.length; s++) {
          var cc = starts[s];
          var t = Math.max(bottoms[cc], bottoms[cc + 1]);
          var sp = Math.abs(bottoms[cc] - bottoms[cc + 1]);
          if (sp > TOL) continue;
          if (t < bestTop - 0.5 || (Math.abs(t - bestTop) <= 0.5 && sp < bestSpread)) {
            best = cc; bestTop = t; bestSpread = sp;
          }
        }
        if (best >= 0) { span = 2; col = best; top = bestTop; }
      }

      if (span === 1) { col = c1; top = bottoms[c1]; }

      var w = span === 1 ? colW : colW * 2 + G;
      var h = w / it.ratio;

      var maxH = colW * (span === 1 ? 2.05 : 1.6);
      var crop = h > maxH;
      if (crop) h = maxH;
      if (it.el.classList.contains('is-crop') !== crop) it.el.classList.toggle('is-crop', crop);

      it.el.style.width  = w.toFixed(2) + 'px';
      it.el.style.height = h.toFixed(2) + 'px';
      it.el.style.left   = (col * (colW + G)).toFixed(2) + 'px';
      it.el.style.top    = top.toFixed(2) + 'px';

      var bottom = top + h + G;
      if (span === 2) { bottoms[col] = bottom; bottoms[col + 1] = bottom; }
      else bottoms[col] = bottom;
    }

    var maxB = 0;
    for (i = 0; i < N; i++) maxB = Math.max(maxB, bottoms[i]);
    var nextH = Math.max(0, maxB - G).toFixed(2) + 'px';
    if (grid.style.height !== nextH) {
      grid.style.height = nextH;
      if (window.ScrollTrigger) ScrollTrigger.refresh();
    }
  }

  var lt = null;
  function scheduleLayout() {
    clearTimeout(lt);
    lt = setTimeout(layout, 80);
  }

  /* ---------- 入场 ---------- */
  var io = null;
  var left = 0;

  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
          left = Math.max(0, left - 1);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.02 });
  }

  function sweep() {
    if (!left) return;
    var els = grid.children;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.classList.contains('is-in')) continue;
      var r = el.getBoundingClientRect();
      if (r.top < vh * 0.96 && r.bottom > 0) {
        el.classList.add('is-in');
        if (io) io.unobserve(el);
        left--;
      }
    }
  }
  var st = null;
  function onScroll() {
    clearTimeout(st);
    st = setTimeout(sweep, 60);
  }
  window.addEventListener('scroll', onScroll, sigPassive);

  /* ---------- 注入图片 ---------- */
  function build() {
    if (io) io.disconnect();

    var total = LIST ? LIST.length : COUNT;
    var order = shuffleArr(total);
    var frag = document.createDocumentFragment();
    items = [];

    for (var i = 0; i < order.length; i++) {
      var rec   = LIST ? LIST[order[i]] : null;
      var file  = rec ? rec.f : ('w' + pad(order[i] + 1) + '.' + EXT);
      var thumb = thumbUrl(file);
      var full  = rec && rec.full ? fullUrl(rec.full) : null;
      var title = rec && rec.t ? rec.t : '';
      var ratio = rec ? (rec.w / rec.h) : 1;
      var label = labelOf(file, order[i] + 1);

      var fig = document.createElement('figure');
      fig.className = 'work is-loading';
      fig.style.setProperty('--d', ((i % 12) * 0.045).toFixed(3) + 's');
      if (full) fig.setAttribute('data-full', full);
      if (title) fig.setAttribute('data-title', title);
      fig.tabIndex = 0;
      fig.setAttribute('role', 'button');
      fig.setAttribute('aria-label', '查看作品：' + (title || ('作品 ' + label)));

      var img = document.createElement('img');
      img.className = 'work-mono';
      img.alt = title || ('作品 ' + label);
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = thumb;

      // 彩色显影层：同一张图叠在灰度底图上，由 CSS 径向遮罩圈出指针附近
      var colorImg = document.createElement('img');
      colorImg.className = 'work-color';
      colorImg.alt = '';
      colorImg.setAttribute('aria-hidden', 'true');
      colorImg.decoding = 'async';
      colorImg.loading = 'lazy';
      colorImg.draggable = false;
      colorImg.src = thumb;

      (function (fEl, imEl) {
        function done() { fEl.classList.remove('is-loading'); }
        if (imEl.complete && imEl.naturalWidth) done();
        else {
          imEl.addEventListener('load', done, { once: true });
          imEl.addEventListener('error', done, { once: true });
        }
      })(fig, img);

      var no = document.createElement('span');
      no.className = 'work-no';
      no.textContent = label;

      fig.appendChild(img);
      fig.appendChild(colorImg);
      fig.appendChild(no);
      if (title) {
        var cap = document.createElement('figcaption');
        cap.className = 'work-cap';
        cap.textContent = title;
        fig.appendChild(cap);
      }
      frag.appendChild(fig);

      items.push({
        el: fig,
        img: img,
        thumb: thumb,
        ratio: ratio,
        known: !!rec,
        big: false,
        full: full,
        title: title,
        label: label
      });
    }

    grid.innerHTML = '';
    grid.appendChild(frag);

    var cnt = document.getElementById('worksCount');
    if (cnt) cnt.textContent = total;

    for (var k = 0; k < items.length; k++) {
      items[k].big = wantsBig(items[k].ratio);
    }
    layout();
    grid.classList.add('is-js');
    left = items.length;
    for (var m = 0; m < items.length; m++) {
      if (io) io.observe(items[m].el);
      else items[m].el.classList.add('is-in');
    }
    sweep();
    window.NCJWorks.ready = true;

    for (var j = 0; j < items.length; j++) {
      (function (it) {
        if (it.known) return;
        it.img.addEventListener('load', function () {
          var nw = it.img.naturalWidth, nh = it.img.naturalHeight;
          if (!nw || !nh || it.known) return;
          it.known = true;
          it.ratio = nw / nh;
          it.big = wantsBig(it.ratio);
          scheduleLayout();
        });
      })(items[j]);
    }
  }

  window.NCJWorks = { rebuild: build, layout: layout, ready: false };
  build();

  /* 表头洗牌按钮：柔和退场后再按新顺序错峰弹入 */
  var shuffleBtn = document.getElementById('worksShuffle');
  var shuffling = false;
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', function () {
      if (shuffling) return;
      shuffling = true;
      shuffleBtn.classList.remove('is-spin');
      void shuffleBtn.offsetWidth;
      shuffleBtn.classList.add('is-spin');
      grid.classList.add('is-shuffling');
      setTimeout(function () {
        build();
        grid.classList.remove('is-shuffling');
        shuffling = false;
      }, 170);
    });
  }

  /* ============================================================
     极简画册灯箱：
     · 顶部：真实作品标题 + 副标 + 序号计数 + × 关闭
     · 舞台：缩略图微模糊瞬间占位 → 高清大图解码完成无缝替换 + 左右切图
     · 交互：键盘 Enter/Space/←/→/Esc、滚轮、移动端左右滑动、关闭还焦
     ============================================================ */
  var lightbox = null;
  var lbTitleEl = null, lbCounterEl = null, lbPreviewEl = null, lbImgEl = null, lbSpinEl = null, lbCloseBtn = null, lbZoomBtn = null, lbProgFill = null;
  var lbIdx = -1;
  var lbOpen = false;
  var lbZoomed = false;
  var lbGen = 0;
  var lastTrigger = null;

  function setZoom(on, originX, originY) {
    lbZoomed = !!on;
    if (!lbImgEl) return;
    lbImgEl.classList.toggle('is-zoomed', lbZoomed);
    if (lightbox) lightbox.classList.toggle('is-zoomed', lbZoomed);
    if (lbZoomBtn) {
      lbZoomBtn.textContent = lbZoomed ? '2×' : '1×';
      lbZoomBtn.setAttribute('aria-pressed', lbZoomed ? 'true' : 'false');
    }
    if (lbZoomed && typeof originX === 'number' && typeof originY === 'number') {
      lbImgEl.style.transformOrigin = originX.toFixed(1) + '% ' + originY.toFixed(1) + '%';
    } else if (!lbZoomed) {
      lbImgEl.style.transformOrigin = '50% 50%';
    }
  }

  function buildLightbox() {
    if (lightbox) return lightbox;
    var lb = document.createElement('div');
    lb.className = 'work-lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', '作品大图预览');
    lb.setAttribute('aria-hidden', 'true');

    lb.innerHTML =
      '<div class="work-lb-head">' +
        '<div class="work-lb-meta">' +
          '<span class="work-lb-title" id="workLbTitle">YUNA ゆうな</span>' +
          '<span class="work-lb-sub">YUNA ゆうな · ILLUSTRATION</span>' +
        '</div>' +
        '<div class="work-lb-actions">' +
          '<button type="button" class="work-lb-zoom" id="workLbZoom" aria-label="缩放 1× / 2×" aria-pressed="false" title="点击或按 Z 缩放细节">1×</button>' +
          '<span class="work-lb-counter" id="workLbCounter">01 / 63</span>' +
          '<button type="button" class="work-lb-close" id="workLbClose" aria-label="关闭预览" title="关闭 (Esc)">×</button>' +
        '</div>' +
      '</div>' +
      '<div class="work-lb-stage">' +
        '<button type="button" class="work-lb-nav work-lb-nav--prev" aria-label="上一张" title="上一张 (←)">‹</button>' +
        '<div class="work-lb-frame">' +
          '<img class="work-lb-preview" alt="" aria-hidden="true" />' +
          '<img class="work-lb-img" alt="" title="点击放大查看细节" />' +
          '<span class="work-lb-loading" aria-live="polite">LOADING</span>' +
        '</div>' +
        '<button type="button" class="work-lb-nav work-lb-nav--next" aria-label="下一张" title="下一张 (→)">›</button>' +
      '</div>' +
      '<div class="work-lb-progress" aria-hidden="true"><i></i></div>';

    document.body.appendChild(lb);
    lightbox = lb;
    lbTitleEl   = lb.querySelector('#workLbTitle');
    lbCounterEl = lb.querySelector('#workLbCounter');
    lbPreviewEl = lb.querySelector('.work-lb-preview');
    lbImgEl     = lb.querySelector('.work-lb-img');
    lbSpinEl    = lb.querySelector('.work-lb-loading');
    lbCloseBtn  = lb.querySelector('#workLbClose');
    lbZoomBtn   = lb.querySelector('#workLbZoom');
    lbProgFill  = lb.querySelector('.work-lb-progress i');

    lbCloseBtn.addEventListener('click', closeLightbox);
    lbZoomBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setZoom(!lbZoomed, 50, 50);
    });
    lbImgEl.addEventListener('click', function (e) {
      e.stopPropagation();
      var r = lbImgEl.getBoundingClientRect();
      var ox = r.width ? ((e.clientX - r.left) / r.width) * 100 : 50;
      var oy = r.height ? ((e.clientY - r.top) / r.height) * 100 : 50;
      setZoom(!lbZoomed, ox, oy);
    });
    lb.querySelector('.work-lb-frame').addEventListener('pointermove', function (e) {
      if (!lbZoomed) return;
      var r = e.currentTarget.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var ox = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
      var oy = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
      lbImgEl.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
    }, { passive: true });
    lb.querySelector('.work-lb-nav--prev').addEventListener('click', function (e) {
      e.stopPropagation();
      lbNext(-1);
    });
    lb.querySelector('.work-lb-nav--next').addEventListener('click', function (e) {
      e.stopPropagation();
      lbNext(1);
    });
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('work-lb-stage')) {
        closeLightbox();
      }
    });

    /* 移动端左右滑屏切图 */
    var touchX = 0, touchY = 0;
    lb.addEventListener('touchstart', function (e) {
      if (!lbOpen || !e.touches || e.touches.length !== 1) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (!lbOpen || !e.changedTouches || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - touchX;
      var dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        lbNext(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    var lbFrameEl = lb.querySelector('.work-lb-frame');
    lb._frameEl = lbFrameEl;
    if (window.NCJMotion && window.NCJMotion.refreshMagnetics) {
      window.NCJMotion.refreshMagnetics();
    }
    return lb;
  }

  function openLightbox(idx, triggerEl) {
    var it = items[idx];
    if (!it || !it.full) return;
    buildLightbox();
    lastTrigger = triggerEl || document.activeElement;
    lbIdx = idx;
    showLightboxItem(0);
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    lbOpen = true;
    document.body.classList.add('lb-on');
    if (lbCloseBtn) lbCloseBtn.focus({ preventScroll: true });
  }

  function showLightboxItem(dir) {
    if (!lightbox || lbIdx < 0) return;
    var it = items[lbIdx];
    var token = ++lbGen;

    if (lightbox._frameEl && dir) {
      lightbox._frameEl.classList.remove('is-slide-next', 'is-slide-prev');
      void lightbox._frameEl.offsetWidth;
      lightbox._frameEl.classList.add(dir > 0 ? 'is-slide-next' : 'is-slide-prev');
    }

    setZoom(false);
    lbTitleEl.textContent = it.title || ('作品 ' + it.label);
    lbCounterEl.textContent = pad(lbIdx + 1) + ' / ' + pad(items.length);
    if (lbProgFill) {
      lbProgFill.style.transform = 'scaleX(' + ((lbIdx + 1) / Math.max(1, items.length)).toFixed(4) + ')';
    }

    // 缩略图立即占位，避免切图或外链图床加载时黑屏闪烁
    lightbox.classList.add('is-loading');
    lbPreviewEl.src = it.thumb || '';
    lbImgEl.classList.remove('is-ready');
    lbImgEl.alt = it.title || ('作品 ' + it.label);

    var loader = new Image();
    loader.decoding = 'async';
    loader.onload = function () {
      if (token !== lbGen) return;
      lbImgEl.src = it.full;
      var done = function () {
        if (token !== lbGen) return;
        lbImgEl.classList.add('is-ready');
        lightbox.classList.remove('is-loading');
      };
      if (lbImgEl.decode) lbImgEl.decode().then(done, done);
      else done();
    };
    loader.onerror = function () {
      if (token !== lbGen) return;
      lbImgEl.src = it.thumb || it.full;
      lbImgEl.classList.add('is-ready');
      lightbox.classList.remove('is-loading');
    };
    loader.src = it.full;

    // 后台轻预载相邻下一张，翻页更顺滑
    var nextItem = items[(lbIdx + 1) % items.length];
    if (nextItem && nextItem.full) {
      var pre = new Image();
      pre.src = nextItem.full;
    }
  }

  function closeLightbox() {
    if (!lbOpen) return;
    lbGen++;
    setZoom(false);
    lightbox.classList.remove('is-open', 'is-loading');
    lightbox.setAttribute('aria-hidden', 'true');
    lbOpen = false;
    document.body.classList.remove('lb-on');
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      try { lastTrigger.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function lbNext(delta) {
    if (!lbOpen) return;
    var n = items.length;
    lbIdx = (lbIdx + delta + n) % n;
    showLightboxItem(delta);
  }

  function openFromFig(fig) {
    if (!fig || !fig.getAttribute('data-full')) return;
    for (var k = 0; k < items.length; k++) {
      if (items[k].el === fig) { openLightbox(k, fig); break; }
    }
  }

  grid.addEventListener('click', function (e) {
    var fig = e.target.closest('.work');
    if (fig) openFromFig(fig);
  });

  grid.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var fig = e.target.closest('.work');
    if (!fig) return;
    e.preventDefault();
    openFromFig(fig);
  });

  var lbWheelLock = false;
  window.addEventListener('wheel', function (e) {
    if (!lbOpen) return;
    e.preventDefault();
    if (lbWheelLock) return;
    lbWheelLock = true;
    lbNext(e.deltaY > 0 ? 1 : -1);
    setTimeout(function () { lbWheelLock = false; }, 240);
  }, sigActive);

  window.addEventListener('keydown', function (e) {
    if (!lbOpen) return;
    if (e.key === 'Escape') {
      if (lbZoomed) setZoom(false);
      else closeLightbox();
    } else if (e.key === 'ArrowRight') lbNext(1);
    else if (e.key === 'ArrowLeft') lbNext(-1);
    else if (e.key === 'z' || e.key === 'Z') setZoom(!lbZoomed, 50, 50);
  }, sigOpt);

  /* ---------- 视口变化：重排 ---------- */
  var rt = null;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (window.NCJWorks.ready) layout();
      onScroll();
    }, 160);
  }, sigOpt);

  var ro = null;
  if ('ResizeObserver' in window) {
    var lastW = 0;
    ro = new ResizeObserver(function () {
      if (!window.NCJWorks.ready) return;
      var w = grid.clientWidth;
      if (Math.abs(w - lastW) < 0.5) return;
      lastW = w;
      scheduleLayout();
    });
    ro.observe(grid);
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      if (window.NCJWorks.ready) layout();
      sweep();
    }, 140);
  }, sigOpt);

  return function cleanup() {
    closeLightbox();
    if (io) io.disconnect();
    if (ro) ro.disconnect();
    clearTimeout(lt);
    clearTimeout(st);
    clearTimeout(rt);
    if (lightbox && lightbox.parentNode) lightbox.parentNode.removeChild(lightbox);
    lightbox = null;
  };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('works', initWorks);
  } else {
    initWorks({});
  }
})();
