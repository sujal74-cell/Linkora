/*
 * Linkora text ring — the scroll-driven MSDF circle shared by the home page
 * and the motion lab. Adapted from David Faure + Codrops' 3D Text Circle.
 * Original MIT license: ../../licenses/codrops/LICENSE.txt
 * Original implementation: https://github.com/davidfaure/3d-text-circle-animation-codrops
 * MSDF geometry: three-msdf-text-utils 1.1.7 (ISC), unmodified UMD distribution.
 *
 * Native scrolling only: the ring reads a scroll value, it never moves the page.
 * It renders while something is moving and stops when settled, hidden, paused,
 * or (optionally) scrolled out of view.
 */
import * as THREE from './vendor/three.module.min.js';

export const RING_WORDS = [
  'LINKORA', 'YOUR TEAM IS', 'ONE LINK AWAY', 'DISCOVER', 'CONNECT',
  'LINKORA', 'BUILD TOGETHER', 'ONE LINK AWAY', 'CREATE', 'COLLABORATE',
  'LINKORA', 'YOUR TEAM IS', 'ONE LINK AWAY', 'MATCH', 'SHIP',
  'LINKORA', 'SHARED SKILLS', 'ONE LINK AWAY', 'FORM A TEAM', 'SUBMIT'
];

/* Narrow stages cannot afford the long phrases above: the width forces the
   type down until it is barely readable. Short equivalents keep the same
   message and the same ring, at a legible size. */
export const RING_WORDS_COMPACT = [
  'LINKORA', 'TEAMS', 'CONNECT', 'DISCOVER', 'BUILD',
  'LINKORA', 'MATCH', 'SHIP', 'CREATE', 'SHARE',
  'LINKORA', 'SKILLS', 'IDEAS', 'PAIR', 'DESIGN',
  'LINKORA', 'FORM', 'SUBMIT', 'BUILD', 'LAUNCH'
];

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const lerp = (start, end, amount) => (1 - amount) * start + amount * end;

/**
 * Longest word in the ring, measured in font units with the ring radius as
 * 1. Each word starts at its ring position, so the far end of the longest
 * word decides how far the composition reaches beyond the centre.
 */
export function ringGlyphReach(words, font) {
  const glyphs = new Map((font.chars || []).map(glyph => [glyph.id, glyph]));
  let reach = 0;
  words.forEach(word => {
    let advance = 0;
    for (const character of word) {
      const glyph = glyphs.get(character.codePointAt(0));
      if (!glyph) continue;
      reach = Math.max(reach, advance + glyph.xoffset + glyph.width);
      advance += glyph.xadvance;
    }
  });
  return reach || 300;
}

/* Codrops uses 0.008; a wide, short stage can afford a little more. */
const MAX_GLYPH = 0.012;

/**
 * Largest glyph scale whose ring still fits within `target` world units of the
 * stage centre. A point at font distance (x, line) from its ring position sits
 * at most `hypot(1 + x * glyph, line * glyph)` from the centre over a full
 * turn; solving that against `target` keeps every word inside the stage.
 */
export function glyphScaleFor(target, reach, lineHeight) {
  if (!(target > 1)) return 0; // no room beyond the unit-radius ring itself
  const a = reach * reach + lineHeight * lineHeight;
  const b = 2 * reach;
  const c = 1 - target * target;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return 0;
  return Math.min((-b + Math.sqrt(discriminant)) / (2 * a), MAX_GLYPH);
}

/* Probe with a throwaway context and release it at once: browsers cap live
   contexts per page, and three.js logs noisy errors when creation fails. */
export function hasWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch (_) {
    return false;
  }
}

let utilsPromise = null;
function loadMsdfUtils() {
  if (window.bundle && window.bundle.MSDFTextGeometry) return Promise.resolve();
  if (!utilsPromise) {
    window.three = THREE; // the unmodified UMD distribution reads this global
    utilsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('./vendor/three-msdf-text-utils.js', import.meta.url).href;
      script.onload = () => resolve();
      script.onerror = () => {
        utilsPromise = null;
        reject(new Error('MSDF utility could not be loaded'));
      };
      document.head.appendChild(script);
    });
  }
  return utilsPromise;
}

