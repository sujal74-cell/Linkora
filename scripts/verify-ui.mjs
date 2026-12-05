import { chromium } from '@playwright/test';

// UI verification for the Linkora glass system. Measures what it can prove:
// WCAG contrast for every visible text node (composited over its real surface),
// horizontal overflow at phone/tablet/desktop widths, glass coverage, console
// health, and theme behaviour. Set UI_REPORT=1 to print without failing.

const baseURL = process.env.UI_TEST_URL || 'http://127.0.0.1:3000';
const reportOnly = process.env.UI_REPORT === '1';
const VIEWPORTS = [390, 820, 1440];

const PAGES = [
  { name: 'landing', path: '/' },
  { name: 'login', path: '/login.html' },
  { name: 'register', path: '/register.html' },
  { name: 'about', path: '/about.html' },
  { name: 'motion-lab', path: '/motion-lab.html' },
  { name: 'dashboard', path: '/dashboard.html' },
  { name: 'projects', path: '/projects.html' },
  { name: 'matches', path: '/matches.html' },
  { name: 'applications', path: '/applications.html' },
  { name: 'workspace', path: '/workspace.html' },
  { name: 'notifications', path: '/notifications.html' },
  { name: 'profile', path: '/profile.html' },
  { name: 'faculty', path: '/faculty.html' },
  { name: 'admin', path: '/admin.html' },
  { name: 'create-project', path: '/create-project.html' },
  { name: 'project-details', path: '/project-details.html?id=p1' }
];

