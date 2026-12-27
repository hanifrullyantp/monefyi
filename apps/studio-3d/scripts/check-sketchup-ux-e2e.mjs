// E2E audit SketchUp-style studio shell:
// - Clean canvas ratio at 1440x900: >= 85% with inspector collapsed, >= 68% open
// - Zero HUD bounding-box overlap at 1440/1280/1024
// - Mobile 390x844: no horizontal overflow, header stays in viewport
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(STUDIO_DIR, '..', '..');
const PORT = 4197;
const BASE = `http://127.0.0.1:${PORT}`;

async function loadPlaywright() {
  try { return await import('playwright'); } catch {
    return await import(pathToFileURL(path.join(ROOT_DIR, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs')).href);
  }
}

const HUD_IDS = ['compass-btn', 'unified-tool-dock', 'contextual-selection-pill', 'froyek-notices-banner', 'rab-live-hud'];
const CHROME_SELECTORS = [...HUD_IDS.map((id) => `[data-testid="${id}"]`), 'header', 'aside', '[data-testid="right-rail"]'];

async function measure(page) {
  return page.evaluate(({ hudIds, chromeSelectors }) => {
    const vis = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 2 && r.height > 2;
    };
    const rectOf = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.left), y: Math.max(0, r.top), r: Math.min(innerWidth, r.right), b: Math.min(innerHeight, r.bottom) };
    };
    const hud = {};
    for (const id of hudIds) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (vis(el)) hud[id] = el.getBoundingClientRect().toJSON();
    }
    const overlaps = [];
    const ids = Object.keys(hud);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = hud[ids[i]], b = hud[ids[j]];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 0 && h > 0) overlaps.push({ a: ids[i], b: ids[j], area: Math.round(w * h) });
    }
    // union area on a 4px grid
    const step = 4;
    const cols = Math.ceil(innerWidth / step), rows = Math.ceil(innerHeight / step);
    const grid = new Uint8Array(cols * rows);
    const rects = [];
    for (const sel of chromeSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (!vis(el)) continue;
        const r = rectOf(el);
        if (r.r <= r.x || r.b <= r.y) continue;
        rects.push(r);
        for (let y = Math.floor(r.y / step); y < Math.ceil(r.b / step); y++) {
          for (let x = Math.floor(r.x / step); x < Math.ceil(r.r / step); x++) {
            if (x >= 0 && y >= 0 && x < cols && y < rows) grid[y * cols + x] = 1;
          }
        }
      }
    }
    let covered = 0;
    for (let i = 0; i < grid.length; i++) covered += grid[i];
    const ratio = 1 - (covered * step * step) / (innerWidth * innerHeight);
    return {
      cleanRatio: Number(ratio.toFixed(4)),
      overlaps,
      huds: Object.fromEntries(Object.entries(hud).map(([k, r]) => [k, { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }])),
      trayVisible: [...document.querySelectorAll('aside')].some(vis),
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  }, { hudIds: HUD_IDS, chromeSelectors: CHROME_SELECTORS });
}

async function waitForBoot(page, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const ok = await page.evaluate(() => [...document.querySelectorAll('header')].some((h) => h.getBoundingClientRect().height > 10 && h.querySelector('button')));
      if (ok) return;
    } catch { /* navigation/context swap mid-poll */ }
    await page.waitForTimeout(150);
  }
  throw new Error('Studio shell did not boot within ' + timeout + 'ms');
}

async function clickCenter(page, locator, timeout = 30000) {
  const el = await locator.elementHandle({ timeout });
  if (!el) throw new Error('element not found for click');
  await page.evaluate((node) => node.click(), el);
  await el.dispose();
}

async function settle(page, timeout = 60000) {
  const start = Date.now();
  let fast = 0;
  while (Date.now() - start < timeout) {
    const t = Date.now();
    try { await page.evaluate(() => document.readyState); if (Date.now() - t < 200) fast++; else fast = 0; } catch { fast = 0; }
    if (fast >= 2) return;
    await new Promise((r) => setTimeout(r, 300));
  }
}

