/* ============================================================
   media-config.js — 全站媒体资源统一路由（本地 / 外部图床一键切换）
   使用方式：
     1) 默认全部留空 '' → 直接加载仓库内压缩后的本地资源（离线 / 本地预览零配置可用）。
     2) 将 media-upload-pack/assets/ 上传至图床或对象存储（推荐 Cloudflare R2 / OSS / COS）后，
        把下方 base 填为你的公开访问域名（末尾无需斜杠，例：'https://cdn.example.com'），
        即可让全站图片与音频自动走 CDN；也可仅给 works / gallery / audio 单独配置前缀。
   ============================================================ */
(function () {
  'use strict';

  var CONFIG = {
    base: '',          // 全局图床 / CDN 根域名，例如 'https://cdn.example.com'
    root: '',          // assets/ 根目录图（hero / avatar / album cover）
    works: '',         // assets/works/ 高清原图（灯箱）
    worksThumb: '',    // assets/works-thumb/ 作品墙缩略图
    gallery: '',       // assets/gallery/ SWAV 画廊灯箱原图
    galleryThumb: '',  // assets/gallery-thumb/ SWAV 滚动条缩略图
    covers: '',        // assets/covers/ 封面花带
    audio: ''          // assets/audio/ 站内音频
  };

  var DEFAULT_DIRS = {
    root: 'assets/',
    works: 'assets/works/',
    worksThumb: 'assets/works-thumb/',
    gallery: 'assets/gallery/',
    galleryThumb: 'assets/gallery-thumb/',
    covers: 'assets/covers/',
    audio: 'assets/audio/'
  };

  function trimTrailingSlash(s) {
    return String(s || '').replace(/\/+$/, '');
  }

  function trimLeadingSlash(s) {
    return String(s || '').replace(/^\/+/, '');
  }

  /**
   * 解析资源最终 URL：
   *   ncjAsset('audio', 'featherfall.mp3')  → 'assets/audio/featherfall.mp3' 或 '<CDN>/assets/audio/featherfall.mp3'
   *   ncjAsset('gallery', 'assets/gallery/xxx.avif') → 自动避免重复拼接目录前缀
   */
  function resolve(category, relPath) {
    if (!relPath) return '';
    if (/^(?:https?:)?\/\//i.test(relPath) || /^data:/i.test(relPath)) return relPath;

    var clean = trimLeadingSlash(relPath);
    var defaultDir = DEFAULT_DIRS[category] || '';
    var hasPrefix = defaultDir && clean.indexOf(defaultDir) === 0;
    var tail = hasPrefix ? clean.slice(defaultDir.length) : clean;
    var fullRel = hasPrefix ? clean : (defaultDir + tail);

    var specific = trimTrailingSlash(CONFIG[category]);
    if (specific) return specific + '/' + tail;

    var base = trimTrailingSlash(CONFIG.base);
    if (base) return base + '/' + fullRel;

    return fullRel;
  }

  function isRemote(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    try {
      return new URL(url, window.location.href).origin !== window.location.origin;
    } catch (e) {
      return true;
    }
  }

  window.NCJ_MEDIA = CONFIG;
  window.ncjAsset = resolve;
  window.ncjIsRemoteUrl = isRemote;

  /* 若用户配置了外部图床，自动将带 data-ncj-asset="category:file" 的静态 <img>/<source> 切到 CDN */
  function hydrateStaticAssets() {
    if (!CONFIG.base && !CONFIG.root) return;
    document.querySelectorAll('[data-ncj-asset]').forEach(function (el) {
      var spec = el.getAttribute('data-ncj-asset') || '';
      var idx = spec.indexOf(':');
      if (idx < 0) return;
      var url = resolve(spec.slice(0, idx), spec.slice(idx + 1));
      if (!url) return;
      if (el.tagName === 'SOURCE') el.setAttribute('srcset', url);
      else el.setAttribute('src', url);
    });
  }
  window.ncjHydrateStaticAssets = hydrateStaticAssets;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hydrateStaticAssets);
  } else {
    hydrateStaticAssets();
  }
})();
