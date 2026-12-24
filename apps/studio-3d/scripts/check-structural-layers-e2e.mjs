import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..', '..');
const port = 4176;
const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' });
const playwright = await import(pathToFileURL(path.join(root, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs')).href);
const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1000 } });
  await page.goto(`http://127.0.0.1:${port}/?bridge=1&e2e-structural-layers=1`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Arsitek Pro/i }).first().waitFor();
  await page.waitForTimeout(1000);
  await page.waitForTimeout(700);
  const fixture = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.ensureStructuralFixture() ?? false);
  if (!fixture) throw new Error('Structural fixture tidak tersedia');
  await page.waitForTimeout(500);
  await page.getByTestId('architecture-production-mode').click();
  await page.getByTestId('toggle-structural-foundation').click();
  await page.waitForTimeout(500);
  const on = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.structuralProbe());
  await page.getByTestId('toggle-structural-foundation').click();
  await page.waitForTimeout(250);
  const off = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.structuralProbe());
  const result = { ok: Boolean(on?.meshes?.some((mesh) => mesh.visible && mesh.minY < 0) && off?.meshes?.every((mesh) => !mesh.visible) && (off?.groundOpacity ?? 0) >= (on?.groundOpacity ?? 1)), fixture, on, off, pageErrors: [] };
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
