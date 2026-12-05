/*
 * Landing-page text reveal.
 * Splits only large static copy into words and drives each word with the
 * native CSS view() timeline. Without support, or with reduced motion, the
 * original text stays exactly as authored. No GSAP and no scroll hijacking.
 */
(function () {
  'use strict';
  var supported = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline', 'view()'));
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!supported || reduced) return;

  // Deliberately narrow: section headings/body copy and the closing CTA only.
  // Feature cards and app widgets keep their own single reveal, so two systems
  // never animate the same element.
  var SELECTOR = [
    '.sec-head h2', '.sec-head p',
    '.split > div.reveal-slide-left h2', '.split > div.reveal-slide-left p',
    '.cta-bg h2', '.cta-bg p'
  ].join(',');

  function split(el) {
    var source = el.textContent.replace(/\s+/g, ' ').trim();
    if (!source || source.length > 600) return;
    var index = 0;
    var frag = document.createDocumentFragment();
    // Rebuild each text node but clone <br> and other inline nodes as-is, so
    // the original line breaks and hierarchy survive the enhancement.
    Array.prototype.forEach.call(el.childNodes, function (node) {
      if (node.nodeType !== 3) {
        frag.appendChild(node.cloneNode(true));
        return;
      }
      var words = node.textContent.match(/\S+/g) || [];
      words.forEach(function (word, wordIndex) {
        if (wordIndex) frag.appendChild(document.createTextNode(' '));
        var span = document.createElement('span');
        span.className = 'tr-word';
        span.textContent = word;
        // Earlier words settle while the block is entering; later words follow
        // through its cover phase. Both caps keep the last word readable before
        // the element leaves the viewport.
        var start = Math.min(index * 1.1, 26);
        var end = Math.min(30 + index * 1.3, 72);
        span.style.setProperty('--tr-start', 'entry ' + start + '%');
        span.style.setProperty('--tr-end', 'cover ' + end + '%');
        frag.appendChild(span);
        index += 1;
      });
    });
    if (!index) return;
    el.replaceChildren(frag);
    el.setAttribute('data-text-reveal', 'true');
  }

  function init() {
    var targets = Array.prototype.slice.call(document.querySelectorAll(SELECTOR));
    if (!targets.length) return;
    requestAnimationFrame(function () {
      targets.forEach(split);
      document.documentElement.classList.add('text-reveal-ready');
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
