// E2E regresi: dropdown menu topbar (File/Edit/Lihat/Visual/Bantuan) tidak boleh terpotong/tertutup,
// dan tombol bar arsitek tidak boleh keluar layar pada 1440/1280/1024 px.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(STUDIO_DIR, '..', '..');
const PORT = 4196;
const BASE = `http://127.0.0.1:${PORT}`;

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return await import(pathToFileURL(path.join(ROOT_DIR, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs')).href);
  }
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
  await locator.click({ timeout, position: { x: 2, y: 2 } });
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
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  const { chromium } = await loadPlaywright();
  const sys = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(sys ? { executablePath: sys } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });

  for (const w of [1440, 1280, 1024]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?sync=froyek`, { waitUntil: 'networkidle' });
    await waitForBoot(page);
    await settle(page);
    await page.waitForTimeout(1200);

    for (const label of ['File', 'Edit', 'Lihat', 'Visual', 'Bantuan']) {
      await clickCenter(page, page.locator('header button:visible', { hasText: new RegExp(`^${label}$`) }).first());
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const menu = document.querySelector('.menu');
        if (!menu) return { found: false };
        const items = [...menu.querySelectorAll('.menu-item')];
        let covered = 0;
        let wrapped = 0;
        for (const it of items) {
          const b = it.getBoundingClientRect();
          if (b.height > 40) wrapped++;
          const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          if (!top || !menu.contains(top)) covered++;
        }
        return { found: true, items: items.length, covered, wrapped };
      });
      if (!r.found || r.items === 0 || r.covered > 0 || r.wrapped > 0) failures.push({ viewport: w, menu: label, ...r });
      await page.mouse.click(5, 450);
      await page.waitForTimeout(100);
    }

    // A real pointer click must open the architecture tool flyout at tablet width.
    if (w === 1024) {
      const buildTool = page.getByTestId('tool-group-build');
      await buildTool.click();
      const flyout = page.locator('[data-testid="unified-tool-dock"] .menu-item:visible').filter({ hasText: 'Sekat Dinding' }).first();
      if (await flyout.count() !== 1) failures.push({ viewport: w, check: 'Flyout alat arsitektur tidak terbuka secara fisik' });
      else {
        await flyout.click();
        const selectedTool = await page.locator('[data-testid="unified-tool-dock"]').getAttribute('data-active-tool');
        if (selectedTool !== 'draw_wall') failures.push({ viewport: w, check: 'Alat Sekat Dinding tidak aktif', selectedTool });
      }
    }

    const bar = await page.evaluate(() => {
      const pro = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Arsitek Pro');
      if (!pro) return { found: false };
      return { found: true, proRight: Math.round(pro.getBoundingClientRect().right), vw: innerWidth };
    });
    if (!bar.found || bar.proRight > bar.vw) failures.push({ viewport: w, check: 'Kontrol Arsitek Pro di luar layar', ...bar });

    // Escape harus menutup modal kustom (Wizard Rumah)
    await clickCenter(page, page.locator('header button:visible', { hasText: /^File$/ }).first());
    await page.waitForTimeout(150);
    await clickCenter(page, page.locator('.menu button:visible', { hasText: 'Wizard Rumah' }).first());
    await page.waitForSelector('text=Wizard Arsitek Rumah', { timeout: 4000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if ((await page.locator('text=Wizard Arsitek Rumah').count()) > 0) failures.push({ viewport: w, check: 'Escape tidak menutup Wizard Rumah' });

    // Header tunggal: semua kontrol header yang tampil harus berada di dalam layar
    const hdr = await page.evaluate(() => {
      const header = [...document.querySelectorAll('header')].find((h) => h.getBoundingClientRect().height > 10);
      const vw = innerWidth;
      if (!header) return { out: ['<header tidak ditemukan>'], avatarVisible: false };
      const out = [...header.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 4 && r.right > vw + 1;
      }).map((b) => (b.textContent || b.getAttribute('data-tip') || b.getAttribute('aria-label') || '').trim().slice(0, 20));
      const avatar = [...header.querySelectorAll('button')].find((b) => /^F\d+$/.test((b.textContent || '').trim()));
      return { out, avatarVisible: !!avatar && avatar.getBoundingClientRect().right <= vw + 1 };
    });
    if (hdr.out.length || !hdr.avatarVisible) failures.push({ viewport: w, check: 'Header melewati tepi kanan', ...hdr });
    await ctx.close();
  }
  console.log(JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
