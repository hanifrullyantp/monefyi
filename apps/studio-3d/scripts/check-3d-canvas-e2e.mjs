import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(STUDIO_DIR, '..', '..');
const STUDIO_DIST = path.join(STUDIO_DIR, 'dist');

const REMOTE_URL = process.env.STUDIO_3D_URL?.trim().replace(/\/+$/, '') || '';
const NO_BUILD = process.argv.includes('--no-build') || Boolean(REMOTE_URL);
const HOST_PORT = 4176;
const STUDIO_PORT = 4175;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const fallback = path.join(ROOT_DIR, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs');
    if (fs.existsSync(fallback)) {
      return await import(pathToFileURL(fallback).href);
    }
    throw new Error(`Playwright tidak ditemukan di apps/studio-3d maupun ${fallback}`);
  }
}

async function launchBrowserWithFallback(chromium) {
  const args = [
    '--no-sandbox',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=gl'] : []),
  ];
  const systemChromePaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
  ];
  if (typeof chromium.executablePath === 'function' && fs.existsSync(chromium.executablePath())) {
    try {
      return await chromium.launch({ args });
    } catch {
      // Lanjut fallback system Chrome (mis. macOS 12)
    }
  }
  const sysPath = systemChromePaths.find((p) => fs.existsSync(p));
  if (sysPath) {
    return await chromium.launch({ executablePath: sysPath, args });
  }
  return await chromium.launch({ channel: 'chrome', args });
}

