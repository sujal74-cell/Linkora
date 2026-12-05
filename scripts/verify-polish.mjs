import { chromium } from '@playwright/test';

const baseURL = process.env.POLISH_TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const issues = [];
const watch = page => {
  page.on('pageerror', error => issues.push(`JS: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error' && !/GL Driver|ReadPixels|Failed to load resource/.test(message.text())) issues.push(`console: ${message.text()}`);
  });
  page.on('response', response => {
    if (response.status() >= 400 && response.url().includes('/assets/')) issues.push(`missing: ${response.url()}`);
  });
};
const goto = (page, path) => page.goto(`${baseURL}${path}`, { waitUntil: 'domcontentloaded' });
const scrollTo = async (page, y) => {
  await page.evaluate(value => window.scrollTo(0, value), y);
  await page.waitForTimeout(320);
};
const offsets = page => page.evaluate(() => {
  const y = selector => {
    const transform = getComputedStyle(document.querySelector(selector)).transform;
    if (!transform || transform === 'none') return 0;
    return Number(transform.split(',')[5].replace(')', ''));
  };
  return {
    content: y('.motion-hero__content'),
    backdrop: y('.motion-hero__backdrop'),
    horizon: y('.motion-hero__horizon'),
    progress: Number(document.querySelector('#scroll-progress').getAttribute('aria-valuenow'))
  };
});

try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await goto(page, '/');
  await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await page.waitForTimeout(500);

  // Strong, independent layer movement with a readable foreground.
  await scrollTo(page, 400);
  const mid = await offsets(page);
  if (!(mid.content < -20 && mid.backdrop > 90 && mid.horizon < -90)) throw new Error(`parallax layers too subtle at 400px: ${JSON.stringify(mid)}`);
  await scrollTo(page, 780);
  const end = await offsets(page);
  if (!(end.content < -45 && end.backdrop > 200 && end.horizon < -200)) throw new Error(`parallax layers did not reach depth at 780px: ${JSON.stringify(end)}`);
  if (!(end.progress > 0 && end.progress < 100)) throw new Error(`scroll progress out of range: ${end.progress}`);
  console.log(`PASS parallax depth: foreground ${end.content.toFixed(0)}px, backdrop +${end.backdrop.toFixed(0)}px, horizon ${end.horizon.toFixed(0)}px`);

  // Word-level reveal: hidden before entry, staged during entry, complete after.
  const firstWords = () => page.evaluate(() => [...document.querySelectorAll('.sec-head h2 .tr-word')]
    .slice(0, 8).map(el => Number(getComputedStyle(el).opacity)));
  const before = await firstWords();
  if (before.some(value => value > 0.1)) throw new Error(`words visible before scroll: ${before}`);
  const headingY = await page.locator('.sec-head').first().evaluate(el => el.getBoundingClientRect().top + window.scrollY);
  await scrollTo(page, Math.round(headingY - 720));
  const during = await firstWords();
  const staged = during.some(value => value > 0.2 && value < 0.95);
  if (!staged) throw new Error(`word reveal is not staged while entering: ${during}`);
  await scrollTo(page, Math.round(headingY - 150));
  const after = await firstWords();
  if (after.some(value => value < 0.95)) throw new Error(`words did not settle after entry: ${after}`);
  const breaks = await page.locator('.sec-head h2 br').count();
  if (!breaks) throw new Error('word splitting removed the original line break');
  console.log(`PASS word reveal: ${await page.locator('.tr-word').count()} words, staged entrance, settled copy and preserved line breaks`);

  // Scroll ring on the home page: renders, turns with native scroll, stops off-screen.
  const imageStats = (a, b) => page.evaluate(async ([first, second]) => {
    const load = async src => { const img = new Image(); img.src = src; await img.decode(); return img; };
    const read = img => {
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [ia, ib] = await Promise.all([load(first), load(second)]);
    const da = read(ia), db = read(ib);
    const width = ia.width, height = ia.height, x0 = Math.floor(width * 0.55);
    // inkChange: pixels that are dark ring text in one frame but not the other.
    // Rotation moves many glyph pixels; drifting background particles barely do.
    let diff = 0, ink = 0, inkChange = 0, n = 0;
    const dark = (d, i) => (d[i] + d[i + 1] + d[i + 2]) / 3 < 110;
    for (let y = 0; y < height; y += 2) for (let x = x0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      diff += Math.abs(da[i] - db[i]);
      if (dark(db, i)) ink += 1;
      if (dark(da, i) !== dark(db, i)) inkChange += 1;
      n += 1;
    }
    return { diff: diff / n, ink: ink / n, inkChange: inkChange / n };
  }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]);
  const orbit = await page.locator('.orbit').evaluate(el => ({ top: el.getBoundingClientRect().top + window.scrollY, height: el.offsetHeight }));
  await scrollTo(page, Math.round(orbit.top - 200));
  await page.locator('.orbit.is-ring-ready').waitFor({ state: 'attached', timeout: 20000 });
  await scrollTo(page, Math.round(orbit.top + 80));
  // Measure glyph motion only: hide the drifting particle network behind the ring.
  await page.evaluate(() => { const stars = document.getElementById('stars'); if (stars) stars.style.visibility = 'hidden'; });
  await page.waitForTimeout(1500);
  const frameA = await page.screenshot();
  await page.waitForTimeout(1500);
  const frameRest = await page.screenshot();
  await scrollTo(page, Math.round(orbit.top + 620));
  await page.waitForTimeout(1500);
  const frameB = await page.screenshot();
  const rest = await imageStats(frameA, frameRest);
  const turned = await imageStats(frameA, frameB);
  if (turned.ink < 0.012) throw new Error(`ring text is not visible beside the copy (ink ${(turned.ink * 100).toFixed(2)}%)`);
  if (!(turned.inkChange > 0.02 && turned.inkChange > rest.inkChange * 5)) throw new Error(`ring did not turn with scroll (glyph change ${(turned.inkChange * 100).toFixed(2)}% vs resting ${(rest.inkChange * 100).toFixed(2)}%)`);
  await page.evaluate(() => { const stars = document.getElementById('stars'); if (stars) stars.style.visibility = ''; });
  const live = await page.evaluate(() => window.LinkoraOrbit.state());
  if (!live.entered || live.frames < 10) throw new Error(`ring entrance/rendering incomplete: ${JSON.stringify(live)}`);
  await scrollTo(page, Math.round(orbit.top + orbit.height + 700));
  await page.waitForTimeout(900);
  const parked = await page.evaluate(() => window.LinkoraOrbit.state());
  await page.waitForTimeout(1000);
  const parkedLater = await page.evaluate(() => window.LinkoraOrbit.state());
  if (parked.visible || parked.running || parkedLater.frames !== parked.frames) throw new Error(`ring keeps rendering off-screen: ${JSON.stringify(parkedLater)}`);
  console.log(`PASS home scroll ring: ink ${(turned.ink * 100).toFixed(1)}%, glyph change ${(turned.inkChange * 100).toFixed(1)}% scrolled vs ${(rest.inkChange * 100).toFixed(2)}% resting, ${live.frames} frames, idle off-screen`);

  // Icons replace initials and emoji across surfaces.
  const iconState = await page.evaluate(() => ({
    nav: document.querySelector('[data-user-initials] svg.icon') !== null,
    proof: document.querySelectorAll('.motion-hero__proof svg.icon').length,
    stats: document.querySelectorAll('.motion-hero__stats .stat-ic svg.icon').length,
    empty: 0
  }));
  if (!iconState.nav || iconState.proof !== 3 || iconState.stats !== 4) throw new Error(`missing icons: ${JSON.stringify(iconState)}`);
  await goto(page, '/login.html');
  await page.getByRole('button', { name: 'Explore demo workspace' }).click();
  await page.waitForURL('**/dashboard.html', { waitUntil: 'domcontentloaded' });
  await goto(page, '/projects.html');
  await page.getByPlaceholder('Search projects, problems, domains…').fill('nothing-matches-this-query');
  await page.waitForTimeout(300);
  iconState.empty = await page.locator('.empty .e svg.icon').count();
  if (!iconState.empty) throw new Error('empty state does not use an SVG icon');
  await goto(page, '/notifications.html');
  const notificationIcons = await page.locator('.notif-icon svg.icon').count();
  if (!notificationIcons) throw new Error('notifications do not use SVG icons');
  await goto(page, '/admin.html');
  const tableIcons = await page.locator('.table .avatar svg.icon').count();
  if (tableIcons < 10) throw new Error(`admin avatars did not become icons: ${tableIcons}`);
  const literalInitials = await page.evaluate(() => [...document.querySelectorAll('.avatar')].some(el => /^[A-Z]{2}$/.test(el.textContent.trim())));
  if (literalInitials) throw new Error('initials are still displayed inside avatars');
  const initialImages = await page.evaluate(() => [...document.querySelectorAll('.avatar img[src*="avatars/"]')].length);
  if (initialImages) throw new Error(`initial-letter avatar images still in use: ${initialImages}`);
  console.log(`PASS SVG icons: nav, proof, stats, empty states (${iconState.empty}), notifications (${notificationIcons}), admin avatars (${tableIcons})`);

  // Palette: light by default with a pure-black accent; dark is opt-in and pure white.
  const palette = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return {
      theme: document.documentElement.dataset.theme,
      accent: style.getPropertyValue('--ui-accent').trim(),
      ambient: style.getPropertyValue('--ui-ambient')
    };
  });
  if (palette.theme !== 'light') throw new Error(`default theme must be light, found ${palette.theme}`);
  if (palette.accent.toUpperCase() !== '#0F0F0F') throw new Error(`unexpected light accent: ${palette.accent}`);
  if (!/rgba\(0,\s*0,\s*0/.test(palette.ambient)) throw new Error('monochrome light ambient field is missing');
  await page.locator('#sb-theme-btn').click();
  const dark = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--ui-accent').trim()
  }));
  if (dark.theme !== 'dark' || dark.accent.toUpperCase() !== '#FFFFFF') throw new Error(`dark palette failed: ${JSON.stringify(dark)}`);
  await page.locator('#sb-theme-btn').click();
  await goto(page, '/');
  await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await page.waitForTimeout(600);
  // Light theme: the WebGL spotlight is never started, so it cannot paint a dark rectangle.
  await page.locator('.spotlight__canvas').waitFor({ state: 'attached', timeout: 2500 }).catch(() => {});
  const lightCanvas = await page.evaluate(() => {
    const el = document.querySelector('.spotlight__canvas');
    return el ? getComputedStyle(el).display : 'absent';
  });
  if (lightCanvas !== 'none' && lightCanvas !== 'absent') throw new Error(`dark WebGL spotlight still covers light theme (display: ${lightCanvas})`);
  const shot = await page.screenshot();
  const pixel = await page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(20, 200, 1, 1).data;
    return (data[0] + data[1] + data[2]) / 3;
  }, `data:image/png;base64,${shot.toString('base64')}`);
  if (pixel < 170) throw new Error(`light hero background is too dark: ${pixel.toFixed(0)}`);
  const ground = await page.evaluate(() => {
    const rgb = getComputedStyle(document.body, '::before').backgroundColor;
    const m = /rgba?\(([^)]+)\)/.exec(rgb);
    return m ? m[1].split(',').map(Number).slice(0, 3) : [0, 0, 0];
  });
  if (Math.abs(ground[0] - ground[1]) > 2 || Math.abs(ground[1] - ground[2]) > 2) throw new Error(`ground is not monochrome: ${ground.join(',')}`);
  console.log(`PASS monochrome palette: light by default, dark opt-in, light hero field (${pixel.toFixed(0)}/255)`);

  // Reduced motion must keep all copy visible, even split words.
  const calmContext = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  const calm = await calmContext.newPage();
  watch(calm);
  await goto(calm, '/');
  await calm.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  const calmState = await calm.evaluate(() => ({
    split: document.querySelectorAll('.tr-word').length,
    opacities: [...document.querySelectorAll('.tr-word')].map(el => Number(getComputedStyle(el).opacity))
  }));
  if (calmState.split !== 0 || calmState.opacities.some(value => value < 1)) throw new Error('reduced motion split or hid copy');
  console.log('PASS reduced motion: no text splitting, all copy visible');
  await calmContext.close();

  if (issues.length) throw new Error(`console/network issues: ${issues.slice(0, 5).join(' | ')}`);
  console.log('PASS no console errors or missing assets');
  console.log('All polish checks passed.');
} finally {
  await browser.close();
}
