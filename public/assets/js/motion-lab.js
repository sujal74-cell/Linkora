/*
 * Linkora Motion Lab — controls around the shared text ring (./text-ring.js),
 * adapted from David Faure + Codrops' 3D Text Circle.
 * Original MIT license: ../../licenses/codrops/LICENSE.txt
 * Original implementation: https://github.com/davidfaure/3d-text-circle-animation-codrops
 */
import { mountTextRing } from './text-ring.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const status = document.getElementById('lab-status');
const replay = document.getElementById('lab-replay');
const pause = document.getElementById('lab-pause');
const themeButton = document.getElementById('lab-theme');
const speed = document.getElementById('lab-speed');
const distortion = document.getElementById('lab-distortion');

const setStatus = message => { status.textContent = message; };
const readyMessage = () => (reduced.matches
  ? 'Reduced motion: a static WebGL composition is shown.'
  : 'MSDF scene ready. Scroll to rotate.');
const isDark = () => document.documentElement.dataset.theme === 'dark';
const syncThemeLabel = () => { themeButton.textContent = isDark() ? 'Light theme' : 'Dark theme'; };

const ring = mountTextRing(document.getElementById('lab-stage'), {
  canvas: document.getElementById('webgl'),
  entrance: 'immediate',
  getScroll: () => window.scrollY,
  onReducedChange: () => setStatus(readyMessage())
});

speed.addEventListener('input', () => {
  ring.setSpeed(Number(speed.value) / 100000);
  document.getElementById('lab-speed-value').value = speed.value + '%';
});
distortion.addEventListener('input', () => {
  ring.setAmplitude(Number(distortion.value) / 10000);
  document.getElementById('lab-distortion-value').value = distortion.value + '%';
});
replay.addEventListener('click', () => ring.replay());
pause.addEventListener('click', () => {
  const next = pause.getAttribute('aria-pressed') !== 'true';
  ring.setPaused(next);
  pause.setAttribute('aria-pressed', String(next));
  pause.textContent = next ? 'Resume motion' : 'Pause motion';
  setStatus(next ? 'Motion paused. Native scrolling is unchanged.' : 'Motion resumed.');
});
themeButton.addEventListener('click', () => {
  // The ring follows html[data-theme] on its own; only the label lives here.
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('linkora_theme', next); } catch (_) {}
  syncThemeLabel();
});
syncThemeLabel();

ring.ready.then(() => {
  document.documentElement.classList.add('lab-webgl-ready');
  setStatus(readyMessage());
}).catch(error => {
  console.warn('Linkora motion lab is using its static fallback:', error.message);
  document.documentElement.classList.remove('lab-webgl-ready');
  setStatus('WebGL or a local asset is unavailable. The static Linkora message is shown.');
  replay.disabled = true;
  pause.disabled = true;
});