function startStaticServer(rootDir, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      let filePath = path.join(rootDir, safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function startHostBridgeServer(port, studioBaseUrl, nonce, initialScene) {
  const expectedStudioOrigin = new URL(studioBaseUrl).origin;
  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8" /><title>Froyek Bridge Host E2E</title></head>
<body>
  <div id="status">ready</div>
  <script>
    const EXPECTED_ORIGIN = ${JSON.stringify(expectedStudioOrigin)};
    const NONCE = ${JSON.stringify(nonce)};
    const INITIAL_SCENE = ${JSON.stringify(initialScene)};
    const state = { readyCount: 0, ackCount: 0, saveCount: 0, savedScene: null, errors: [] };
    window.__BRIDGE_STATE__ = state;
    let studioWin = null;
    window.addEventListener('message', (ev) => {
      if (ev.origin !== EXPECTED_ORIGIN) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'FROYEK_3D_READY') {
        state.readyCount += 1;
        if (studioWin && !studioWin.closed) {
          studioWin.postMessage({
            type: 'FROYEK_3D_INIT',
            nonce: NONCE,
            sessionNonce: NONCE,
            projectId: 'e2e-host-proj',
            projectName: INITIAL_SCENE.meta.projectName,
            scene: INITIAL_SCENE,
            rabSnapshot: {
              totalRp: 550000000,
              directRp: 450000000,
              rapRp: 475000000,
              perM2Rp: 7850000,
              confidence: 'Sedang',
              completeness: 78,
              updatedAt: new Date().toISOString(),
            },
          }, EXPECTED_ORIGIN);
        }
      } else if (msg.type === 'FROYEK_3D_ACK') {
        state.ackCount += 1;
      } else if (msg.type === 'FROYEK_3D_SAVE') {
        state.saveCount += 1;
        state.savedScene = msg.scene;
      } else if (msg.type === 'FROYEK_3D_ERROR') {
        state.errors.push(msg);
      }
    });
    window.__OPEN_STUDIO__ = () => {
      const url = ${JSON.stringify(studioBaseUrl)} + '/?bridge=1&nonce=' + encodeURIComponent(NONCE) + '&hostOrigin=' + encodeURIComponent(window.location.origin);
      studioWin = window.open(url, '_blank');
      return url;
    };
  </script>
</body>
</html>`;
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function readDownloadBuffer(download, tmpDir) {
  const suggested = download.suggestedFilename();
  const target = path.join(tmpDir, suggested);
  await download.saveAs(target);
  return { filename: suggested, buffer: fs.readFileSync(target) };
}

async function run() {
  if (!NO_BUILD) {
    console.log('[canvas-e2e] building apps/studio-3d with VITE_STUDIO_BRAND=froyek...');
    execSync('VITE_STUDIO_BRAND=froyek npm run build', { cwd: STUDIO_DIR, stdio: 'inherit' });
  }

  let studioServer = null;
  let hostServer = null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'froyek-3d-e2e-'));
  const targetUrl = REMOTE_URL || `http://127.0.0.1:${STUDIO_PORT}`;

  if (!REMOTE_URL) {
    if (!fs.existsSync(path.join(STUDIO_DIST, 'index.html'))) {
      throw new Error(`Bundle apps/studio-3d belum ada: ${path.join(STUDIO_DIST, 'index.html')}`);
    }
    studioServer = await startStaticServer(STUDIO_DIST, STUDIO_PORT);
  }

  const { chromium } = await loadPlaywright();
  const browser = await launchBrowserWithFallback(chromium);

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    page.setDefaultTimeout(25000);

    const pageErrors = [];
    const authRequests = [];
    const trackRequests = (p) => {
      p.on('pageerror', (err) => pageErrors.push(err.message));
      p.on('request', (req) => {
        if (req.url().includes('/api/3d/auth') || req.url().includes('kitchen_users')) {
          authRequests.push(req.url());
        }
      });
    };
    trackRequests(page);

    // 1. Buka Studio 3D pada mode arsitek
    await page.goto(`${targetUrl}/?bridge=1&nonce=canvas-e2e-01`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    const title = await page.title();
    if (!/Froyek 3D Studio/i.test(title)) {
      throw new Error(`Title tidak sesuai: "${title}"`);
    }

    const startChatBackdrops = await page.locator('.modal-backdrop').count();
    if (startChatBackdrops > 0) {
      throw new Error(`Modal backdrop StartChat muncul saat ?bridge=1 (${startChatBackdrops})`);
    }

    // Shell tunggal: ?bridge=1 langsung membuka mode arsitek; pastikan topbar & segmen mode UI siap
    await page.getByRole('button', { name: /Arsitek Pro/i }).waitFor();
    await page.getByRole('button', { name: /Arsitek Pro/i }).click();

    const canvas = page.locator('canvas').first();
    await canvas.waitFor();
    const bbox = await canvas.boundingBox();
    if (!bbox || bbox.width < 200 || bbox.height < 200) {
      throw new Error(`Ukuran canvas WebGL tidak memadai: ${JSON.stringify(bbox)}`);
    }
    await page.waitForTimeout(900);

    // 2. Uji interaksi pointer draw_wall
    const dock = page.locator('[data-testid="unified-tool-dock"]');
    await dock.locator('button[aria-label="Ruang & Dinding"]').click();
    await page.getByRole('button', { name: /Sekat Dinding/i }).click();
    await page.mouse.click(bbox.x + bbox.width * 0.42, bbox.y + bbox.height * 0.52);
    await page.waitForTimeout(160);
    await page.mouse.click(bbox.x + bbox.width * 0.58, bbox.y + bbox.height * 0.56);
    await page.waitForFunction(() => /Dinding ditambahkan/i.test(document.body.innerText), null, { timeout: 10000 });
    await dock.locator('button[aria-label="Pilih"]').click();

    // 3. Uji interaksi sectionCut (Potongan)
    await page.getByRole('button', { name: /^Potongan$/i }).click();
    await page.getByRole('button', { name: /^Sumbu X$/i }).click();
    await page.waitForTimeout(120);
    await page.getByRole('button', { name: /^Denah \/ Horizontal$/i }).click();
    await page.locator('input[title="Geser bidang potongan"]').fill('2.5');
    await page.waitForFunction(() => /2\.5\s*m/.test(document.body.innerText), null, { timeout: 8000 });

    // 4. Uji Gambar Kerja 2D SVG
    await page.getByRole('button', { name: /Gambar Kerja 2D/i }).click();
    const bpImg = page.locator('img[alt*="Denah 2D"]').first();
    await bpImg.waitFor();
    const blueprint2dOk = await bpImg.evaluate((el) => el.complete && el.naturalWidth > 100);
    if (!blueprint2dOk) {
      throw new Error('Gambar Kerja 2D SVG gagal dirender.');
    }
    // Tutup modal Gambar Kerja 2D (tombol X di header modal)
    await page.locator('button').filter({ has: page.locator('svg.lucide-x') }).last().click();
    await page.waitForTimeout(200);

    // 5. Unduh .froyek3d.json dari starter scene untuk host bridge E2E, lalu uji Export glTF (.glb)
    await page.getByRole('button', { name: 'File', exact: true }).click();
    const [jsonDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.getByRole('button', { name: /Unduh file \.froyek3d\.json/i }).click(),
    ]);
    const jsonPayload = await readDownloadBuffer(jsonDl, tmpDir);
    const initialScene = JSON.parse(jsonPayload.buffer.toString('utf8'));
    if (initialScene.schemaVersion !== 'HouseSceneV1') {
      throw new Error(`Schema .froyek3d.json tidak valid: ${initialScene.schemaVersion}`);
    }

    await page.getByRole('button', { name: 'File', exact: true }).click();
    const [glbDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 25000 }),
      page.getByRole('button', { name: /Export glTF \(\.glb\)/i }).click(),
    ]);
    const glbFile = await readDownloadBuffer(glbDl, tmpDir);
    const magic = glbFile.buffer.subarray(0, 4).toString('utf8');
    if (!glbFile.filename.toLowerCase().endsWith('.glb') || glbFile.buffer.byteLength <= 1024 || magic !== 'glTF') {
      throw new Error(
        `Export .glb tidak valid: filename=${glbFile.filename}, bytes=${glbFile.buffer.byteLength}, magic=${magic}`,
      );
    }

    // 6. Uji Bridge 2 Arah (FROYEK_3D_READY -> INIT -> ACK -> + Lantai -> Simpan RAB -> FROYEK_3D_SAVE)
    const nonce2 = 'canvas-bridge-02';
    hostServer = await startHostBridgeServer(HOST_PORT, targetUrl, nonce2, initialScene);
    const hostPage = await context.newPage();
    hostPage.setDefaultTimeout(25000);
    await hostPage.goto(`http://127.0.0.1:${HOST_PORT}`, { waitUntil: 'domcontentloaded' });
    const [studioTab] = await Promise.all([
      context.waitForEvent('page'),
      hostPage.evaluate(() => window.__OPEN_STUDIO__()),
    ]);
    trackRequests(studioTab);
    await studioTab.waitForLoadState('domcontentloaded');

    await hostPage.waitForFunction(() => window.__BRIDGE_STATE__?.ackCount >= 1, null, { timeout: 20000 });
    await studioTab.getByRole('button', { name: /\+\s*Lantai|Lantai/i }).filter({ hasText: 'Lantai' }).last().click();
    await studioTab.waitForFunction(() => document.body.innerText.includes('Lt 3'), null, { timeout: 10000 });
    await studioTab.getByRole('button', { name: /Simpan RAB/i }).click();
    await hostPage.waitForFunction(() => window.__BRIDGE_STATE__?.saveCount >= 1, null, { timeout: 15000 });
    const bridgeState = await hostPage.evaluate(() => window.__BRIDGE_STATE__);

    if (
      !bridgeState.savedScene ||
      bridgeState.savedScene.levels.length <= initialScene.levels.length ||
      bridgeState.savedScene.meta.geometryHash === initialScene.meta.geometryHash ||
      bridgeState.errors.length > 0
    ) {
      throw new Error(`Bridge 2-arah gagal: ${JSON.stringify(bridgeState)}`);
    }

    if (authRequests.length > 0 || pageErrors.length > 0) {
      throw new Error(`Terdeteksi authRequests/pageErrors: ${JSON.stringify({ authRequests, pageErrors })}`);
    }

    const report = {
      ok: true,
      targetUrl,
      title,
      drawWall: 'Dinding ditambahkan',
      sectionCut: 'axis=x/y, offset=2.5m',
      blueprint2dOk,
      glbExport: {
        filename: glbFile.filename,
        bytes: glbFile.buffer.byteLength,
        magic,
      },
      liveBridge: {
        readyCount: bridgeState.readyCount,
        ackCount: bridgeState.ackCount,
        saveCount: bridgeState.saveCount,
        initialLevels: initialScene.levels.length,
        savedLevels: bridgeState.savedScene.levels.length,
        initialHash: initialScene.meta.geometryHash,
        savedHash: bridgeState.savedScene.meta.geometryHash,
      },
      authRequests,
      pageErrors,
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
    await Promise.all([
      studioServer ? new Promise((r) => studioServer.close(r)) : Promise.resolve(),
      hostServer ? new Promise((r) => hostServer.close(r)) : Promise.resolve(),
    ]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[check-3d-canvas-e2e] FAILED:', err);
  process.exit(1);
});

