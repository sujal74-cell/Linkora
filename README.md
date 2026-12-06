# Linkora

Linkora is the original static, multi-page class project team formation and collaboration application. Its interface, data model, localStorage workflows, self-hosted assets, and `vercel.json` deployment configuration are preserved.

## Run the static application

No install, build, framework, or package-manager step is required:

```sh
python3 -m http.server 3000
```

Open `http://localhost:3000`. Every page is root-level HTML and references `assets/` directly. The included `vercel.json` still deploys the repository as static files with no build command.

Demo access: **Log in → Explore demo workspace**, or PRN `220701` with any password of at least six characters. Registration uses the sample invitation code `LINKORA-2026`. These are demonstration accounts, not production college authentication or email verification.

The sandbox also retains its Next.js/PostgreSQL preview adapter. It reads the same root HTML and assets; it is not required by the static application or Vercel deployment.

## Premium motion layer

- `index.html`: canonical GSAP Vault pinned Parallax Hero, WebGL Spotlight Background layered over the existing `#stars` canvas, accessible Typewriter Text, directional Image Clip Reveal, and native CSS scroll reveals.
- Every page: the existing `#scroll-progress` bar is upgraded with native CSS scroll timelines and an rAF-throttled JavaScript fallback.
- `workspace.html`: the original five functional panels use GSAP Vault Sliding Indicator Tabs with ARIA, arrow/Home/End keyboard navigation, directional transitions, and measured container heights.
- `motion-lab.html`: isolated Codrops Three.js/MSDF circular text experiment with original shaders, native scrolling, on-demand rendering, real controls, and static fallback.

The motion code is modular in `assets/js/motion-effects.js`, `assets/js/motion-lab.js`, `assets/css/motion-effects.css`, and `assets/css/motion-lab.css`. Canonical upstream effect controllers remain separate under `assets/js/vendor/`. Native scrolling is preserved and Lenis is not loaded.

### Vendored browser dependencies

- GSAP and ScrollTrigger 3.15.0 — only the pages that need them.
- Three.js 0.180.0 (`three.module.min.js` + required `three.core.min.js`) — dynamically loaded for the landing spotlight and motion lab.
- `three-msdf-text-utils` 1.1.7 UMD distribution — motion lab only.
- Original Codrops Neuton MSDF atlas/metadata and GLSL shaders — motion lab only.

No runtime CDN request, Vite plugin, framework, GUI package, or npm production dependency was added for these effects. Source notices and licenses are under `licenses/` and in the vendored files.

### Source-faithfulness decisions

- **CSS Scroll Reveal** uses the package’s canonical API: `.reveal-fade`, `.reveal-slide-up`, `.reveal-scale`, `.reveal-slide-left`, `.reveal-slide-right`, per-element `--reveal-range`, the gentler `--ease-reveal` curve, `overflow-x: clip`, the end-of-page shorter range, `nth-child` row staggering, and the `.no-scroll-timeline` hook. Where native `view()` timelines are unsupported, `revealOnScroll()` hands those elements to Linkora’s existing IntersectionObserver reveal, so one system owns each element.
- **Scroll Progress Indicator**: the existing `#scroll-progress` top bar was upgraded rather than replaced. It now uses a native `scroll(root)` timeline with an rAF-throttled JavaScript fallback, and keeps `role="progressbar"` plus `aria-valuenow`. The package’s ScrollTrigger-driven bar/ring/rail/percentage variants were deliberately not vendored: the existing bar already computes an exact, reversible percentage, so adding ScrollTrigger for it would be a redundant indicator and a needless dependency.
- **Lenis** ships inside the Parallax Hero and Image Clip Reveal packages but is never loaded. Both controllers gate on `typeof Lenis !== 'undefined'`, and `document.documentElement.dataset.smooth = 'off'` keeps them off. Native scrolling is preserved everywhere.
- **Spotlight Background** is layered over, not substituted for, Linkora’s `#stars` neural-network canvas: the WebGL canvas is `mix-blend-mode: screen` at partial opacity, so the starfield stays visible. Its canonical CSS-colour probe performs four one-time 1×1 readbacks at init (zero per frame); software-GL/headless environments log these as benign `GPU stall due to ReadPixels` driver notes.
- **Motion lab** keeps the tutorial’s MSDF geometry, `angleCalc` trigonometry, `updateX/Y/Z`, scroll-speed `uSpeed`/`uAmplitude` distortion, `0.008` scale with inverted Y, and off-centre group composition with the sweep-in entrance. Adaptations: native page scrolling replaces the `normalize-wheel` custom-scroll hijack, accessible range controls replace the `lil-gui` debug panel, the source’s `cubic-bezier(0.6, 0.01, -0.05, 0.9)` string is expressed as the valid GSAP `power4.inOut`, pixel ratio is capped for mobile, and rendering pauses when settled, hidden, or paused.
- Removed an unused `hero-dashboard.png` preload (896 KB) from the 14 pages that never display it. `index.html` keeps it.

