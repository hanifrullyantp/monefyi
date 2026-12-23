import { execSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(STUDIO_DIR, '..', '..');
const STUDIO_DIST = path.join(STUDIO_DIR, 'dist');
const NO_BUILD = process.argv.includes('--no-build');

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
      return await chromium.launch({ headless: true, args });
    } catch {
      // Fallback ke Google Chrome sistem
    }
  }
  const sysPath = systemChromePaths.find((p) => fs.existsSync(p));
  if (sysPath) {
    return await chromium.launch({ headless: true, executablePath: sysPath, args });
  }
  return await chromium.launch({ headless: true, channel: 'chrome', args });
}

function pkceS256(verifier) {
  return createHash('sha256')
    .update(verifier, 'ascii')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function main() {
  if (!NO_BUILD || !fs.existsSync(path.join(STUDIO_DIST, 'index.html'))) {
    execSync('npm run build', { cwd: STUDIO_DIR, stdio: 'inherit', env: { ...process.env, VITE_STUDIO_BRAND: 'froyek' } });
  }

  // Kompilasi handler serverless api/mcp.ts & api/oauth.ts persis seperti bundler Vercel Node
  const cacheBase = path.join(STUDIO_DIR, 'node_modules', '.cache');
  fs.mkdirSync(cacheBase, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'froyek-mcp-e2e-'));
  const bundleEntry = path.join(tmpDir, 'entry.ts');
  const bundleOut = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(
    bundleEntry,
    `export { default as mcpHandler } from ${JSON.stringify(path.join(STUDIO_DIR, 'api/mcp.ts'))};\n` +
      `export { default as oauthHandler } from ${JSON.stringify(path.join(STUDIO_DIR, 'api/oauth.ts'))};\n` +
      `export { default as designsHandler } from ${JSON.stringify(path.join(STUDIO_DIR, 'api/designs.ts'))};\n` +
      `export { MCP_EXAMPLE_DESIGNS } from ${JSON.stringify(path.join(STUDIO_DIR, 'src/mcp/designSchema.ts'))};\n`,
  );

  await esbuild.build({
    entryPoints: [bundleEntry],
    outfile: bundleOut,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
  });

  process.env.MCP_ALLOW_DEV_LOGIN = '1';
  const { mcpHandler, oauthHandler, designsHandler, MCP_EXAMPLE_DESIGNS } = await import(pathToFileURL(bundleOut).href);

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];

    if (pathname === '/mcp') {
      void mcpHandler(req, res);
      return;
    }
    if (pathname.startsWith('/.well-known/oauth-') || pathname === '/api/oauth') {
      void oauthHandler(req, res);
      return;
    }
    if (pathname === '/api/designs') {
      void designsHandler(req, res);
      return;
    }

    let filePath = path.join(STUDIO_DIST, pathname === '/' ? 'index.html' : pathname);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(STUDIO_DIST, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  let browser = null;
  try {
    // 1. OAuth 2.1 Discovery + Dynamic Client Registration + PKCE S256
    const asm = await (await fetch(`${baseUrl}/.well-known/oauth-authorization-server`)).json();
    const redirectUri = 'http://127.0.0.1:59876/oauth/cb';
    const reg = await (
      await fetch(asm.registration_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_name: 'Froyek MCP E2E Client', redirect_uris: [redirectUri] }),
      })
    ).json();

    const verifier = randomBytes(32).toString('base64url');
    const challenge = pkceS256(verifier);
    const authRes = await fetch(
      `${asm.authorization_endpoint}&response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256&state=e2e_ok&dev_user_id=arsitek_e2e`,
      { redirect: 'manual' },
    );
    const code = new URL(authRes.headers.get('location')).searchParams.get('code');
    const tok = await (
      await fetch(asm.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: reg.client_id,
          code_verifier: verifier,
        }),
      })
    ).json();

    if (!tok.access_token) throw new Error(`Gagal memperoleh access_token OAuth 2.1: ${JSON.stringify(tok)}`);

    // 2. Klien MCP Streamable HTTP: schema -> validate (gagal -> koreksi) -> create -> update -> get -> list
    const mcpTransport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${tok.access_token}` } },
    });
    const mcpClient = new Client({ name: 'froyek-e2e-ai-client', version: '1.0.0' });
    await mcpClient.connect(mcpTransport);

    const tools = await mcpClient.listTools();
    const requiredTools = [
      'get_capabilities',
      'get_design_schema',
      'validate_design',
      'create_design',
      'update_design',
      'get_design',
      'list_designs',
      'parse_froyek_dsl',
      'compile_froyek_scene_v2',
      'inspect_scene_diagnostics',
      'generate_working_drawing',
      'get_furniture_schema',
      'validate_froyek_furniture',
      'build_studio_link',
    ];
    const toolNames = tools.tools.map((t) => t.name);
    const missingTools = requiredTools.filter((name) => !toolNames.includes(name));
    if (missingTools.length > 0) {
      throw new Error(`MCP tools belum terdaftar: ${missingTools.join(', ')} (ditemukan ${toolNames.length} tool)`);
    }

    await mcpClient.callTool({ name: 'get_design_schema', arguments: { includeAllExamples: true } });

    const broken = structuredClone(MCP_EXAMPLE_DESIGNS[0].json);
    broken.rooms[4].polygon = [
      { x: 1.7, z: 7.0 },
      { x: 3.6, z: 7.0 },
      { x: 3.6, z: 8.0 },
      { x: 1.7, z: 8.0 },
    ];
    const brokenCheck = JSON.parse(
      (await mcpClient.callTool({ name: 'validate_design', arguments: { design: broken } })).content[0].text,
    );
    if (brokenCheck.valid || !brokenCheck.errors[0]?.message?.includes('0,50 m²')) {
      throw new Error('Validator gagal menangkap overlap 0,50 m² secara spesifik');
    }

    const fixedDesign = structuredClone(MCP_EXAMPLE_DESIGNS[1].json);
    const created = JSON.parse(
      (await mcpClient.callTool({ name: 'create_design', arguments: { design: fixedDesign } })).content[0].text,
    );
    if (!created.ok || !created.viewerUrl) {
      throw new Error(`create_design gagal: ${JSON.stringify(created)}`);
    }

    const updatedInput = structuredClone(MCP_EXAMPLE_DESIGNS[2].json);
    updatedInput.meta.projectName = 'Rumah Hook Atap Sandar via MCP';
    const updated = JSON.parse(
      (
        await mcpClient.callTool({
          name: 'update_design',
          arguments: { designId: created.designId, design: updatedInput },
        })
      ).content[0].text,
    );
    if (!updated.ok || updated.revision !== 2) {
      throw new Error(`update_design gagal: ${JSON.stringify(updated)}`);
    }

    const listed = JSON.parse(
      (await mcpClient.callTool({ name: 'list_designs', arguments: {} })).content[0].text,
    );
    if (listed.count !== 1) {
      throw new Error(`list_designs count salah: ${listed.count}`);
    }
    await mcpClient.close();

    // 3. Cek apakah MCP Inspector CLI tersedia secara lokal (tanpa mengunduh paket asing diam-diam)
    let inspectorCliTested = false;
    try {
      execSync(
        `npx --no-install @modelcontextprotocol/inspector --cli "${baseUrl}/mcp" --transport http --header "Authorization: Bearer ${tok.access_token}" --method tools/list`,
        { cwd: STUDIO_DIR, stdio: 'pipe', timeout: 8000 },
      );
      inspectorCliTested = true;
    } catch {
      inspectorCliTested = false;
    }

    // 4. Buka viewerUrl hasil MCP langsung di Playwright Chromium & verifikasi kanvas WebGL 3D merender bangunan
    const { chromium } = await loadPlaywright();
    browser = await launchBrowserWithFallback(chromium);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto(updated.viewerUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('canvas', { timeout: 15000 });
    await page.waitForTimeout(1200);

    const canvasAudit = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      if (!c) return { hasCanvas: false, width: 0, height: 0, bodyText: '' };
      return {
        hasCanvas: true,
        width: c.width,
        height: c.height,
        bodyText: document.body.innerText.slice(0, 2000),
      };
    });

    if (!canvasAudit.hasCanvas || canvasAudit.width < 600 || canvasAudit.height < 400) {
      throw new Error(`Kanvas 3D gagal terbuka dari viewerUrl MCP: ${JSON.stringify(canvasAudit)}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Page error saat membuka viewerUrl MCP: ${pageErrors.join('; ')}`);
    }

    // Uji fallback JSON dari UI saat ini (tool dock → Impor JSON (AI)).
    await page.goto(`${baseUrl}/?bridge=1&nonce=mcp-e2e-import`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Kabinet & Perabot' }).click();
    await page.getByRole('button', { name: 'Impor JSON (AI)' }).click();
    await page.getByRole('button', { name: 'Contoh Rumah' }).click();
    await page.click('text=Validasi JSON');
    await page.waitForSelector('text=Peringatan & Catatan Mesin', { timeout: 5000 });
    const modalWarnText = (await page.locator('li').allTextContents()).join(' ');
    if (!modalWarnText.includes('65%') || !modalWarnText.includes('60%')) {
      throw new Error(`Peringatan KDB non-default tidak terlihat di ImportJsonModal: ${modalWarnText}`);
    }
    await page.click('text=Bangun & Buka di Studio 3D');
    await page.waitForTimeout(700);
    const inspectorWarnText = await page.textContent('[data-testid="inspector-site-warnings"]');
    if (!inspectorWarnText || !inspectorWarnText.includes('65%')) {
      throw new Error(`Peringatan KDB non-default tidak terlihat di ArchInspectorPanel: ${inspectorWarnText}`);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          transport: 'Streamable HTTP',
          oauth21PkceS256: true,
          toolsVerified: tools.tools.map((t) => t.name),
          selfCorrectionVerified: true,
          designId: updated.designId,
          revision: updated.revision,
          viewerCanvas: { width: canvasAudit.width, height: canvasAudit.height },
          importJsonFallbackVerified: true,
          inspectorCliCachedLocally: inspectorCliTested,
          pageErrors: pageErrors.length,
        },
        null,
        2,
      ),
    );
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('MCP_E2E_FAILED:', err);
  process.exit(1);
});
