import { chromium } from '@playwright/test';

// Black & white verification, measured on rendered pixels rather than CSS:
//  - light is the default theme; dark is opt-in
//  - every full page (both themes) and the intro splash contain no coloured pixels
//  - the page background (ambient field, grid, particle network) is unchanged
//  - surfaces are flat (hairlines, no glows) and the public header is full width
//  - pointer and score animations still run, and primary buttons keep AA contrast
const baseURL = process.env.THEME_TEST_URL || 'http://127.0.0.1:3000';
const reportOnly = process.env.MONO_REPORT === '1';
const CHROMA = 18;        // max-min channel spread treated as colour
const ALLOWED_PIXELS = 30; // tolerance for isolated anti-aliasing noise

const PAGES = ['/', '/login.html', '/register.html', '/about.html', '/motion-lab.html', '/404.html',
  '/dashboard.html', '/projects.html', '/matches.html', '/applications.html', '/workspace.html',
  '/notifications.html', '/profile.html', '/faculty.html', '/admin.html', '/create-project.html',
  '/project-details.html?id=p1'];

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const login = async page => {
  await page.goto(`${baseURL}/login.html`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore demo workspace' }).click();
  await page.waitForURL('**/dashboard.html', { waitUntil: 'domcontentloaded' });
};

// Counts coloured pixels in a PNG, decoded in a blank analysis page.
const chromaCount = (analyzer, png) => analyzer.evaluate(async ([src, limit]) => {
  const img = new Image(); img.src = src; await img.decode();
  const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let count = 0; const samples = [];
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > limit) {
      count += 1;
      if (samples.length < 6 && count % 97 === 1) samples.push([p % canvas.width, Math.floor(p / canvas.width), r, g, b]);
    }
  }
  return { count, samples, width: canvas.width, height: canvas.height };
}, [`data:image/png;base64,${png.toString('base64')}`, CHROMA]);