## Design system — simple monochrome

Black and white only, modelled on the motion lab: flat white (or obsidian) panels, 1px hairlines, black (or white) type, pill controls, no glows. **Light is the default theme**; dark is opt-in via the toggle and remembered as `linkora_theme`. The page background — ambient field, 36px grid and particle-network canvas — is unchanged by the redesign.

- **Tokens:** `--ui-*` custom properties in `assets/css/ui-system.css`, loaded last on every page. `:root` holds the light palette (also the no-JavaScript fallback); `html[data-theme="dark"]` holds the dark one. `--ui-grid` is separate from `--ui-stroke`, so component borders can change without touching the background grid.
- **Legacy colour neutralised at the source:** `node scripts/greyscale-css.mjs assets/css/styles.css` converts every colour literal in the legacy stylesheet to its luminance-equivalent grey (Rec. 709 weights, alpha preserved). It only edits declaration blocks — selectors and at-rules stay byte-identical — and is idempotent. Raster art, the logo and the intro splash render through `grayscale(1)`, and coloured emoji in the interface were replaced with SVG icons.
- **Verified on pixels, not CSS:** `scripts/verify-theme.mjs` screenshots all 17 pages in both themes, plus the intro splash, and fails if any pixel carries colour. An earlier CSS-literal check missed legacy colour (dark-mode labels, input icons, splash bar, emoji); the pixel audit is what caught it.
- **Motion kept, ornament removed:** entrances, scroll reveals, word reveals, parallax, the scroll ring, card tilt, magnetic controls, score-ring sweeps and SVG stroke-draws remain. Looping decoration (border beam, card glare, button sweep, progress shimmer, floating icons, pulsing dots, orbiting score rings) was removed.
- **Reduced motion:** decorative hero layers keep their own opacity and greyscale instead of being forced to full strength.

## Home scroll ring

The motion-lab scroll effect also lives on the landing page (`#orbit`, directly after the hero). Both pages share one implementation, `assets/js/text-ring.js` (adapted from the Codrops 3D Text Circle, MIT):

- Rotation is driven by native scroll, measured from the section's own top. The stage is sticky, so the ring turns while the section passes.
- three.js, the MSDF utility and the font atlas load only when the section is within about one screen. Rendering runs only while the ring is visible and moving, and stops when settled, off-screen or the tab is hidden.
- The ring follows the theme automatically (black on light, white on dark) and stays static under reduced motion. Without WebGL or JavaScript, a static SVG text circle is shown instead.
- The type is sized to the stage instead of using a fixed scale. `glyphScaleFor()` solves for the largest glyph scale whose ring still fits the room left around the centre, so no word is clipped by the nav or the screen edge at any width. Narrow stages also swap to `RING_WORDS_COMPACT`: the full phrases there would force the type down until it was unreadable.
- The MSDF atlas is `assets/fonts/msdf/Neuton-Regular.png`, read from the `.json` metrics next to it — both files must ship together, or the ring silently falls back to the static SVG.
- The WebGL hero spotlight is a dark-theme effect: on the light default it is not started at all.

## Interface polish

- **Scroll-timed copy:** landing section headings and body paragraphs are split into words only when native `view()` timelines are supported and reduced motion is off. Each word has a slightly later `animation-range`, so copy arrives progressively as it enters. The original text is untouched without JavaScript; reduced motion skips splitting entirely.
- **Deeper parallax:** the hero now moves three independent planes — foreground copy, far backdrop, and near ridge — over a longer pinned runway, with pointer depth on fine pointers. The scroll-linked fill stays on the single top progress bar.
- **Restrained palette:** navy/slate surfaces with one indigo-blue accent. Violet/cyan neon fields were replaced by very low-opacity blue light, and status colours remain distinct but muted.
- **SVG icons:** one shared icon registry in `assets/js/app.js` supplies avatars, empty states, notifications, sidebar actions, toasts, project metadata, hero proof points and statistics. Initials and platform emoji are gone from those surfaces; avatars keep their photo when available and fall back to a user icon.

## Verification

With the app running locally:

```sh
node scripts/verify-motion.mjs
node scripts/verify-preview.mjs
```

`verify-motion.mjs` also accepts `MOTION_TEST_URL`; it has been run against `python3 -m http.server` to verify the static deployment path. Tests cover desktop, tablet, mobile, keyboard tabs, reduced motion, light/dark lab themes, WebGL/MSDF, ScrollTrigger lifecycle, no JavaScript, failed GSAP, failed WebGL, missing assets, and horizontal overflow.

Upstream project documentation is preserved in `src/linkora/UPSTREAM-README.md`.