async function loadAssets() {
  const [fontResponse, vertexResponse, fragmentResponse] = await Promise.all([
    fetch(new URL('../fonts/msdf/Neuton-Regular-msdf.json', import.meta.url)),
    fetch(new URL('./vendor/codrops-text-vertex.glsl', import.meta.url)),
    fetch(new URL('./vendor/codrops-text-fragment.glsl', import.meta.url)),
    loadMsdfUtils()
  ]);
  if (!fontResponse.ok || !vertexResponse.ok || !fragmentResponse.ok) throw new Error('A local MSDF asset was not found');
  const [font, vertexShader, fragmentShader] = await Promise.all([
    fontResponse.json(), vertexResponse.text(), fragmentResponse.text()
  ]);
  const atlas = await new THREE.TextureLoader().loadAsync(new URL('../fonts/msdf/Neuton-Regular.png', import.meta.url).href);
  return { font, vertexShader, fragmentShader, atlas };
}

/* Codrops offsets the group (x = -sizes.width / 2) so the ring reads as a
   partial circle beside content. This default mirrors it to the right of the
   copy on wide screens and centres it on phones. `sizes` are world units and
   `fit` picks a glyph scale the whole ring fits, so the type never runs past
   the stage and gets cut off by the nav or the screen edge. */
function defaultLayout({ sizes, fit }) {
  const wide = window.innerWidth >= 900;
  const x = wide ? sizes.width * 0.24 : 0;
  const y = wide ? 0 : -sizes.height * 0.22;
  return {
    x,
    y,
    scale: 1,
    glyph: fit({ x, y, compact: window.innerWidth < 700 }),
    compact: window.innerWidth < 700
  };
}

/**
 * Mount a text ring on a stage element.
 * @param {HTMLElement} stage    element whose box sizes the canvas
 * @param {object} options
 *   canvas            HTMLCanvasElement (default: first canvas in stage)
 *   words             word list for the ring (default: RING_WORDS)
 *   pickWords(ctx)    may return a different word list for the current stage size
 *   getScroll()       scroll value that drives rotation (default: window.scrollY)
 *   entrance          'immediate' | 'visible' — when the sweep-in plays
 *   gateOnVisibility  render only while the stage intersects the viewport
 *   layout(ctx)       returns { x, y, scale, glyph, compact } in world units
 *   opacity(ctx)      text opacity for { dark, compact }
 *   maxPixelRatio     device-pixel-ratio cap on wide screens
 */