// Names the element under a coloured sample so a failure says what to fix.
const describeAt = (page, x, y) => page.evaluate(([px, py]) => {
  window.scrollTo(0, Math.max(0, py - innerHeight / 2));
  const el = document.elementFromPoint(px, py - window.scrollY);
  if (!el) return 'nothing';
  const name = node => node.tagName.toLowerCase() + (typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  return [el, el.parentElement].filter(Boolean).map(name).join(' < ') + ` "${(el.textContent || '').trim().slice(0, 24)}"`;
}, [x, y]);

try {
  // 1. Light is the default on a fresh visit (no stored preference).
  const fresh = await browser.newContext({ baseURL });
  const first = await fresh.newPage();
  for (const path of ['/', '/login.html', '/motion-lab.html']) {
    await first.goto(`${baseURL}${path}`, { waitUntil: 'domcontentloaded' });
    check(await first.evaluate(() => document.documentElement.dataset.theme) === 'light', `${path}: default theme is not light`);
  }
  await fresh.close();

  // 2. Every full page renders without coloured pixels, in both themes.
  let audited = 0;
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
    await context.addInitScript(value => { try { localStorage.setItem('linkora_theme', value); } catch (_) {} }, theme);
    const page = await context.newPage();
    const analyzer = await context.newPage();
    await analyzer.setContent('<!doctype html><title>analyzer</title>');
    await login(page);
    for (const path of PAGES) {
      await page.goto(`${baseURL}${path}`, { waitUntil: 'domcontentloaded' });
      if (path === '/') await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(700);
      const result = await chromaCount(analyzer, await page.screenshot({ fullPage: true }));
      audited += 1;
      if (result.count > ALLOWED_PIXELS) {
        const where = [];
        for (const [x, y, r, g, b] of result.samples) where.push(`(${x},${y}) rgb(${r},${g},${b}) ${await describeAt(page, x, y)}`);
        check(false, `${theme}${path}: ${result.count} coloured pixels\n    ${where.join('\n    ')}`);
      }
      console.log(`${theme.padEnd(5)} ${path.padEnd(28)} ${String(result.count).padStart(6)} coloured px of ${(result.width * result.height / 1e6).toFixed(1)}M`);
    }
    await context.close();
  }

  // 3. The intro splash (first visit, full motion) is black and white too.
  const splashContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const splashPage = await splashContext.newPage();
  const splashAnalyzer = await splashContext.newPage();
  await splashAnalyzer.setContent('<!doctype html><title>analyzer</title>');
  await splashPage.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
  await splashPage.waitForTimeout(1100);
  const splashVisible = await splashPage.locator('#splash').count();
  const splash = await chromaCount(splashAnalyzer, await splashPage.screenshot());
  check(splashVisible === 1, 'intro splash was not on screen for its audit');
  check(splash.count <= ALLOWED_PIXELS, `intro splash: ${splash.count} coloured pixels`);
  console.log(`splash ${String(splash.count).padStart(6)} coloured px`);
  await splashContext.close();

  // 4. Background unchanged, surfaces flat, header full width, motion intact.
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  for (const theme of ['light', 'dark']) {
    await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(value => { localStorage.setItem('linkora_theme', value); document.documentElement.setAttribute('data-theme', value); }, theme);
    await page.waitForTimeout(400);
    const bg = await page.evaluate(() => {
      const after = getComputedStyle(document.body, '::after');
      const stars = document.querySelector('#stars');
      return { grid: after.backgroundImage, size: after.backgroundSize, opacity: after.opacity, stars: !!stars && getComputedStyle(stars).display !== 'none' };
    });
    const line = theme === 'light' ? /rgba\(0, 0, 0, 0\.14\)/ : /rgba\(255, 255, 255, 0\.15\)/;
    check(line.test(bg.grid) && bg.size === '36px 36px' && bg.opacity === '0.42', `${theme}: background grid changed (${bg.grid.slice(0, 60)} ${bg.size} ${bg.opacity})`);
    check(bg.stars, `${theme}: particle network background missing`);
  }
  await page.evaluate(() => { localStorage.setItem('linkora_theme', 'light'); document.documentElement.setAttribute('data-theme', 'light'); });
  const chrome = await page.evaluate(() => {
    const nav = document.querySelector('header.nav').getBoundingClientRect();
    const blur = value => Math.max(0, ...[...value.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map(m => Number(m[1])).filter((_, i) => i % 4 === 2));
    return {
      navWidth: Math.round(nav.width), viewport: document.documentElement.clientWidth, navTop: Math.round(nav.top),
      cardShadow: blur(getComputedStyle(document.querySelector('.stat')).boxShadow),
      primaryShadow: getComputedStyle(document.querySelector('.btn-primary')).boxShadow
    };
  });
  check(chrome.navWidth === chrome.viewport && chrome.navTop === 0, `public header is not a full-width bar: ${JSON.stringify(chrome)}`);
  check(chrome.cardShadow <= 2, `cards still cast soft glows (blur ${chrome.cardShadow}px)`);
  check(chrome.primaryShadow === 'none', `primary button still glows: ${chrome.primaryShadow}`);

  await login(page);
  await page.goto(`${baseURL}/dashboard.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  const card = page.locator('.card').first();
  const cardBox = await card.boundingBox();
  await page.mouse.move(cardBox.x + cardBox.width * 0.8, cardBox.y + cardBox.height * 0.2);
  await page.waitForTimeout(120);
  const tilt = await card.evaluate(el => ({ rx: el.style.getPropertyValue('--rx'), entered: el.dataset.uiEntered }));
  check(!!tilt.rx && tilt.rx !== '0deg', `card tilt not active: ${JSON.stringify(tilt)}`);
  check(tilt.entered === '1', 'card entrance choreography did not run');
  const btn = page.locator('.btn-primary').first();
  const btnBox = await btn.boundingBox();
  await page.mouse.move(btnBox.x + btnBox.width * 0.75, btnBox.y + btnBox.height * 0.3);
  await page.waitForTimeout(80);
  const pull = await btn.evaluate(el => ({ mag: el.style.getPropertyValue('--mag-x'), transform: getComputedStyle(el).transform }));
  check(!!pull.mag && pull.mag !== '0px' && pull.transform !== 'none', `magnetic pull not visible: ${JSON.stringify(pull)}`);
  const scoreP = await page.locator('.score').first().evaluate(el => parseFloat(el.style.getPropertyValue('--p') || '0'));
  check(scoreP > 0, `score ring did not sweep: --p=${scoreP}`);
  const contrast = await page.evaluate(() => {
    const styles = getComputedStyle(document.querySelector('.btn-primary'));
    const rgb = value => /rgba?\(([^)]+)\)/.exec(value)[1].split(',').map(Number);
    const lum = c => 0.2126 * (c[0] / 255) ** 2.2 + 0.7152 * (c[1] / 255) ** 2.2 + 0.0722 * (c[2] / 255) ** 2.2;
    const [a, b] = [lum(rgb(styles.color)), lum(rgb(styles.backgroundColor))].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  check(contrast >= 4.5, `primary button contrast ${contrast.toFixed(2)}:1`);
  // 5. Phone layout: one-line phrases, no clipped labels, a full-height menu,
  //    hidden system scrollbar, and the header tucking away on scrolledown.
  for (const width of [360, 390]) {
    const phone = await browser.newContext({ baseURL, viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    const screen = await phone.newPage();
    await screen.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
    await screen.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
    await screen.waitForTimeout(900);
    const phoneLayout = await screen.evaluate(() => {
      const lines = [...document.querySelectorAll('.motion-headline__line')].map(el => Math.round(el.getBoundingClientRect().height));
      const lineHeight = parseFloat(getComputedStyle(document.querySelector('.motion-headline__line')).lineHeight);
      const stats = [...document.querySelectorAll('.motion-hero__stats .stat')].map(el => {
        const n = el.querySelector('.n').getBoundingClientRect(), k = el.querySelector('.k').getBoundingClientRect(), ic = el.querySelector('.stat-ic').getBoundingClientRect();
        const overlaps = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
        return { label: el.querySelector('.k').textContent, stacked: k.top >= n.bottom - 1, iconClear: !overlaps(ic, n) && !overlaps(ic, k) };
      });
      return {
        lines, lineHeight,
        typewriter: document.querySelector('[data-typewriter]').clientWidth,
        proofColumns: getComputedStyle(document.querySelector('.motion-hero__proof')).justifyContent,
        stats,
        scrollbar: getComputedStyle(document.documentElement).scrollbarWidth,
        overflow: document.documentElement.scrollWidth - innerWidth
      };
    });
    check(phoneLayout.lines.every(h => h < phoneLayout.lineHeight * 1.6), `${width}px: headline wraps mid-phrase (${phoneLayout.lines.join('/')})`);
    check(phoneLayout.stats.every(stat => stat.stacked && stat.iconClear), `${width}px: stat labels or icons collide with numbers (${JSON.stringify(phoneLayout.stats)})`);
    check(phoneLayout.scrollbar === 'none' && phoneLayout.overflow <= 1, `${width}px: scrollbar/overflow (${phoneLayout.scrollbar}, ${phoneLayout.overflow})`);

    await screen.locator('.nav-toggle').click();
    await screen.waitForTimeout(500);
    const menu = await screen.evaluate(() => {
      const panel = document.querySelector('header.nav .nav-links');
      const rect = panel.getBoundingClientRect();
      return { height: Math.round(rect.height), solid: getComputedStyle(panel).backgroundColor, lock: getComputedStyle(document.body).overflow, expanded: document.querySelector('.nav-toggle').getAttribute('aria-expanded'), focus: document.activeElement.textContent.trim() };
    });
    check(menu.height > 844 * 0.8, `${width}px: menu sheet is only ${menu.height}px tall`);
    check(menu.solid === 'rgb(255, 255, 255)', `${width}px: menu sheet is not solid (${menu.solid})`);
    check(menu.lock === 'hidden' && menu.expanded === 'true', `${width}px: menu does not lock the page or expose aria-expanded`);
    await screen.keyboard.press('Escape');
    await screen.waitForTimeout(400);
    check(await screen.evaluate(() => !document.body.classList.contains('nav-open')), `${width}px: Escape does not close the menu`);
    await phone.close();
  }

  const scrolled = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const reader = await scrolled.newPage();
  await reader.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
  await reader.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await reader.evaluate(() => window.scrollTo(0, 400));
  await reader.waitForTimeout(600);
  check(await reader.evaluate(() => document.querySelector('header.nav').classList.contains('nav-hidden')), 'header does not tuck away on scrolledown');
  await reader.evaluate(() => window.scrollTo(0, 120));
  await reader.waitForTimeout(600);
  check(await reader.evaluate(() => !document.querySelector('header.nav').classList.contains('nav-hidden')), 'header does not return on scrollup');
  await scrolled.close();
  console.log('PASS phone layout (360/390): phrases on one line, labels clear of numbers, full-screen menu, hidden scrollbar, header tuck');

  console.log(`primary button contrast ${contrast.toFixed(2)}:1, card glow blur ${chrome.cardShadow}px, header ${chrome.navWidth}px wide`);
  await context.close();

  if (failures.length && !reportOnly) {
    console.error('\nFAILURES:\n- ' + failures.join('\n- '));
    process.exitCode = 1;
  } else if (failures.length) {
    console.log('\nREPORT (not enforced):\n- ' + failures.join('\n- '));
  } else {
    console.log(`\nPASS black & white: ${audited} full-page renders + splash with no coloured pixels, light default, background unchanged, flat surfaces, motion intact`);
  }
} finally {
  await browser.close();
}
