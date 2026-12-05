import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const baseURL = process.env.MOTION_TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [];
const failedAssets = [];
const watch = page => {
  page.on('pageerror', error => errors.push(`${page.url()}: ${error.message}`));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().includes('/assets/')) failedAssets.push(`${response.status()} ${response.url()}`);
  });
};
const goto = (page, path) => page.goto(path, { waitUntil: 'domcontentloaded' });
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
const demoLogin = async page => {
  await goto(page, '/login.html');
  await page.getByRole('button', { name: 'Explore demo workspace' }).click();
  await page.waitForURL('**/dashboard.html', { waitUntil: 'domcontentloaded' });
};

try {
  await mkdir('artifacts/motion', { recursive: true });
  const darkTheme = () => { try { localStorage.setItem('linkora_theme', 'dark'); } catch (_) {} };
  const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  await desktop.addInitScript(darkTheme);
  const page = await desktop.newPage(); watch(page);
  await goto(page, '/');
  await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await page.locator('.spotlight__canvas').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1800);
  expect(await page.locator('#stars').count()).toBe(1);
  // The starfield must stay visible: real drawn particles under a translucent,
  // screen-blended spotlight canvas, never an opaque replacement layer.
  const stars = await page.evaluate(() => {
    const canvas = document.querySelector('#stars');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let drawn = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) drawn += 1;
    const spot = document.querySelector('.spotlight__canvas');
    const cs = getComputedStyle(spot);
    return {
      drawn,
      starOpacity: getComputedStyle(canvas).opacity,
      starDisplay: getComputedStyle(canvas).display,
      spotOpacity: Number(cs.opacity),
      spotBlend: cs.mixBlendMode,
      contentAbove: Number(getComputedStyle(document.querySelector('.motion-hero__content')).zIndex)
        > Number(getComputedStyle(document.querySelector('.spotlight')).zIndex)
    };
  });
  expect(stars.drawn).toBeGreaterThan(500);
  expect(stars.starOpacity).toBe('1');
  expect(stars.starDisplay).not.toBe('none');
  expect(stars.spotOpacity).toBeLessThanOrEqual(0.55);
  expect(stars.spotBlend).toBe('screen');
  expect(stars.contentAbove).toBe(true);
  expect(await page.evaluate(() => ScrollTrigger.getAll().length)).toBe(3);
  // Canonical CSS Scroll Reveal API, with exactly one owner per element.
  expect(await page.locator('.reveal-slide-up').count()).toBe(12);
  expect(await page.locator('.reveal-scale').count()).toBe(4);
  expect(await page.locator('.reveal-fade').count()).toBe(1);
  expect(await page.locator('.reveal-slide-left').count()).toBe(1);
  expect(await page.locator('.reveal-slide-right').count()).toBe(1);
  expect(await page.locator('.reveal-slide-up.reveal, .reveal-scale.reveal, .reveal-fade.reveal, .reveal-slide-left.reveal, .reveal-slide-right.reveal').count()).toBe(0);
  expect(await page.locator('.fcard.reveal').count()).toBe(0);
  expect(await page.locator('html.no-scroll-timeline').count()).toBe(0);
  expect(await page.locator('.fcard').first().evaluate(el => getComputedStyle(el).animationTimeline)).toBe('view()');
  expect(await page.locator('#scroll-progress').getAttribute('data-driver')).toBe('css');
  await noOverflow(page);
  await page.screenshot({ path: 'artifacts/motion/final-landing-desktop.png' });
  const typedBefore = await page.locator('[data-typewriter]').textContent();
  await page.mouse.move(1040, 320); await page.waitForTimeout(2300);
  const typedAfter = await page.locator('[data-typewriter]').textContent();
  expect(typedAfter).not.toBe(typedBefore);
  await page.evaluate(() => scrollTo(0, 320)); await page.waitForTimeout(700);
  expect(Math.abs((await page.locator('.motion-hero').boundingBox()).y)).toBeLessThan(2);
  expect(await page.locator('.motion-hero__content').evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
  expect(Number(await page.locator('#scroll-progress').getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  await page.screenshot({ path: 'artifacts/motion/final-landing-pinned.png' });
  await page.locator('.motion-showcase').scrollIntoViewIfNeeded(); await page.waitForTimeout(1600);
  expect(await page.locator('.motion-showcase__clip').evaluate(el => getComputedStyle(el).clipPath)).toContain('100%');
  await expect(page.locator('[data-reveal-copy]').first()).toHaveCSS('opacity', '1');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(500);
  expect(await page.evaluate(() => ScrollTrigger.getAll().filter(trigger => trigger.trigger === document.querySelector('.motion-hero')).length)).toBe(1);
  expect(await page.evaluate(() => ScrollTrigger.getAll().filter(trigger => trigger.trigger === document.querySelector('.motion-showcase__clip')).length)).toBe(1);
  expect(await page.evaluate(() => ScrollTrigger.getAll().length)).toBeLessThanOrEqual(3);
  console.log('PASS desktop hero, spotlight, typewriter, pin, reveal, progress, cleanup and assets');

  await demoLogin(page);
  await goto(page, '/workspace.html'); await page.waitForTimeout(700);
  await expect(page.getByRole('tab')).toHaveCount(5);
  expect(await page.locator('.tabs__indicator').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(50);
  await page.getByRole('tab', { name: 'Chat', exact: true }).focus();
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(450);
  await expect(page.getByRole('tab', { name: 'Tasks', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#w-p-tasks')).toBeVisible();
  await page.keyboard.press('End'); await page.waitForTimeout(450);
  await expect(page.getByRole('tab', { name: 'Meetings', exact: true })).toBeFocused();
  await expect(page.locator('#w-p-meet')).toBeVisible();
  await page.keyboard.press('Home'); await page.waitForTimeout(450);
  await expect(page.getByRole('tab', { name: 'Chat', exact: true })).toBeFocused();
  await page.getByRole('tab', { name: 'Tasks', exact: true }).click(); await page.waitForTimeout(400);
  await page.locator('#w-task').fill('Verify animated tabs');
  await page.locator('button[onclick="addTask()"]').click();
  await expect(page.locator('.ktask').filter({ hasText: 'Verify animated tabs' })).toBeVisible();
  await page.screenshot({ path: 'artifacts/motion/final-workspace-desktop.png' });
  console.log('PASS workspace indicator, directional panels, ARIA keyboard model and task functionality');

  await goto(page, '/motion-lab.html');
  await expect(page.locator('html')).toHaveClass(/lab-webgl-ready/, { timeout: 20000 });
  await page.waitForTimeout(1600);
  const lightBackground = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
  await page.locator('#lab-theme').click();
  const darkBackground = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
  expect(darkBackground).not.toBe(lightBackground);
  await page.locator('#lab-speed').fill('120');
  await expect(page.locator('#lab-speed-value')).toHaveText('120%');
  await page.locator('#lab-distortion').fill('80');
  await expect(page.locator('#lab-distortion-value')).toHaveText('80%');
  await page.locator('#lab-pause').click();
  await expect(page.locator('#lab-pause')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#lab-pause').click();
  await page.evaluate(() => scrollTo(0, 850)); await page.waitForTimeout(900);
  await page.screenshot({ path: 'artifacts/motion/final-lab-dark.png' });
  console.log('PASS isolated MSDF/WebGL scene, real controls, scrolling and light/dark themes');

  const reduced = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const calm = await reduced.newPage(); watch(calm);
  await goto(calm, '/'); await calm.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await calm.waitForTimeout(800);
  expect(await calm.evaluate(() => ScrollTrigger.getAll().filter(trigger => trigger.pin).length)).toBe(0);
  await expect(calm.locator('.motion-headline__line').first()).toHaveCSS('opacity', '1');
  await expect(calm.locator('[data-typewriter]')).toContainText('Ideas become teams.');
  expect(await calm.locator('[data-typewriter] .typewriter__text').count()).toBe(0);
  await calm.locator('.motion-showcase').scrollIntoViewIfNeeded();
  await expect(calm.locator('.motion-showcase__clip')).toHaveCSS('clip-path', 'none');
  await expect(calm.locator('.sec-head').first()).toHaveCSS('opacity', '1');
  await expect(calm.locator('.fcard').first()).toHaveCSS('opacity', '1');
  expect(await calm.locator('.fcard').first().evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  await goto(calm, '/motion-lab.html');
  await expect(calm.locator('html')).toHaveClass(/lab-webgl-ready/, { timeout: 20000 });
  await expect(calm.locator('#lab-status')).toContainText('Reduced motion');
  await calm.screenshot({ path: 'artifacts/motion/final-reduced-motion.png' });
  console.log('PASS reduced-motion static scenes, readable content and functional navigation');

  const mobile = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.addInitScript(darkTheme);
  const phone = await mobile.newPage(); watch(phone);
  await goto(phone, '/'); await phone.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await phone.locator('.spotlight__canvas').waitFor({ timeout: 15000 });
  await phone.waitForTimeout(1800);
  await expect(phone.locator('.motion-hero__lead')).toHaveCSS('opacity', '1');
  await expect(phone.locator('.motion-hero__actions')).toHaveCSS('opacity', '1');
  expect(await phone.locator('[data-spotlight]').getAttribute('data-spotlight-idle')).toBe('false');
  await noOverflow(phone);
  await phone.screenshot({ path: 'artifacts/motion/final-landing-mobile.png', fullPage: false });
  await phone.evaluate(() => scrollTo(0, 180)); await phone.waitForTimeout(500); await noOverflow(phone);
  await demoLogin(phone); await goto(phone, '/workspace.html'); await phone.waitForTimeout(600);
  await phone.getByRole('tab', { name: 'Files', exact: true }).click(); await phone.waitForTimeout(400);
  await expect(phone.locator('#w-p-files')).toBeVisible(); await noOverflow(phone);
  await phone.screenshot({ path: 'artifacts/motion/final-workspace-mobile.png' });
  await goto(phone, '/motion-lab.html');
  await expect(phone.locator('html')).toHaveClass(/lab-webgl-ready/, { timeout: 20000 });
  await phone.waitForTimeout(1200);
  await expect(phone.locator('#lab-fallback')).toHaveCSS('opacity', '0');
  await noOverflow(phone);
  const controls = await phone.locator('.lab-controls').boundingBox();
  expect(controls.y + controls.height).toBeLessThanOrEqual(845);
  await phone.screenshot({ path: 'artifacts/motion/final-lab-mobile.png' });
  console.log('PASS mobile spotlight simplification, responsive hero, tab scroller and lab controls');

  const tablet = await browser.newContext({ baseURL, viewport: { width: 820, height: 1180 }, hasTouch: true });
  const pad = await tablet.newPage(); watch(pad);
  await goto(pad, '/'); await pad.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await noOverflow(pad); await pad.evaluate(() => scrollTo(0, 250)); await pad.waitForTimeout(500);
  // Light (default) theme: CSS beams render and the WebGL spotlight is not started.
  expect(await pad.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await pad.waitForTimeout(1500);
  expect(await pad.locator('.spotlight__canvas').count()).toBe(0);
  expect(await pad.evaluate(() => document.documentElement.classList.contains('gl'))).toBe(true); // WebGL was available, so not starting it was a choice
  await pad.screenshot({ path: 'artifacts/motion/final-landing-tablet.png' });
  console.log('PASS tablet layout and ScrollTrigger refresh');

  const nojs = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const staticPage = await nojs.newPage();
  await goto(staticPage, '/');
  await expect(staticPage.locator('h1')).toBeVisible();
  await expect(staticPage.locator('.showcase img')).toBeVisible();
  await expect(staticPage.locator('.sec-head').first()).toHaveCSS('opacity', '1');
  console.log('PASS no-JavaScript content and image visibility');

  const fallback = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const plain = await fallback.newPage();
  await plain.route('**/assets/js/vendor/gsap.min.js', route => route.abort());
  await goto(plain, '/'); await plain.locator('#splash').waitFor({ state: 'detached', timeout: 10000 });
  await expect(plain.locator('h1')).toBeVisible();
  await expect(plain.locator('.motion-showcase__clip img')).toBeVisible();
  expect(await plain.locator('html.motion-gsap-ready').count()).toBe(0);
  await demoLogin(plain); await goto(plain, '/workspace.html');
  await plain.getByRole('tab', { name: 'Files', exact: true }).click();
  await expect(plain.locator('#w-p-files')).toBeVisible();
  expect(await plain.locator('html.motion-tabs-ready').count()).toBe(0);
  console.log('PASS GSAP-failure landing and original workspace tab fallback');

  const noGL = await browser.newContext({ baseURL });
  const fallbackGL = await noGL.newPage();
  await fallbackGL.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (String(type).includes('webgl')) return null;
      return original.call(this, type, ...args);
    };
  });
  await goto(fallbackGL, '/motion-lab.html'); await fallbackGL.waitForTimeout(1500);
  await expect(fallbackGL.locator('#lab-fallback')).toBeVisible();
  await expect(fallbackGL.locator('#lab-status')).toContainText('static Linkora message');
  console.log('PASS WebGL-failure static fallback');

  expect(errors).toEqual([]);
  expect(failedAssets).toEqual([]);
  console.log('PASS no unexpected JavaScript errors or missing motion assets');
  console.log('All premium motion checks passed.');
} finally {
  await browser.close();
}
