#!/usr/bin/env node
// Pre-render hero 3D (Three.js) menjadi urutan frame WebP, lalu bangun halaman
// landing statis yang men-scrub frame tersebut mengikuti scroll (tanpa Three.js).
//
// Pemakaian:
//   node scripts/hero-prerender/prerender.mjs            # render frame + bangun halaman
//   node scripts/hero-prerender/prerender.mjs --page     # hanya bangun halaman (pakai frame yang ada)
//   node scripts/hero-prerender/prerender.mjs --frames   # hanya render frame
//   node scripts/hero-prerender/prerender.mjs --frames --only=desktop
//   HERO_RESUME=1 node scripts/hero-prerender/prerender.mjs --frames --only=mobile  # lanjutkan frame yang belum ada

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOOLING_DIR = path.join(ROOT, 'scripts/hero-prerender');
const SRC_HTML = path.join(TOOLING_DIR, 'source/hero-source.html');
const OUT_HTML = path.join(TOOLING_DIR, 'hero-prerender.html');
const FRAMES_DIR = path.join(TOOLING_DIR, 'hero-frames');
const THREE_MIN = path.join(ROOT, 'apps/studio-3d/node_modules/three/build/three.min.js');
const SCRUB_JS = path.join(ROOT, 'scripts/hero-prerender/hero-scrub.js');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const SETS = {
  desktop: { width: 1280, height: 720, dpr: 1, frames: 90 },
  mobile: { width: 390, height: 844, dpr: 2, frames: 54 },
};

const args = process.argv.slice(2);
const doFrames = !args.includes('--page');
const doPage = !args.includes('--page') || args.includes('--page');
const onlyArg = args.find((a) => a.startsWith('--only='));
const onlySet = onlyArg ? onlyArg.split('=')[1] : null;

function buildRenderPage(source) {
  let html = source;
  const must = (fn, label) => {
    const out = fn(html);
    if (out === html) throw new Error('Transform gagal: ' + label);
    html = out;
  };
  must((h) => h.replace('<script src="https://cdn.tailwindcss.com"></script>', ''), 'hapus tailwind CDN');
  must(
    (h) => h.replace(
      '<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>',
      '<script src="/three.min.js"></script>'
    ),
    'ganti three CDN'
  );
  must(
    (h) => h.replace(
      "antialias: true,\n        alpha: true,",
      "antialias: true,\n        alpha: true,\n        preserveDrawingBuffer: true,"
    ),
    'preserveDrawingBuffer'
  );
  must(
    (h) => h.replace(
      '      draw2DBlueprintScreen(0, 0);\n      update5StageChoreography(0, 0);\n      animate();',
      `      window.__heroRender = function (p) {
        targetScrollP = p;
        curScrollP = p;
        update5StageChoreography(p, 0);
        renderer.render(scene, camera);
        return webglCanvas.toDataURL('image/webp', 0.86);
      };
      window.__heroReady = true;
      draw2DBlueprintScreen(0, 0);
      update5StageChoreography(0, 0);
      animate();`
    ),
    'hook __heroRender'
  );
  must(
    (h) => h.replace(
      '</head>',
      `<style>
  html, body { margin: 0; padding: 0; }
  #hero { height: 920vh; width: 100%; }
  #heroStickyStage { position: sticky; top: 0; height: 100vh; width: 100%; overflow: hidden; }
  #webglStageCanvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1; }
  #heroStickyStage > *:not(#webglStageCanvas) { display: none !important; }
</style>
</head>`
    ),
    'style layout'
  );
  must((h) => h.replace('</body>', '  <script src="/capture.js"></script>\n</body>'), 'capture.js');
  return html;
}

