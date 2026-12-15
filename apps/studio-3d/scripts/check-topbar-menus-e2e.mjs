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
    await page.waitForSelector('header button', { timeout: 15000 });
    await page.waitForTimeout(1200);

    for (const label of ['File', 'Edit', 'Lihat', 'Visual', 'Bantuan']) {
      await page.locator('header button', { hasText: new RegExp(`^${label}$`) }).first().click();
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

    const bar = await page.evaluate(() => {
      const pro = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Arsitek Pro');
      if (!pro) return { found: false };
      return { found: true, proRight: Math.round(pro.getBoundingClientRect().right), vw: innerWidth };
    });
    if (!bar.found || bar.proRight > bar.vw) failures.push({ viewport: w, check: 'ArchStudioBar Arsitek Pro di luar layar', ...bar });

    // Escape harus menutup modal kustom (Wizard Rumah)
    await page.locator('button[title="Wizard Rumah"], button:has-text("Wizard Rumah")').first().click();
    await page.waitForSelector('text=Wizard Arsitek Rumah', { timeout: 4000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if ((await page.locator('text=Wizard Arsitek Rumah').count()) > 0) failures.push({ viewport: w, check: 'Escape tidak menutup Wizard Rumah' });

    // Mode Interior & Kabinet: semua kontrol header (termasuk tema & avatar) harus di dalam layar
    await page.locator('button', { hasText: /^Interior & Kabinet$/ }).first().click();
    await page.waitForTimeout(800);
    const hdr = await page.evaluate(() => {
      const header = document.querySelector('header');
      const vw = innerWidth;
      const out = [...header.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
        return cs.display !== 'none' && r.width > 4 && r.right > vw + 1;
      }).map((b) => (b.textContent || b.getAttribute('data-tip') || '').trim().slice(0, 20));
      const avatar = header.querySelector('button:has(span.rounded-full)');
      return { out, avatarVisible: !!avatar && avatar.getBoundingClientRect().right <= vw + 1 };
    });
    if (hdr.out.length || !hdr.avatarVisible) failures.push({ viewport: w, check: 'Header mode Interior melewati tepi kanan', ...hdr });
    await ctx.close();
  }
  console.log(JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

