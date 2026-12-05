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

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const lerp = (start, end, amount) => (1 - amount) * start + amount * end;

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
   copy on wide screens and centres it on phones. */
function defaultLayout({ width, sizes }) {
  const compact = width < 700;
  return {
    x: sizes.width * (window.innerWidth < 900 ? 0 : 0.42),
    y: compact ? -0.35 : 0,
    scale: compact ? 0.72 : 1,
    glyph: compact ? 0.0054 : 0.008,
    compact
  };
}

/**
 * Mount a text ring on a stage element.
 * @param {HTMLElement} stage    element whose box sizes the canvas
 * @param {object} options
 *   canvas            HTMLCanvasElement (default: first canvas in stage)
 *   getScroll()       scroll value that drives rotation (default: window.scrollY)
 *   entrance          'immediate' | 'visible' — when the sweep-in plays
 *   gateOnVisibility  render only while the stage intersects the viewport
 *   layout(ctx)       returns { x, y, scale, glyph, compact } in world units
 *   opacity(ctx)      text opacity for { dark, compact }
 *   maxPixelRatio     device-pixel-ratio cap on wide screens
 */
export function mountTextRing(stage, options = {}) {
  const canvas = options.canvas || stage.querySelector('canvas');
  const words = options.words || RING_WORDS;
  const getScroll = options.getScroll || (() => window.scrollY);
  const layout = options.layout || defaultLayout;
  const opacityFor = options.opacity || (() => 0.92);
  const entranceMode = options.entrance || 'immediate';
  const gate = options.gateOnVisibility === true;
  const maxRatio = options.maxPixelRatio || 1.8;
  const count = words.length;
  const angleStep = ((count / 10) * Math.PI) / count; // original Codrops spacing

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
    motion.current = reduced ? 0 : lerp(motion.current, motion.target, 0.1);
    const speedTarget = reduced ? 0 : (motion.target - motion.current) * 0.001;
    motion.speed = lerp(motion.speed, speedTarget, 0.1);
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
    place = Object.assign({ x: 0, y: 0, scale: 1, glyph: 0.008, compact: false }, layout({ width, height, sizes }));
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

    const { MSDFTextGeometry, uniforms } = window.bundle;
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
        vertexShader: assets.vertexShader,
        fragmentShader: assets.fragmentShader
      });
      material.uniforms.uMap.value = atlas;
      const mesh = new THREE.Mesh(new MSDFTextGeometry({ text: word, font: assets.font }), material);
      group.add(mesh);
      return mesh;
    });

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
