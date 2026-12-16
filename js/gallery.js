/* ============================================================
   ARCHIVE 页 · 图片册（SWAV）
   · 三排横向长条贯穿整幅宽度：滚动条用轻量 440px WebP 缩略图极速渲染
   · 修复窗口 resize / load 误传 st.progress 导致跳回起点的问题
   · 单图悬浮底边淡入作品名；点击任意画幅弹出极简灯箱查看 1600px 高清原图
   ============================================================ */
(function () {
  'use strict';

  function initGallery(pageCtx) {
  var doc = document;
  var sec = doc.getElementById('arcGallery');
  if (!sec) return null;
  var signal = pageCtx && pageCtx.signal;
  var sigOpt = signal ? { signal: signal } : undefined;
  var sigActive = signal ? { passive: false, signal: signal } : { passive: false };

  var stage   = sec.querySelector('.arc-gal-stage');
  var rowsEl  = sec.querySelector('.arc-gal-rows');
  var countEl = doc.getElementById('arcGalCount');
  var data    = window.GALLERY || [];
  if (!stage || !rowsEl || !data.length) return;

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var hasST  = !!(window.gsap && window.ScrollTrigger);
  var RATE   = 2.2;

  function resolveThumb(s) {
    return window.ncjAsset ? window.ncjAsset('galleryThumb', s) : s;
  }
  function resolveFull(item) {
    var raw = item.full || item.s;
    return window.ncjAsset ? window.ncjAsset('gallery', raw) : raw;
  }

  var resolvedItems = data.map(function (item) {
    return {
      thumb: resolveThumb(item.s),
      full: resolveFull(item),
      w: item.w,
      h: item.h,
      t: item.t || ''
    };
  });

  var rows = [].slice.call(rowsEl.querySelectorAll('.arc-gal-row')).map(function (el) {
    return {
      track: el.querySelector('.arc-gal-track'),
      dir: parseFloat(el.getAttribute('data-dir')) || -1,
      unit: 1
    };
  });

  /* ---------- 1) 拼条：轮流塞进当前最短的一排 ---------- */
  var frags = rows.map(function () { return doc.createDocumentFragment(); });
  var sums  = rows.map(function () { return 0; });

  resolvedItems.forEach(function (item, idx) {
    var ar = (item.w && item.h) ? item.w / item.h : 1.4;

    var k = 0;
    for (var j = 1; j < sums.length; j++) if (sums[j] < sums[k]) k = j;
    sums[k] += ar;

    var fig = doc.createElement('figure');
    fig.className = 'arc-gal-item';
    fig.style.setProperty('--ar', ar.toFixed(4));
    fig.setAttribute('data-idx', String(idx));
    fig.setAttribute('role', 'button');
    fig.tabIndex = 0;
    fig.setAttribute('aria-label', '查看插画：' + (item.t || ('Frame ' + (idx + 1))));

    var img = doc.createElement('img');
    img.className = 'arc-gal-mono';
    img.alt = item.t || '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.draggable = false;
    img.setAttribute('data-src', item.thumb);

    fig.appendChild(img);

    // 同源彩色显影层：默认隐藏，指针经过时仅在光斑内显出原画颜色
    var colorImg = doc.createElement('img');
    colorImg.className = 'arc-gal-color';
    colorImg.alt = '';
    colorImg.setAttribute('aria-hidden', 'true');
    colorImg.decoding = 'async';
    colorImg.loading = 'lazy';
    colorImg.draggable = false;
    colorImg.setAttribute('data-src', item.thumb);
    fig.appendChild(colorImg);

    if (item.t) {
      var cap = doc.createElement('figcaption');
      cap.className = 'arc-gal-cap';
      cap.textContent = item.t;
      fig.appendChild(cap);
    }

    frags[k].appendChild(fig);
  });

  rows.forEach(function (row, i) { row.track.appendChild(frags[i]); });

  /* ---------- 1b) 复制一份首尾相接（克隆项不参与键盘 Tab 重复聚焦） ---------- */
  rows.forEach(function (row) {
    var kids = [].slice.call(row.track.children);
    var frag = doc.createDocumentFragment();
    kids.forEach(function (el) {
      var clone = el.cloneNode(true);
      clone.tabIndex = -1;
      clone.setAttribute('aria-hidden', 'true');
      frag.appendChild(clone);
    });
    row.track.appendChild(frag);
  });

  /* ---------- 2) 懒加载 ---------- */
  var figs = [].slice.call(rowsEl.querySelectorAll('.arc-gal-item'));

  function loadOne(fig) {
    var imgs = fig.querySelectorAll('img');
    if (!imgs.length) return;
    var src = imgs[0].getAttribute('data-src');
    if (!src) return;

    function show() { fig.classList.add('is-in'); }

    // 灰度底图与彩色层同时加载（同一 URL 走缓存，不会多一次网络请求）
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      im.removeAttribute('data-src');
      im.src = src;
    }
    var base = imgs[0];
    if (base.decode) base.decode().then(show, show);
    else if (base.complete) show();
    else base.addEventListener('load', show, { once: true });
  }

  if (countEl) countEl.textContent = String(resolvedItems.length);

  /* ---------- 3) 量长度 ---------- */
  function measure() {
    sec.style.height = '';

    rows.forEach(function (row) {
      var kids = row.track.children;
      var half = kids.length >> 1;
      var unit = kids[half] ? kids[half].offsetLeft - kids[0].offsetLeft : 0;
      row.unit = Math.max(1, unit);
    });
  }

  /* ---------- 4) 滚动位移 + 极细微滚速惯性倾角（停滚后 160ms 内回正，静止零耗电） ---------- */
  var lastPx = 0;
  var curSkew = 0;
  var targetSkew = 0;
  var skewRaf = 0;

  function renderTracks(px, skewDeg) {
    var d = Math.max(0, px) * RATE;
    var sk = Math.abs(skewDeg) > 0.02 ? (' skewX(' + skewDeg.toFixed(2) + 'deg)') : '';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var m = d % row.unit;
      var x = row.dir < 0 ? -m : -row.unit + m;
      var signedSk = sk ? (' skewX(' + (row.dir < 0 ? skewDeg : -skewDeg).toFixed(2) + 'deg)') : '';
      row.track.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)' + signedSk;
    }
  }

  function settleSkew() {
    curSkew += (targetSkew - curSkew) * 0.22;
    targetSkew *= 0.72;
    renderTracks(lastPx, curSkew);
    if (Math.abs(curSkew) > 0.025 || Math.abs(targetSkew) > 0.025) {
      skewRaf = requestAnimationFrame(settleSkew);
    } else {
      curSkew = 0;
      targetSkew = 0;
      renderTracks(lastPx, 0);
      skewRaf = 0;
    }
  }

  function apply(px) {
    var delta = px - lastPx;
    lastPx = px;
    if (!reduce && Math.abs(delta) > 0.5) {
      targetSkew = Math.max(-1.65, Math.min(1.65, delta * 0.045));
      if (!skewRaf) skewRaf = requestAnimationFrame(settleSkew);
    }
    renderTracks(px, curSkew);
  }

  measure();

  var st = null;

  if (hasST && !reduce) {
    gsap.registerPlugin(ScrollTrigger);

    st = ScrollTrigger.create({
      trigger: sec,
      start: 'top bottom',
      end: 'max',
      onUpdate: function (self) { apply(self.scroll() - self.start); },
      onRefresh: function (self) { apply(self.scroll() - self.start); }
    });

    apply(st ? st.scroll() - st.start : 0);
  } else {
    stage.style.position = 'relative';
    rowsEl.classList.add('is-static');
    figs.forEach(loadOne);
  }

  /* ---------- 4b) 相册铺满视口时暂停粒子 Logo 物理计算 ---------- */
  var galIO = null;
  if ('IntersectionObserver' in window) {
    galIO = new IntersectionObserver(function (es) {
      var e = es[0];
      doc.documentElement.classList.toggle('gal-on', e.intersectionRatio > 0.8);
    }, { threshold: [0, 0.8, 1] });
    galIO.observe(sec);
  }

  /* ---------- 5) 懒加载观察 ---------- */
  var io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) {
        if (!es[i].isIntersecting) continue;
        loadOne(es[i].target);
        io.unobserve(es[i].target);
      }
    }, { rootMargin: '150% 600px 150% 600px' });

    figs.forEach(function (f) { io.observe(f); });
  } else {
    figs.forEach(loadOne);
  }

  /* ---------- 6) 尺寸变化重算（修复：传入滚动像素而非 0..1 progress） ---------- */
  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      measure();
      if (st) { st.refresh(); apply(st.scroll() - st.start); }
    }, 200);
  }, sigOpt);

  window.addEventListener('load', function () {
    measure();
    if (st) { st.refresh(); apply(st.scroll() - st.start); }
  }, sigOpt);

  /* ============================================================
     7) ARCHIVE 画廊灯箱（与 STUDIO 复用同一套 .work-lb 极简视觉）
     ============================================================ */
  var lightbox = null;
  var lbTitleEl = null, lbCounterEl = null, lbPreviewEl = null, lbImgEl = null, lbCloseBtn = null, lbZoomBtn = null, lbProgFill = null;
  var lbIdx = -1, lbOpen = false, lbZoomed = false, lbGen = 0, lastTrigger = null;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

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
    var lb = doc.createElement('div');
    lb.className = 'work-lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'SWAV 画廊高清预览');
    lb.setAttribute('aria-hidden', 'true');

    lb.innerHTML =
      '<div class="work-lb-head">' +
        '<div class="work-lb-meta">' +
          '<span class="work-lb-title" id="galLbTitle">SWAV</span>' +
          '<span class="work-lb-sub">SWAV · IMAGE ARCHIVE</span>' +
        '</div>' +
        '<div class="work-lb-actions">' +
          '<button type="button" class="work-lb-zoom" id="galLbZoom" aria-label="缩放 1× / 2×" aria-pressed="false" title="点击或按 Z 缩放细节">1×</button>' +
          '<span class="work-lb-counter" id="galLbCounter">01 / 98</span>' +
          '<button type="button" class="work-lb-close" id="galLbClose" aria-label="关闭预览" title="关闭 (Esc)">×</button>' +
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

    doc.body.appendChild(lb);
    lightbox = lb;
    lbTitleEl   = lb.querySelector('#galLbTitle');
    lbCounterEl = lb.querySelector('#galLbCounter');
    lbPreviewEl = lb.querySelector('.work-lb-preview');
    lbImgEl     = lb.querySelector('.work-lb-img');
    lbCloseBtn  = lb.querySelector('#galLbClose');
    lbZoomBtn   = lb.querySelector('#galLbZoom');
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
      if (e.target === lb || e.target.classList.contains('work-lb-stage')) closeLightbox();
    });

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

    lb._frameEl = lb.querySelector('.work-lb-frame');
    if (window.NCJMotion && window.NCJMotion.refreshMagnetics) {
      window.NCJMotion.refreshMagnetics();
    }
    return lb;
  }

  function showLightboxItem(dir) {
    if (!lightbox || lbIdx < 0) return;
    var item = resolvedItems[lbIdx];
    var token = ++lbGen;

    if (lightbox._frameEl && dir) {
      lightbox._frameEl.classList.remove('is-slide-next', 'is-slide-prev');
      void lightbox._frameEl.offsetWidth;
      lightbox._frameEl.classList.add(dir > 0 ? 'is-slide-next' : 'is-slide-prev');
    }

    setZoom(false);
    lbTitleEl.textContent = item.t || ('FRAME ' + pad(lbIdx + 1));
    lbCounterEl.textContent = pad(lbIdx + 1) + ' / ' + pad(resolvedItems.length);
    if (lbProgFill) {
      lbProgFill.style.transform = 'scaleX(' + ((lbIdx + 1) / Math.max(1, resolvedItems.length)).toFixed(4) + ')';
    }

    lightbox.classList.add('is-loading');
    lbPreviewEl.src = item.thumb;
    lbImgEl.classList.remove('is-ready');
    lbImgEl.alt = item.t || 'SWAV 插画';

    var loader = new Image();
    loader.decoding = 'async';
    loader.onload = function () {
      if (token !== lbGen) return;
      lbImgEl.src = item.full;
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
      lbImgEl.src = item.thumb;
      lbImgEl.classList.add('is-ready');
      lightbox.classList.remove('is-loading');
    };
    loader.src = item.full;
  }

  function openLightbox(idx, trigger) {
    if (idx < 0 || idx >= resolvedItems.length) return;
    buildLightbox();
    lastTrigger = trigger || doc.activeElement;
    lbIdx = idx;
    showLightboxItem(0);
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    lbOpen = true;
    doc.body.classList.add('lb-on');
    if (lbCloseBtn) lbCloseBtn.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!lbOpen) return;
    lbGen++;
    setZoom(false);
    lightbox.classList.remove('is-open', 'is-loading');
    lightbox.setAttribute('aria-hidden', 'true');
    lbOpen = false;
    doc.body.classList.remove('lb-on');
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      try { lastTrigger.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function lbNext(delta) {
    if (!lbOpen) return;
    var n = resolvedItems.length;
    lbIdx = (lbIdx + delta + n) % n;
    showLightboxItem(delta);
  }

  rowsEl.addEventListener('click', function (e) {
    var fig = e.target.closest('.arc-gal-item');
    if (!fig) return;
    var idx = parseInt(fig.getAttribute('data-idx'), 10);
    if (!isNaN(idx)) openLightbox(idx, fig);
  });

  rowsEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var fig = e.target.closest('.arc-gal-item');
    if (!fig) return;
    e.preventDefault();
    var idx = parseInt(fig.getAttribute('data-idx'), 10);
    if (!isNaN(idx)) openLightbox(idx, fig);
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

  return function cleanup() {
    closeLightbox();
    if (st) st.kill();
    if (io) io.disconnect();
    if (galIO) galIO.disconnect();
    if (skewRaf) cancelAnimationFrame(skewRaf);
    clearTimeout(rt);
    if (lightbox && lightbox.parentNode) lightbox.parentNode.removeChild(lightbox);
    lightbox = null;
  };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('gallery', initGallery);
  } else {
    initGallery({});
  }
})();
