/* Linkora motion orchestrator. Loads page-scoped canonical effects only after
 * their dependencies are available; native scrolling is never replaced.
 * GSAP Vault MIT license: ../../licenses/gsap-vault/LICENSE.txt */
(function () {
  'use strict';
  var scriptUrl = document.currentScript && document.currentScript.src;
  var BASE = new URL('./', scriptUrl || (location.origin + '/assets/js/'));
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  var loaded = Object.create(null);

  function loadScript(name) {
    if (loaded[name]) return loaded[name];
    loaded[name] = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = new URL(name, BASE).href;
      script.async = false;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('Could not load ' + name)); };
      document.body.appendChild(script);
    });
    return loaded[name];
  }

  function afterSplash(callback) {
    var splash = document.getElementById('splash');
    if (!splash) { callback(); return; }
    var called = false;
    function start() { if (!called) { called = true; callback(); } }
    document.addEventListener('linkora:splash-complete', start, { once: true });
    /* A safety valve keeps content available if an intro stylesheet fails. */
    window.setTimeout(start, 4200);
  }

  function landingEntrance() {
    if (reduced.matches || !window.gsap) return;
    var hero = document.querySelector('.motion-hero');
    if (!hero || hero.dataset.entered) return;
    hero.dataset.entered = 'true';
    var ctx = gsap.context(function () {
      var timeline = gsap.timeline({ defaults: { ease: 'power3.out' } });
      timeline.fromTo('.motion-headline__line', { yPercent: 112, rotateX: -8 }, { yPercent: 0, rotateX: 0, duration: 1.05, stagger: .12 }, 0)
        .fromTo('.motion-hero__eyebrow', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .65 }, .08)
        .fromTo('.motion-hero__lead,.motion-typewriter', { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: .7, stagger: .08 }, .38)
        .fromTo('.motion-hero__actions', { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: .65 }, .53)
        .fromTo('.motion-hero__proof', { opacity: 0 }, { opacity: 1, duration: .6 }, .67)
        .fromTo('.motion-hero__stats .stat', { y: 24, opacity: 0, scale: .97 }, { y: 0, opacity: 1, scale: 1, duration: .65, stagger: .07 }, .66);
    }, hero);
    window.addEventListener('pagehide', function () { ctx.revert(); }, { once: true });
  }

  function initSpotlight() {
    var root = document.querySelector('[data-spotlight]');
    if (!root || !window.gsap) return;
    if (window.matchMedia('(pointer: coarse)').matches) {
      root.dataset.spotlightIdle = 'false';
      root.dataset.spotlightIntensity = '0.55';
    }
    var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 80); };
    var requested = false;
    function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
    function load() {
      if (requested) return;
      requested = true;
      idle(function () {
        import(new URL('vendor/three.module.min.js', BASE).href).then(function (THREE) {
          window.THREE = THREE;
          return loadScript('vendor/spotlight-background.js');
        }).catch(function (error) {
          document.documentElement.classList.remove('gl');
          console.warn('Linkora spotlight is using its CSS fallback.', error.message);
        });
      }, { timeout: 900 });
    }
    /* The WebGL spotlight is a dark-theme effect. On the light (default) theme
       the CSS beams render instead, so it only starts — or resumes — in dark. */
    if (isDark()) load();
    var themeWatch = new MutationObserver(function () {
      if (isDark()) {
        if (!requested) load();
        else if (window.SpotlightBackground) window.SpotlightBackground.play();
      } else if (window.SpotlightBackground) {
        window.SpotlightBackground.pause();
      }
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('pagehide', function () { themeWatch.disconnect(); }, { once: true });
  }

  function initLanding() {
    if (!window.gsap || !window.ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);
    document.documentElement.dataset.smooth = 'off';
    loadScript('vendor/parallax-hero.js').catch(function (error) {
      console.warn('Linkora parallax is unavailable; the hero remains static.', error.message);
    });
    afterSplash(function () {
      landingEntrance();
      initSpotlight();
      document.documentElement.classList.add('motion-gsap-ready');
      var tasks = [loadScript('vendor/typewriter-text.js')];
      if (document.querySelector('[data-clip-reveal]')) {
        tasks.push(loadScript('vendor/image-clip-reveal.js'));
      }
      Promise.all(tasks).then(function () {
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
        var showcase = document.querySelector('.motion-showcase__clip img');
        if (showcase && !showcase.complete) showcase.addEventListener('load', function () { ScrollTrigger.refresh(); }, { once: true });
        else ScrollTrigger.refresh();
      }).catch(function (error) {
        document.documentElement.classList.remove('motion-gsap-ready');
        console.warn('A landing enhancement was not loaded; static content remains available.', error.message);
      });
    });
  }

  function initWorkspace() {
    if (!window.gsap || !document.querySelector('[data-motion-tabs]')) return;
    loadScript('vendor/sliding-indicator-tabs.js').then(function () {
      document.documentElement.classList.add('motion-tabs-ready');
      document.dispatchEvent(new CustomEvent('linkora:tabs-ready'));
    }).catch(function (error) {
      document.documentElement.classList.remove('motion-tabs-ready');
      document.querySelectorAll('[data-motion-tabs]').forEach(function (group) {
        group.removeAttribute('data-motion-tabs');
      });
      if (typeof bindTabs === 'function') bindTabs();
      console.warn('Linkora animated tabs are using the original fallback.', error.message);
    });
  }

  /* --------------------------------------------------------------------
     Global multi-page choreography & tactile micro-animations
     -------------------------------------------------------------------- */
  function initPageHeader() {
    if (reduced.matches || !window.gsap) return;
    var head = document.querySelector('.pagehead');
    if (!head || head.dataset.animated) return;
    head.dataset.animated = '1';
    var parts = head.querySelectorAll('.crumb, h1, p');
    if (!parts.length) return;
    gsap.fromTo(parts,
      { y: 18, scale: 0.985 },
      { y: 0, scale: 1, duration: 0.62, stagger: 0.08, ease: 'power3.out', clearProps: 'transform' }
    );
  }

  function staggerElements(nodes) {
    if (reduced.matches) return;
    var list = Array.prototype.slice.call(nodes).filter(function (el) {
      return el && el.nodeType === 1 && !el.dataset.uiEntered && !el.closest('.motion-hero');
    });
    if (!list.length) return;
    list.slice(0, 28).forEach(function (el, idx) {
      el.dataset.uiEntered = '1';
      el.style.setProperty('--enter-delay', Math.min(idx * 36, 320) + 'ms');
      el.classList.add('ui-anim-enter');
      el.addEventListener('animationend', function () {
        el.classList.remove('ui-anim-enter');
        el.style.removeProperty('--enter-delay');
      }, { once: true });
    });
  }

  function initDynamicChoreography() {
    if (reduced.matches) return;
    var selector = 'main .card, main .stat, main .item, main .ktask, main .msg, main .table tr, main .field';
    staggerElements(document.querySelectorAll(selector));
    if (typeof MutationObserver === 'undefined') return;
    var root = document.querySelector('main') || document.body;
    var mo = new MutationObserver(function (mutations) {
      var added = [];
      mutations.forEach(function (m) {
        m.addedNodes.forEach(function (node) {
          if (node.nodeType !== 1) return;
          if (node.matches && node.matches('.card,.stat,.item,.ktask,.msg,.table tr')) added.push(node);
          if (node.querySelectorAll) {
            node.querySelectorAll('.card,.stat,.item,.ktask,.msg,.table tr').forEach(function (c) { added.push(c); });
          }
        });
      });
      if (added.length) {
        staggerElements(added);
        observeIconsAndScores();
      }
    });
    mo.observe(root, { childList: true, subtree: true });
    window.addEventListener('pagehide', function () { mo.disconnect(); }, { once: true });
  }

  function initInteractiveSurfaces() {
    if (reduced.matches || !finePointer.matches) return;
    var activeCard = null;
    var raf = 0;
    document.addEventListener('pointermove', function (e) {
      if (!e.target || !e.target.closest) return;
      var card = e.target.closest('.card,.stat,.fcard,.picard,.ktask');
      if (activeCard && activeCard !== card) {
        activeCard.style.setProperty('--rx', '0deg');
        activeCard.style.setProperty('--ry', '0deg');
      }
      activeCard = card;
      if (!card || raf) return;
      var cx = e.clientX, cy = e.clientY;
      raf = requestAnimationFrame(function () {
        raf = 0;
        if (!activeCard) return;
        var r = activeCard.getBoundingClientRect();
        if (r.width < 10 || r.height < 10) return;
        var px = (cx - r.left) / r.width;
        var py = (cy - r.top) / r.height;
        activeCard.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        activeCard.style.setProperty('--my', (py * 100).toFixed(1) + '%');
        /* Gentle 3D tilt: smaller on large container cards so forms stay steady. */
        var maxTilt = (r.width > 520 || r.height > 420) ? 0.8 : 2.6;
        activeCard.style.setProperty('--rx', ((0.5 - py) * maxTilt).toFixed(2) + 'deg');
        activeCard.style.setProperty('--ry', ((px - 0.5) * maxTilt).toFixed(2) + 'deg');
      });
    }, { passive: true });
    document.addEventListener('pointerleave', function () {
      if (activeCard) {
        activeCard.style.setProperty('--rx', '0deg');
        activeCard.style.setProperty('--ry', '0deg');
        activeCard = null;
      }
    }, { passive: true });
  }

  function initMagneticControls() {
    if (reduced.matches || !finePointer.matches) return;
    var activeBtn = null;
    document.addEventListener('pointermove', function (e) {
      if (!e.target || !e.target.closest) return;
      var btn = e.target.closest('.btn,.nav-links a,.sb-link,.chip.pick');
      if (activeBtn && activeBtn !== btn) {
        activeBtn.style.setProperty('--mag-x', '0px');
        activeBtn.style.setProperty('--mag-y', '0px');
      }
      activeBtn = btn;
      if (!btn) return;
      var r = btn.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * 3.5;
      var dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * 2.5;
      btn.style.setProperty('--mag-x', dx.toFixed(2) + 'px');
      btn.style.setProperty('--mag-y', dy.toFixed(2) + 'px');
    }, { passive: true });
  }

  var iconScoreObserver = null;
  function animateScoreRing(el) {
    if (el.dataset.scoreAnimated) return;
    el.dataset.scoreAnimated = '1';
    var raw = el.style.getPropertyValue('--v') || '0';
    var target = parseFloat(raw) || 0;
    if (reduced.matches) {
      el.style.setProperty('--p', String(target));
      return;
    }
    var span = el.querySelector('span');
    var suffix = span && /%/.test(span.textContent) ? '%' : '';
    var state = { val: 0 };
    if (window.gsap) {
      gsap.to(state, {
        val: target,
        duration: 1.05,
        ease: 'power3.out',
        onUpdate: function () {
          el.style.setProperty('--p', state.val.toFixed(1));
          if (span) span.textContent = Math.round(state.val) + suffix;
        }
      });
    } else {
      el.style.setProperty('--p', String(target));
    }
  }

  function observeIconsAndScores() {
    if (reduced.matches || typeof IntersectionObserver === 'undefined') return;
    if (!iconScoreObserver) {
      iconScoreObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          iconScoreObserver.unobserve(el);
          if (el.classList.contains('score')) {
            animateScoreRing(el);
          } else {
            el.classList.add('svg-draw');
          }
        });
      }, { threshold: 0.15 });
    }
    document.querySelectorAll('.icon, .ficon svg, .sb-link svg, .stat-ic svg, .notif-icon svg, .score').forEach(function (el) {
      if (el.dataset.motionObserved) return;
      el.dataset.motionObserved = '1';
      iconScoreObserver.observe(el);
    });
  }

  function init() {
    var page = document.querySelector('meta[name="linkora-page"]');
    var name = page ? page.content : (location.pathname.split('/').pop() || 'index.html');
    if (name === 'index.html') initLanding();
    if (name === 'workspace.html') initWorkspace();
    initPageHeader();
    initDynamicChoreography();
    initInteractiveSurfaces();
    initMagneticControls();
    observeIconsAndScores();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