function buildCaptureScript(setName, frameCount, existingFrames = []) {
  return `(async () => {
  const SET = ${JSON.stringify(setName)};
  const N = ${frameCount};
  const SKIP = new Set(${JSON.stringify(existingFrames)});
  const post = (u, body) => fetch(u, { method: 'POST', body });
  window.addEventListener('error', e => post('/log', 'JS error: ' + e.message + ' @' + e.lineno + ':' + e.colno));
  window.addEventListener('unhandledrejection', e => post('/log', 'Rejection: ' + e.reason));
  try {
    const t0 = Date.now();
    post('/log', 'page loaded ' + SET + ' hasThree=' + (typeof THREE));
    while (!window.__heroReady) {
      if (Date.now() - t0 > 20000) throw new Error('__heroReady tidak muncul dalam 20s');
      await new Promise(r => setTimeout(r, 50));
    }
    await new Promise(r => setTimeout(r, 2500));
    post('/log', 'ready ' + SET + ' in ' + (Date.now() - t0) + 'ms');
    for (let i = 0; i < N; i++) {
      if (SKIP.has(i)) {
        if (i % 10 === 0) post('/log', SET + ' frame ' + i + '/' + N + ' (sudah ada)');
        continue;
      }
      const p = N === 1 ? 0 : i / (N - 1);
      const url = window.__heroRender(p);
      if (!url || url.indexOf('data:image') !== 0) throw new Error('toDataURL gagal di frame ' + i);
      await post('/frame?set=' + SET + '&name=' + String(i).padStart(3, '0'), url);
      if (i % 10 === 0) post('/log', SET + ' frame ' + i + '/' + N);
    }
    await post('/done?set=' + SET, String(Date.now() - t0));
  } catch (e) {
    await post('/error?set=' + SET, String((e && e.stack) || e));
  }
})();`;
}

function startServer(renderHtml, captureJs, framesDir, state) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (url.pathname === '/render.html') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          res.end(renderHtml);
        } else if (url.pathname === '/three.min.js') {
          res.writeHead(200, { 'content-type': 'application/javascript' });
          res.end(fs.readFileSync(THREE_MIN));
        } else if (url.pathname === '/capture.js') {
          res.writeHead(200, { 'content-type': 'application/javascript' });
          res.end(captureJs);
        } else if (url.pathname === '/frame' && req.method === 'POST') {
          const setName = url.searchParams.get('set');
          const name = url.searchParams.get('name');
          const dir = path.join(framesDir, setName);
          fs.mkdirSync(dir, { recursive: true });
          const b64 = body.replace(/^data:image\/\w+;base64,/, '');
          fs.writeFileSync(path.join(dir, name + '.webp'), Buffer.from(b64, 'base64'));
          res.writeHead(204);
          res.end();
        } else if (url.pathname === '/log' && req.method === 'POST') {
          state.logs.push(body);
          console.log('  [render]', body);
          res.writeHead(204);
          res.end();
        } else if (url.pathname === '/done' && req.method === 'POST') {
          state.done = true;
          state.elapsed = body;
          res.writeHead(204);
          res.end();
        } else if (url.pathname === '/error' && req.method === 'POST') {
          state.error = body;
          res.writeHead(204);
          res.end();
        } else {
          res.writeHead(404);
          res.end('not found');
        }
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function renderSet(setName, renderHtml, framesDir) {
  const cfg = SETS[setName];
  const setDir = path.join(framesDir, setName);
  let existingFrames = [];
  if (process.env.HERO_RESUME === '1' && fs.existsSync(setDir)) {
    existingFrames = fs.readdirSync(setDir)
      .map((f) => { const m = /^(\d{3})\.webp$/.exec(f); return m ? Number(m[1]) : -1; })
      .filter((n) => n >= 0 && n < cfg.frames);
  }
  const captureJs = buildCaptureScript(setName, cfg.frames, existingFrames);
  const state = { done: false, error: null, logs: [], elapsed: null };
  const server = await startServer(renderHtml, captureJs, framesDir, state);
  const port = server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--use-mock-keychain',
    '--password-store=basic',
    `--window-size=${cfg.width},${cfg.height}`,
    `--force-device-scale-factor=${cfg.dpr}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    `--user-data-dir=${profile}`,
    `http://127.0.0.1:${port}/render.html`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let chromeErr = '';
  let chromeExited = null;
  chrome.stderr.on('data', (d) => { chromeErr += d.toString(); });
  chrome.on('exit', (code, signal) => { chromeExited = 'chrome exit ' + code + ' ' + signal; });
  const timeoutMs = Number(process.env.HERO_TIMEOUT_MS || 15 * 60 * 1000);
  const startedAt = Date.now();
  console.log(`Render ${setName}: ${cfg.frames} frame @ ${cfg.width}x${cfg.height} dpr ${cfg.dpr}`);
  while (!state.done && !state.error) {
    if (Date.now() - startedAt > timeoutMs) { state.error = 'timeout ' + timeoutMs + 'ms'; break; }
    if (chromeExited) { state.error = chromeExited; break; }
    await new Promise((r) => setTimeout(r, 500));
  }
  chrome.kill('SIGKILL');
  server.close();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  if (state.error) {
    console.error(`GAGAL ${setName}:`, state.error);
    console.error('chrome stderr tail:', chromeErr.split('\n').slice(-6).join('\n'));
    throw new Error('Render ' + setName + ' gagal');
  }
  console.log(`Selesai ${setName} dalam ${(Number(state.elapsed) / 1000).toFixed(1)} detik`);
}

