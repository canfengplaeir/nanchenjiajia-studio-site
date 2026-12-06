/* ============================================================
   GitHub 页面入场动画（GSAP，支持 PJAX 复入且不闪烁持久化导航栏）
   ============================================================ */
(function () {
  function initGithubAnim() {
    if (!window.gsap) return null;
    if (!document.querySelector('.gh-page')) return null;

    const q = function (s) { return document.querySelector(s); };
    const avatar   = q('.gh-avatar');
    const texts    = [q('.gh-name'), q('.gh-login'), q('.gh-bio'), q('.gh-link')].filter(Boolean);
    const wrap     = q('.gh-graph-wrap');
    const secTitle = q('.gh-sec-title');
    const repos    = gsap.utils.toArray('.gh-repo');

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

    if (avatar) gsap.set(avatar, { y: 22, autoAlpha: 0, scale: 0.9 });
    if (texts.length) gsap.set(texts, { y: 18, autoAlpha: 0 });
    if (wrap) gsap.set(wrap, { y: 26, autoAlpha: 0, scale: 0.985 });
    if (secTitle) gsap.set(secTitle, { y: 22, autoAlpha: 0 });
    if (repos.length) gsap.set(repos, { y: 24, autoAlpha: 0 });

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    window.__ghTL = tl;

    if (avatar) tl.to(avatar, { y: 0, autoAlpha: 1, scale: 1, duration: 0.85, clearProps: 'transform' }, 0.12);
    if (texts.length) tl.to(texts, { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.08, clearProps: 'transform' }, 0.22);
    if (wrap) tl.to(wrap, { y: 0, autoAlpha: 1, scale: 1, duration: 0.9, clearProps: 'transform' }, 0.32);

    let repoTl = null;
    if (window.ScrollTrigger && (secTitle || repos.length)) {
      gsap.registerPlugin(ScrollTrigger);
      repoTl = gsap.timeline({
        scrollTrigger: { trigger: '.gh-repos-sec', start: 'top 84%', once: true }
      })
        .to(secTitle, { y: 0, autoAlpha: 1, duration: 0.7, clearProps: 'transform' }, 0)
        .to(repos, { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.09, clearProps: 'transform' }, 0.16);
    } else {
      gsap.set([secTitle].concat(repos).filter(Boolean), { y: 0, autoAlpha: 1 });
    }

    return function cleanup() {
      tl.kill();
      if (repoTl) repoTl.kill();
    };
  }

  if (window.NCJPage && window.NCJPage.define) {
    window.NCJPage.define('githubAnim', initGithubAnim);
  } else {
    initGithubAnim();
  }
})();