const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: STUDIO_DIR, stdio: 'ignore' });
let browser;
const failures = [];
const report = [];
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  const { chromium } = await loadPlaywright();
  const sys = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(sys ? { executablePath: sys } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });

  for (const [w, h] of [[1440, 900], [1280, 800], [1024, 768], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Buka Studio|^Buka$/ }).first().click();
    const startup = page.getByRole('heading', { name: 'Mulai desain dengan AI' });
    await startup.waitFor();
    for (const name of ['Rumah Baru', 'Kitchen Set Baru', 'Kabinet / Furnitur Baru']) {
      await page.getByRole('button', { name }).waitFor();
    }
    await page.getByRole('button', { name: 'Tutup', exact: true }).first().click();
    await startup.waitFor({ state: 'hidden' });
    await waitForBoot(page);
    await settle(page);
    await page.waitForTimeout(1400);

    if (w === 390) {
      const m = await measure(page);
      const headerFits = await page.evaluate(() => { const h = [...document.querySelectorAll('header')].find((x) => x.getBoundingClientRect().height > 10); return !!h && h.getBoundingClientRect().right <= innerWidth + 1; });
      report.push({ viewport: `${w}x${h}`, mobile: true, overflowX: m.overflowX, headerFits, errors });
      if (m.overflowX > 1 || !headerFits) failures.push({ viewport: `${w}x${h}`, check: 'mobile overflow/header', ...m, headerFits });
      if (errors.length) failures.push({ viewport: `${w}x${h}`, check: 'pageerror', errors });
      await ctx.close();
      continue;
    }

    const category = page.getByTestId('right-rail').getByRole('button', { name: 'Ringkasan Proyek' });
    const collapsedState = await measure(page);
    if (collapsedState.trayVisible) failures.push({ viewport: `${w}x${h}`, check: 'tray collapsed on boot' });
    await clickCenter(page, category);
    await page.getByTestId('right-studio-tray').waitFor();
    await page.waitForTimeout(350);
    const openState = await measure(page);
    if (!openState.trayVisible) failures.push({ viewport: `${w}x${h}`, check: 'tray opens from rail' });
    const tray = page.getByTestId('right-studio-tray');
    const curve = await tray.evaluate((el) => getComputedStyle(el.closest('aside')).transitionTimingFunction);
    if (!curve.includes('cubic-bezier(0.16, 1, 0.3, 1)')) failures.push({ viewport: `${w}x${h}`, check: 'rail animation curve', curve });
    await page.locator('canvas').first().click({ position: { x: 150, y: 150 } });
    if (await tray.evaluate((el) => el.closest('aside').getAttribute('aria-hidden')) !== 'false') failures.push({ viewport: `${w}x${h}`, check: 'tray stays open after canvas click' });

    for (const state of [collapsedState, openState]) {
      if (state.overlaps.length) failures.push({ viewport: `${w}x${h}`, check: 'HUD overlap', overlaps: state.overlaps });
    }
    if (w === 1440) {
      if (collapsedState.cleanRatio < 0.85) failures.push({ viewport: `${w}x${h}`, check: 'clean canvas < 85% collapsed', cleanRatio: collapsedState.cleanRatio });
      if (openState.cleanRatio < 0.68) failures.push({ viewport: `${w}x${h}`, check: 'clean canvas < 68% open', cleanRatio: openState.cleanRatio });
    }
    if (errors.length) failures.push({ viewport: `${w}x${h}`, check: 'pageerror', errors });
    report.push({
      viewport: `${w}x${h}`,
      cleanCollapsed: collapsedState.cleanRatio,
      cleanOpen: openState.cleanRatio,
      trayCollapsed: !collapsedState.trayVisible,
      trayReopened: openState.trayVisible,
      overlapsCollapsed: collapsedState.overlaps,
      overlapsOpen: openState.overlaps,
      huds: collapsedState.huds,
      errors,
    });
    await ctx.close();
  }
  console.log(JSON.stringify({ ok: failures.length === 0, thresholds: { cleanCollapsed: 0.85, cleanOpen: 0.68 }, report, failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
