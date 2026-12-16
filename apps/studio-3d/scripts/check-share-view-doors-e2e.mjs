// E2E: di tautan berbagi mode LIHAT SAJA (?mode=view#arch=...), pengunjung harus bisa membuka/menutup pintu
// (desktop: tombol "Buka Pintu" di kontrol tampilan; mobile: ubin "Buka / Tutup Pintu" di sheet Tampilan).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import lzString from 'lz-string';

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

// 1. Bangun hash #arch= dari contoh desain 2 lantai (punya pintu)
const cacheBase = path.join(STUDIO_DIR, 'node_modules', '.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'froyek-share-doors-'));
const out = path.join(tmpDir, 'bundle.mjs');
let doorCount = 0;
let hash = '';
try {
  await esbuild.build({
    stdin: {
      contents: `export { validateDesignPayload } from './src/mcp/designValidator.ts'; export { MCP_EXAMPLE_DESIGNS } from './src/mcp/designSchema.ts';`,
      resolveDir: STUDIO_DIR, loader: 'ts',
    },
    outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node20', packages: 'external',
  });
  const mod = await import(pathToFileURL(out).href);
  const res = mod.validateDesignPayload(mod.MCP_EXAMPLE_DESIGNS[1].json);
  if (!res.valid || !res.compiledScene) throw new Error('contoh desain tidak valid: ' + JSON.stringify(res.errors));
  doorCount = res.compiledScene.openings.filter((o) => o.kind.startsWith('pintu')).length;
  hash = lzString.compressToEncodedURIComponent(JSON.stringify(res.compiledScene));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: STUDIO_DIR, stdio: 'ignore' });
const failures = [];
let browser;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* retry */ } await new Promise((r) => setTimeout(r, 300)); }
  const { chromium } = await loadPlaywright();
  const sys = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(sys ? { executablePath: sys } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const url = `${BASE}/?mode=view#arch=${hash}`;

  // Desktop Architecture Share View (1280px): Topbar + ShareBanner + ViewControls
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('canvas');
    await page.waitForSelector('text=Mode Lihat Saja');
    for (const tid of ['topbar-open-doors-btn', 'share-banner-open-doors-btn', 'toggle-all-doors']) {
      const btn = page.locator(`[data-testid="${tid}"]`);
      if (!(await btn.isVisible())) {
        failures.push({ platform: 'desktop-arch', check: `${tid} tidak terlihat di share view` });
      } else {
        if (await btn.isDisabled()) failures.push({ platform: 'desktop-arch', check: `${tid} nonaktif padahal ada pintu`, doorCount });
        const before = (await btn.textContent())?.trim();
        await btn.click(); await page.waitForTimeout(250);
        const after = (await btn.textContent())?.trim();
        await btn.click(); await page.waitForTimeout(250);
        const back = (await btn.textContent())?.trim();
        if (!(before?.includes('Buka Pintu') && after?.includes('Tutup Pintu') && back?.includes('Buka Pintu'))) {
          failures.push({ platform: 'desktop-arch', check: `${tid} label tidak bergantian`, before, after, back });
        }
      }
    }
    await ctx.close();
  }

  // Desktop & Mobile Cabinet/Interior Share View (#s=view.<lz> -> Viewer)
  {
    const cabinetSample = {
      version: '1.0',
      projectName: 'Kitchen Share View Test',
      room: { width: 3200, depth: 2800, height: 2700, wallColor: '#F3F4F6', floorColor: '#D6D3D1' },
      settings: { globalCabinetHeight: 2400 },
      items: [
        {
          id: 'cab-1',
          presetId: 'base-2door',
          category: 'base',
          name: 'Kabinet Bawah 2 Pintu',
          x: 0, y: 0, z: 0, rotation: 0,
          width: 800, height: 820, depth: 580,
          doors: 2, drawers: 0, shelves: 1,
          bodyMaterial: 'white-matte', frontMaterial: 'oak-natural', topMaterial: 'marble-white', handleStyle: 'bar-black',
        },
      ],
    };
    const cabHash = lzString.compressToEncodedURIComponent(JSON.stringify(cabinetSample));
    for (const vp of [{ name: 'desktop-viewer', width: 1280, height: 800, mobile: false }, { name: 'mobile-viewer', width: 390, height: 844, mobile: true }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(`${BASE}/#s=view.${cabHash}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('canvas');
      const vBtn = page.locator('[data-testid="viewer-open-btn"]');
      if (!(await vBtn.isVisible())) failures.push({ platform: vp.name, check: 'viewer-open-btn tidak terlihat' });
      else {
        const before = (await vBtn.textContent())?.trim();
        await vBtn.click(); await page.waitForTimeout(250);
        const after = (await vBtn.textContent())?.trim();
        if (!(before?.includes('Buka Pintu') && after?.includes('Tutup Pintu'))) {
          failures.push({ platform: vp.name, check: 'viewer-open-btn label tidak bergantian', before, after });
        }
      }
      await ctx.close();
    }
  }

  // Mobile 390 Architecture Share View
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('canvas');
    await page.waitForTimeout(800);
    const bannerBtn = page.locator('[data-testid="share-banner-open-doors-btn"]');
    if (!(await bannerBtn.isVisible())) {
      failures.push({ platform: 'mobile-arch', check: 'share-banner-open-doors-btn tidak terlihat di mobile' });
    } else {
      const before = (await bannerBtn.textContent())?.trim();
      await bannerBtn.tap(); await page.waitForTimeout(250);
      const after = (await bannerBtn.textContent())?.trim();
      await bannerBtn.tap(); await page.waitForTimeout(250);
      if (!(before?.includes('Buka Pintu') && after?.includes('Tutup Pintu'))) {
        failures.push({ platform: 'mobile-arch', check: 'share-banner-open-doors-btn tidak bergantian di mobile', before, after });
      }
    }
    const mv2HudBtn = page.locator('[data-testid="mv2-open-doors-btn"]');
    if (await mv2HudBtn.count()) {
      if (!(await mv2HudBtn.isVisible())) failures.push({ platform: 'mobile-arch', check: 'mv2-open-doors-btn tidak terlihat' });
    } else {
      await page.locator('button', { hasText: 'Tampilan' }).first().tap();
      const tile = page.locator('[data-testid="m-toggle-all-doors"]');
      if (!(await tile.isVisible())) failures.push({ platform: 'mobile-arch', check: 'ubin Buka/Tutup Pintu tidak terlihat di sheet Tampilan' });
    }
    await ctx.close();
  }
  console.log(JSON.stringify({ ok: failures.length === 0, doorCount, failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

