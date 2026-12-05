/*
 * Home page: the scroll-driven MSDF text ring from the motion lab, mounted on
 * the landing page. Shares ./text-ring.js (Codrops 3D Text Circle, MIT).
 * three.js and the font atlas are only fetched once the section is close.
 */
import { mountTextRing, RING_WORDS, RING_WORDS_COMPACT } from './text-ring.js';

const section = document.querySelector('[data-text-ring]');

if (section) {
  const stage = section.querySelector('.orbit__stage');
  let started = false;

  const start = () => {
    if (started) return;
    started = true;
    const ring = mountTextRing(stage, {
      canvas: section.querySelector('.orbit__canvas'),
      // Measured from the section's own top, so the ring turns as the section
      // travels through the viewport, wherever it sits on the page.
      getScroll: () => -section.getBoundingClientRect().top,
      entrance: 'visible',
      gateOnVisibility: true,
      // Phones and portrait tablets get the short word set so the type stays
      // readable instead of shrinking to fit the long phrases.
      pickWords: ({ width }) => (width < 900 ? RING_WORDS_COMPACT : RING_WORDS),
      maxPixelRatio: 1.6,
      layout: ({ width, sizes, fit }) => {
        // Wide stages put the ring beside the copy; narrow ones stack it under
        // the copy. Either way the fitter sizes the type to the room that is
        // left, so no word runs off the side or under the floating nav.
        const wide = width >= 900;
        const x = wide ? sizes.width * 0.24 : 0;
        const y = wide ? 0 : -sizes.height * 0.16;
        const compact = width < 700;
        return {
          x,
          y,
          scale: 1,
          glyph: fit({ x, y, compact }),
          compact: !wide
        };
      },
      // Behind the copy on narrow screens, so it steps back a little there.
      opacity: ({ compact }) => (compact ? 0.5 : 0.92)
    });
    window.LinkoraOrbit = ring;
    ring.ready
      .then(() => section.classList.add('is-ring-ready'))
      .catch(error => {
        section.classList.add('is-ring-fallback');
        console.warn('Linkora orbit is using its static fallback:', error.message);
      });
  };

  /* Chapter counter: updates only while the section is on screen. */
  const chapter = section.querySelector('.orbit__progress span:first-child');
  let ticking = false;
  const updateChapter = () => {
    ticking = false;
    const rect = section.getBoundingClientRect();
    const total = Math.max(1, rect.height - window.innerHeight);
    const progress = Math.min(1, Math.max(0, -rect.top / total));
    section.style.setProperty('--orbit-progress', progress.toFixed(3));
    if (chapter) chapter.textContent = progress < 0.02 ? 'Chapter 01' : progress > 0.98 ? 'Continue below' : 'Turning';
  };
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateChapter);
  }, { passive: true });
  updateChapter();

  if ('IntersectionObserver' in window) {
    const nearby = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      nearby.disconnect();
      start();
    }, { rootMargin: '600px 0px' });
    nearby.observe(section);
  } else {
    start();
  }
}