// Runs inside the page. Self-contained: Playwright serialises this function.
const contrastAudit = () => {
  const parse = value => {
    const match = /rgba?\(([^)]+)\)/.exec(value || '');
    if (!match) return null;
    const parts = match[1].replace(/\s*\/\s*/, ' ').split(/[\s,]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const over = (top, bottom) => {
    const a = top.a + bottom.a * (1 - top.a);
    const mix = key => (top[key] * top.a + bottom[key] * bottom.a * (1 - top.a)) / a;
    return { r: mix('r'), g: mix('g'), b: mix('b'), a };
  };
  const luminance = c => {
    const channel = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  };
  const contrast = (a, b) => {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const hidden = el => {
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return true;
    }
    return false;
  };
  const layers = el => {
    const out = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0) out.unshift(c);
    }
    return out;
  };
  // The animated tab indicator is painted beneath its label, not in the label's own ancestor chain.
  const indicatorUnder = el => {
    const tab = el.closest('.tabs__tab');
    const host = tab && tab.closest('.tabs');
    const indicator = host && host.querySelector('.tabs__indicator');
    if (!indicator) return null;
    const r = indicator.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    const cx = t.left + t.width / 2, cy = t.top + t.height / 2;
    const inside = cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    return inside ? parse(getComputedStyle(indicator).backgroundColor) : null;
  };
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION', 'TITLE', 'CANVAS', 'SVG', 'INPUT', 'SELECT', 'TEXTAREA']);
  const found = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (skip.has(el.tagName.toUpperCase()) || el.closest('svg')) continue;
    const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (!text || hidden(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const style = getComputedStyle(el);
    let surface = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers(el)) surface = over(layer, surface);
    const under = indicatorUnder(el);
    if (under && under.a > 0) surface = over(under, surface);
    const ink = over(parse(style.color) || { r: 0, g: 0, b: 0, a: 1 }, surface);
    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight);
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    const ratio = contrast(ink, surface);
    if (ratio >= need) continue;
    const key = `${el.tagName}|${text.slice(0, 40)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      text: text.slice(0, 40),
      tag: el.tagName.toLowerCase(),
      cls: typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '',
      ratio: Math.round(ratio * 100) / 100,
      need,
      ink: [ink.r, ink.g, ink.b].map(Math.round).join(','),
      surface: [surface.r, surface.g, surface.b].map(Math.round).join(',')
    });
  }
  return found;
};

// Glass coverage: top-level surfaces should carry backdrop blur where supported.
const glassAudit = () => {
  const supported = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
  const candidates = [...document.querySelectorAll('.card, .stat, .lk-sidebar, .pagehead, .nav, .fcard, .picard')]
    .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
    .filter(el => !(el.parentElement && el.parentElement.closest('.card, .lk-sidebar, .nav, .pagehead, .modal, .kcol, .twrap, .chat')));
  const missing = candidates.filter(el => {
    const s = getComputedStyle(el);
    return (s.backdropFilter || s.webkitBackdropFilter || 'none') === 'none';
  }).length;
  return { total: candidates.length, missing, supported };
};

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const pad = (value, width) => String(value).padEnd(width);

const login = async page => {
  await page.goto(`${baseURL}/login.html`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore demo workspace' }).click();
  await page.waitForURL('**/dashboard.html', { waitUntil: 'domcontentloaded' });
};

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const rows = [];
const problems = [];

try {
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(value => { try { localStorage.setItem('linkora_theme', value); } catch (_) {} }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      const text = message.text();
      if (message.type() === 'error' && !/GL Driver|ReadPixels|Failed to load resource/.test(text)) errors.push(text);
    });
    page.on('response', response => {
      if (response.status() >= 400 && response.url().includes('/assets/')) errors.push(`missing ${response.url()}`);
    });

    await login(page);
    for (const entry of PAGES) {
      errors.length = 0;
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`${baseURL}${entry.path}`, { waitUntil: 'domcontentloaded' });
      if (entry.name === 'landing') await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800);

      const contrast = await page.evaluate(contrastAudit);
      const glass = await page.evaluate(glassAudit);
      const info = await page.evaluate(() => {
        const nav = document.querySelector('header.nav');
        return {
          theme: document.documentElement.dataset.theme || '(none)',
          navDisplay: nav ? getComputedStyle(nav).display : 'absent'
        };
      });
      const overflow = {};
      for (const width of VIEWPORTS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(120);
        overflow[width] = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });

      const worst = contrast.reduce((low, item) => Math.min(low, item.ratio), Infinity);
      rows.push({
        theme,
        name: entry.name,
        failures: contrast.length,
        worst: contrast.length ? worst : null,
        overflow,
        glass,
        info,
        errors: [...errors]
      });
      if (contrast.length) problems.push({ theme, name: entry.name, items: contrast.slice(0, 6) });
    }
    await context.close();
  }

  console.log(`\n${pad('theme', 6)} ${pad('page', 17)} ${pad('contrast', 9)} ${pad('worst', 6)} ${pad('overflow 390/820/1440', 22)} ${pad('glass', 7)} ${pad('nav', 8)} errors`);
  for (const row of rows) {
    const glass = row.glass.supported ? `${row.glass.total - row.glass.missing}/${row.glass.total}` : 'n/a';
    const worst = row.worst === null ? '-' : row.worst.toFixed(2);
    const overflow = VIEWPORTS.map(width => row.overflow[width]).join(' / ');
    console.log(`${pad(row.theme, 6)} ${pad(row.name, 17)} ${pad(row.failures, 9)} ${pad(worst, 6)} ${pad(overflow, 22)} ${pad(glass, 7)} ${pad(row.info.navDisplay, 8)} ${row.errors.length}`);
  }
  if (problems.length) {
    console.log('\nContrast failures (ink composited over its real surface):');
    for (const problem of problems) {
      for (const item of problem.items) {
        console.log(`  [${problem.theme}/${problem.name}] "${item.text}" <${item.tag}.${item.cls}> ${item.ratio}:1 (needs ${item.need}) ink=${item.ink} surface=${item.surface}`);
      }
    }
  }

  if (!reportOnly) {
    for (const row of rows) {
      check(row.failures === 0, `${row.theme}/${row.name}: ${row.failures} contrast failures`);
      for (const width of VIEWPORTS) {
        check(row.overflow[width] <= 1, `${row.theme}/${row.name}: horizontal overflow ${row.overflow[width]}px at ${width}px`);
      }
      check(row.errors.length === 0, `${row.theme}/${row.name}: console errors ${row.errors.join(' | ')}`);
      if (row.glass.supported) check(row.glass.missing === 0, `${row.theme}/${row.name}: ${row.glass.missing} glass surfaces lack backdrop-filter`);
    }
  }

  // Theme behaviour: one source of truth, default light, persisted, reachable from both navs.
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await login(page);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  check(await theme() === 'light', 'default theme must be light');
  await page.locator('#sb-theme-btn').click();
  check(await theme() === 'dark', 'sidebar toggle must switch to dark');
  await page.reload({ waitUntil: 'domcontentloaded' });
  check(await theme() === 'dark', 'dark theme must persist across reloads');
  check(await page.evaluate(() => localStorage.getItem('linkora_theme')) === 'dark', 'dark theme must be stored as linkora_theme');
  await page.goto(`${baseURL}/projects.html`, { waitUntil: 'domcontentloaded' });
  check(await theme() === 'dark', 'dark theme must persist across pages');
  await page.locator('#sb-theme-btn').click();
  check(await theme() === 'light', 'sidebar toggle must return to light');
  await page.goto(`${baseURL}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('#splash').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  const topToggle = page.locator('#themeToggle');
  check(await topToggle.isVisible(), 'public navigation must expose the theme toggle');
  await topToggle.click();
  check(await theme() === 'dark', 'public toggle must switch to dark');
  // Keyboard: focus must be visible on form fields.
  await page.goto(`${baseURL}/login.html`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[name="id"]').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const ring = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement);
    return style.boxShadow !== 'none' || style.outlineStyle !== 'none';
  });
  check(ring, 'keyboard focus must be visible on form fields');

  // Glass must visibly change the background behind a card, not merely declare a filter.
  // Capture the same card with and without backdrop-filter; the pixels behind it must differ.
  await page.goto(`${baseURL}/dashboard.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  const card = page.locator('.card').first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
  const blurred = await page.screenshot({ clip });
  await page.addStyleTag({ content: '.card{backdrop-filter:none !important;-webkit-backdrop-filter:none !important}' });
  await page.waitForTimeout(100);
  const plain = await page.screenshot({ clip });
  const meanDifference = await page.evaluate(async ([a, b]) => {
    const load = src => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
    const [first, second] = await Promise.all([load(a), load(b)]);
    const size = [first.naturalWidth, first.naturalHeight];
    const pixels = image => {
      const canvas = document.createElement('canvas');
      canvas.width = size[0];
      canvas.height = size[1];
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, size[0], size[1]);
      return ctx.getImageData(0, 0, size[0], size[1]).data;
    };
    const x = pixels(first), y = pixels(second);
    let total = 0;
    for (let i = 0; i < x.length; i += 4) total += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
    return total / (x.length / 4 * 3);
  }, [`data:image/png;base64,${blurred.toString('base64')}`, `data:image/png;base64,${plain.toString('base64')}`]);
  console.log(`glass blur effect on .card background: mean channel difference ${meanDifference.toFixed(2)} / 255`);
  check(meanDifference > 0.2, `backdrop blur must visibly change the background behind .card (mean ${meanDifference.toFixed(2)})`);
  await context.close();
} finally {
  await browser.close();
}

if (failures.length) {
  console.error('\nFAILURES:\n- ' + failures.join('\n- '));
  process.exitCode = 1;
} else {
  console.log('\nPASS theme behaviour, keyboard focus' + (reportOnly ? ' (report mode: nothing enforced)' : ', contrast, overflow, glass coverage and console health'));
}