export function mountTextRing(stage, options = {}) {
  const canvas = options.canvas || stage.querySelector('canvas');
  // A compact word set can be supplied for stages too narrow for the full phrases.
  let words = options.words || RING_WORDS;
  const pickWords = options.pickWords || null;
  const getScroll = options.getScroll || (() => window.scrollY);
  const layout = options.layout || defaultLayout;
  const opacityFor = options.opacity || (() => 0.92);
  const entranceMode = options.entrance || 'immediate';
  const gate = options.gateOnVisibility === true;
  const maxRatio = options.maxPixelRatio || 1.8;
  let count = words.length;
  let angleStep = ((count / 10) * Math.PI) / count; // original Codrops spacing
  const reshuffle = next => {
    words = next;
    count = words.length;
    angleStep = ((count / 10) * Math.PI) / count;
  };

  const abort = new AbortController();
  const listen = (target, type, handler, extra) =>
    target.addEventListener(type, handler, Object.assign({ signal: abort.signal }, extra));

  let renderer = null, scene = null, camera = null, group = null, atlas = null;
  let meshes = [];
  let frame = 0, frames = 0, quiet = 0;
  let loaded = false, disposed = false, paused = false, introPlaying = false, entered = false;
  let visible = !gate;
  let timeline = null, visibilityObserver = null, themeObserver = null;
  let speedFactor = options.speed ?? 0.0007;
  let amplitude = options.amplitude ?? 0.004;
  let sizes = { width: 1, height: 1 };
  let place = { x: 0, y: 0, scale: 1, glyph: 0.008, compact: false };
  let fontData = null, vertexShader = '', fragmentShader = '';
  let glyphReach = 300;
  let glyphLine = 53;
  const motion = { target: 0, current: 0, speed: 0 };
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

  function position(mesh, index, scroll) {
    const turn = scroll * speedFactor;
    mesh.rotation.z = (index / count) * Math.PI * 2 - turn;
    mesh.position.x = Math.cos(index * angleStep - turn);
    mesh.position.y = Math.sin(index * angleStep - turn);
  }

  function requestRender() {
    if (frame || disposed || paused || document.hidden || !loaded || !visible) return;
    quiet = 0;
    frame = requestAnimationFrame(update);
  }

  function update() {
    frame = 0;
    if (disposed || paused || document.hidden || !loaded || !visible) return;
    const reduced = reducedQuery.matches;
    const previous = motion.current;
    motion.current = reduced ? 0 : lerp(motion.current, motion.target, 0.16);
    const speedTarget = reduced ? 0 : (motion.target - motion.current) * 0.001;
    motion.speed = lerp(motion.speed, speedTarget, 0.16);
    meshes.forEach((mesh, index) => {
      mesh.material.uniforms.uSpeed.value = motion.speed;
      mesh.material.uniforms.uAmplitude.value = amplitude;
      position(mesh, index, motion.current);
    });
    renderer.render(scene, camera);
    frames += 1;
    const settled = reduced || (
      Math.abs(motion.target - motion.current) < 0.03 &&
      Math.abs(motion.speed) < 0.00001 &&
      Math.abs(previous - motion.current) < 0.03
    );
    if (!introPlaying && settled && ++quiet > 8) return;
    frame = requestAnimationFrame(update);
  }

  function applyTheme() {
    if (!loaded) return;
    const ink = isDark() ? 0.95 : 0.08;
    const opacity = opacityFor({ dark: isDark(), compact: place.compact });
    meshes.forEach(mesh => {
      mesh.material.uniforms.uColorBlack.value.set(ink, ink, ink);
      mesh.material.uniforms.uOpacity.value = opacity;
    });
    requestRender();
  }

  function restingX() {
    // Until a 'visible' entrance has played, keep the group off-screen so the
    // sweep-in never starts by snapping a resting ring away.
    return entranceMode === 'visible' && !entered ? -sizes.width * 2 : place.x;
  }

  function resize() {
    if (!renderer) return;
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const ratioCap = width < 700 ? Math.min(1.35, maxRatio) : maxRatio;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratioCap));
    renderer.setSize(width, height, false);
    const fov = camera.fov * Math.PI / 180;
    const viewHeight = 2 * Math.tan(fov / 2) * camera.position.z;
    sizes = { width: viewHeight * camera.aspect, height: viewHeight };
    if (loaded && pickWords) {
      const next = pickWords({ width, height });
      if (next && next !== words) {
        reshuffle(next);
        buildMeshes();
      }
    }
    /* Keep a margin on every side: the nav floats over the top of the stage and
       the outermost words are the ones that read as clipped. */
    const fit = ({ x = 0, y = 0, compact = false }) => {
      const marginX = viewHeight * (compact ? 0.03 : 0.045);
      // The nav floats over the top of the stage, so the top needs more room.
      const marginTop = viewHeight * (compact ? 0.06 : 0.1);
      const marginBottom = viewHeight * (compact ? 0.04 : 0.06);
      const roomX = sizes.width / 2 - Math.abs(x) - marginX;
      const roomTop = sizes.height / 2 - y - marginTop;
      const roomBottom = sizes.height / 2 + y - marginBottom;
      const target = Math.min(roomX, roomTop, roomBottom);
      return glyphScaleFor(target, glyphReach, glyphLine) || MAX_GLYPH;
    };
    place = Object.assign({ x: 0, y: 0, scale: 1, glyph: 0.008, compact: false }, layout({ width, height, sizes, fit }));
    group.scale.setScalar(place.scale);
    group.position.y = place.y;
    if (!introPlaying) group.position.x = restingX();
    meshes.forEach(mesh => mesh.scale.set(place.glyph, -place.glyph, place.glyph));
    applyTheme();
  }

  function entrance() {
    if (!loaded || disposed) return;
    entered = true;
    if (timeline) { timeline.kill(); timeline = null; }
    if (reducedQuery.matches || !window.gsap) {
      introPlaying = false;
      group.position.x = place.x;
      motion.target = motion.current = reducedQuery.matches ? 0 : getScroll();
      requestRender();
      return;
    }
    /* Tutorial entrance: the group sweeps in from outside the screen while the
       circle spins up from a randomised negative scroll, both over 0.8s. The
       source's cubic-bezier(0.6,0.01,-0.05,0.9) is not a GSAP ease string, so
       power4.inOut reproduces that slow-in/slow-out curve. */
    introPlaying = true;
    const settle = getScroll();
    const ease = 'power4.inOut';
    group.position.x = -sizes.width * 2;
    motion.target = settle + Math.min(-1500, -Math.random() * window.innerHeight * 6);
    timeline = gsap.timeline({
      onUpdate: requestRender,
      onComplete: () => {
        introPlaying = false;
        timeline = null;
        motion.target = getScroll();
        requestRender();
      }
    });
    timeline.to(group.position, { x: place.x, duration: 0.8, ease }, 0)
      .to(motion, { target: settle, duration: 0.8, ease }, '<');
  }

  function onScroll() {
    /* The entrance owns motion.target while it plays; scroll resumes after. */
    if (!introPlaying && !reducedQuery.matches) motion.target = getScroll();
    requestRender();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (timeline) timeline.kill();
    if (visibilityObserver) visibilityObserver.disconnect();
    if (themeObserver) themeObserver.disconnect();
    meshes.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
    meshes = [];
    if (atlas) atlas.dispose();
    if (renderer) renderer.dispose();
  }

  function buildMeshes() {
    const { MSDFTextGeometry, uniforms } = window.bundle;
    meshes.forEach(mesh => { group.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); });
    meshes = words.map(word => {
      // Clone the library's shared uniform objects so each mesh owns its own.
      const shared = THREE.UniformsUtils.clone(Object.assign({}, uniforms.common, uniforms.rendering, uniforms.strokes));
      const material = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        defines: { IS_SMALL: false },
        uniforms: Object.assign({
          uColorBlack: { value: new THREE.Vector3(0.08, 0.08, 0.08) },
          uSpeed: { value: 0 },
          uAmplitude: { value: amplitude }
        }, shared),
        vertexShader,
        fragmentShader
      });
      material.uniforms.uMap.value = atlas;
      const mesh = new THREE.Mesh(new MSDFTextGeometry({ text: word, font: fontData }), material);
      group.add(mesh);
      return mesh;
    });
    glyphReach = ringGlyphReach(words, fontData);
  }

  async function init() {
    if (!canvas) throw new Error('The text ring canvas is missing');
    if (!hasWebGL()) throw new Error('WebGL is unavailable');
    const assets = await loadAssets();
    if (disposed) { assets.atlas.dispose(); return; }
    atlas = assets.atlas;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
    camera.position.z = 5;
    group = new THREE.Group();
    scene.add(group);

    fontData = assets.font;
    glyphLine = (assets.font.common && assets.font.common.lineHeight) || 53;
    vertexShader = assets.vertexShader;
    fragmentShader = assets.fragmentShader;
    buildMeshes();

    loaded = true;
    const reduced = reducedQuery.matches;
    if (reduced) entered = true;
    motion.target = reduced ? 0 : getScroll();
    motion.current = entranceMode === 'immediate' || reduced ? 0 : motion.target;
    resize();

    listen(window, 'scroll', onScroll, { passive: true });
    listen(window, 'resize', resize, { passive: true });
    listen(document, 'visibilitychange', () => { if (!document.hidden) requestRender(); });
    listen(reducedQuery, 'change', () => {
      if (timeline) { timeline.kill(); timeline = null; }
      introPlaying = false;
      if (reducedQuery.matches) entered = true;
      group.position.x = restingX();
      motion.target = motion.current = reducedQuery.matches ? 0 : getScroll();
      if (options.onReducedChange) options.onReducedChange(reducedQuery.matches);
      requestRender();
    });
    themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (gate && 'IntersectionObserver' in window) {
      visibilityObserver = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        visible = entry.isIntersecting;
        if (!visible) {
          if (frame) { cancelAnimationFrame(frame); frame = 0; }
          return;
        }
        if (entranceMode === 'visible' && !entered && entry.intersectionRatio >= 0.3) entrance();
        requestRender();
      }, { threshold: [0, 0.3, 0.6] });
      visibilityObserver.observe(stage);
    } else {
      visible = true;
      if (entranceMode === 'visible' && !entered) entrance();
    }
    if (entranceMode === 'immediate') entrance();
    requestRender();
  }

  // Keep the scene across back/forward-cache restores; free it on real unloads.
  listen(window, 'pagehide', event => { if (!event.persisted) dispose(); });

  const ready = init().catch(error => { dispose(); throw error; });

  return {
    ready,
    replay() { entrance(); },
    setPaused(value) {
      paused = !!value;
      if (paused) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
      } else {
        requestRender();
      }
    },
    setSpeed(value) { speedFactor = value; requestRender(); },
    setAmplitude(value) { amplitude = value; requestRender(); },
    state() { return { loaded, visible, entered, paused, introPlaying, running: frame !== 0, frames }; },
    dispose
  };
}