function buildFinalPage(source) {
  let html = source;
  const styles = `
    #heroFrameImg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      z-index: 1;
      pointer-events: none;
      user-select: none;
    }
  </style>`;
  const firstStyleEnd = html.indexOf('</style>');
  if (firstStyleEnd < 0) throw new Error('style block tidak ditemukan');
  html = html.slice(0, firstStyleEnd) + styles + html.slice(firstStyleEnd + '</style>'.length);

  const canvasTag = '<canvas id="webglStageCanvas" aria-label="Visualisasi 3D interaktif dari perintah, denah 8x15m, model 3D, render realistis, hingga RAB"></canvas>';
  if (!html.includes(canvasTag)) throw new Error('canvas hero tidak ditemukan');
  html = html.replace(
    canvasTag,
    '<img id="heroFrameImg" alt="Animasi konsep rumah froyek: perintah, denah 8x15 m, model 3D, render realistis, hingga RAB" decoding="async" fetchpriority="high" />'
  );

  // Buang CDN three.js, tidak dipakai lagi.
  html = html.replace('<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>', '');

  // Ganti skrip inline 3D dengan skrip scrub frame.
  const openIdx = html.indexOf('<script>', html.indexOf('<section id="hero"'));
  const closeIdx = html.lastIndexOf('</script>');
  if (openIdx < 0 || closeIdx < openIdx) throw new Error('script inline hero tidak ditemukan');
  const counts = Object.fromEntries(Object.entries(SETS).map(([k, v]) => [k, v.frames]));
  const scrub = fs.readFileSync(SCRUB_JS, 'utf8');
  html = html.slice(0, openIdx)
    + '<script>window.__HERO_FRAME_COUNT__ = ' + JSON.stringify(counts) + ';</script>\n  <script>\n'
    + scrub
    + '\n  </script>'
    + html.slice(closeIdx + '</script>'.length);
  return html;
}

if (!fs.existsSync(SRC_HTML)) {
  throw new Error(`Offline prerender input tidak ditemukan: ${path.relative(ROOT, SRC_HTML)}`);
}

const source = fs.readFileSync(SRC_HTML, 'utf8');
fs.mkdirSync(FRAMES_DIR, { recursive: true });

if (doFrames) {
  const renderHtml = buildRenderPage(source);
  for (const setName of Object.keys(SETS)) {
    if (onlySet && onlySet !== setName) continue;
    // eslint-disable-next-line no-await-in-loop
    await renderSet(setName, renderHtml, FRAMES_DIR);
  }
}

if (doPage) {
  fs.mkdirSync(path.dirname(OUT_HTML), { recursive: true });
  fs.writeFileSync(OUT_HTML, buildFinalPage(source));
  console.log('Halaman ditulis:', path.relative(ROOT, OUT_HTML));
}
