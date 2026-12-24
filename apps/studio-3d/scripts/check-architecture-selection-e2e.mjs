import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..', '..');
const port = 4197;
const base = `http://127.0.0.1:${port}`;
const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' });
let browser;
const pageErrors = [];

async function loadPlaywright() {
  try { return await import('playwright'); }
  catch { return await import(pathToFileURL(path.join(root, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs')).href); }
}

try {
  const { chromium } = await loadPlaywright();
  const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(25000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${base}/?bridge=1&e2e-architecture-selection=1`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Arsitek Pro/i }).waitFor();
  const canvas = page.locator('canvas').first();
  await canvas.waitFor();
  await page.waitForTimeout(1000);

  const setup = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.ensureTargets());
  await page.waitForTimeout(500);
  let targets = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.targets());
  if (!targets) throw new Error('Hook E2E arsitektur tidak aktif.');
  const targetResults = {};
  for (const name of ['wall', 'door', 'roof']) {
    const target = targets[name];
    if (!target) throw new Error(`Target ${name} tidak tersedia dari mesh nyata. Setup=${JSON.stringify(setup)} Targets=${JSON.stringify(targets)} Debug=${JSON.stringify(await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.debugTargets()))}`);
    await page.mouse.click(target.point.x, target.point.y);
    await page.waitForTimeout(120);
    const selected = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.selectedIds() ?? []);
    targetResults[name] = { expectedId: target.id, selectedIds: selected, point: target.point, pass: selected.length === 1 && selected[0] === target.id };
    if (!targetResults[name].pass) throw new Error(`Seleksi ${name} gagal: ${JSON.stringify(targetResults[name])}`);
  }

  const windowId = await page.evaluate(() => {
    const fixture = window.__FROYEK_SELECTION_E2E_FIXTURE__;
    return fixture?.windowId ?? null;
  });
  if (!windowId) throw new Error('Fixture window id tidak tersedia.');
  await page.evaluate((id) => window.__FROYEK_SELECTION_E2E__?.rotateToOpening(id), windowId);
  await page.waitForTimeout(180);
  targets = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.targets());
  const windowTarget = targets.window;
  if (!windowTarget) throw new Error(`Target window tidak tersedia setelah kamera diputar. Targets=${JSON.stringify(targets)}`);
  await page.mouse.click(windowTarget.point.x, windowTarget.point.y);
  await page.waitForTimeout(120);
  const windowSelected = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.selectedIds() ?? []);
  targetResults.window = { expectedId: windowTarget.id, selectedIds: windowSelected, point: windowTarget.point, pass: windowSelected.length === 1 && windowSelected[0] === windowTarget.id };
  if (!targetResults.window.pass) throw new Error(`Seleksi window gagal: ${JSON.stringify(targetResults.window)}`);

  await page.getByTestId('toggle-dollhouse').click();
  await page.getByTestId('toggle-front-walls').click();
  await page.waitForTimeout(300);
  targets = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.targets());
  for (const name of ['furniture', 'room']) {
    const target = targets[name];
    if (!target) throw new Error(`Target ${name} tidak tersedia setelah dollhouse/front-wall. Targets=${JSON.stringify(targets)}`);
    await page.mouse.click(target.point.x, target.point.y);
    await page.waitForTimeout(120);
    const selected = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.selectedIds() ?? []);
    targetResults[name] = { expectedId: target.id, selectedIds: selected, point: target.point, pass: selected.length === 1 && selected[0] === target.id };
    if (!targetResults[name].pass) throw new Error(`Seleksi ${name} gagal: ${JSON.stringify(targetResults[name])}`);
  }

  const furniture = targets.furniture;
  const before = await page.evaluate((id) => window.__FROYEK_SELECTION_E2E__?.furniturePosition(id), furniture.id);
  await page.keyboard.press('m');
  await page.mouse.move(furniture.point.x, furniture.point.y);
  await page.mouse.down();
  await page.mouse.move(furniture.point.x + 70, furniture.point.y + 35, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const after = await page.evaluate((id) => window.__FROYEK_SELECTION_E2E__?.furniturePosition(id), furniture.id);
  const dragChanged = before && after && (before.xM !== after.xM || before.zM !== after.zM);
  if (!dragChanged) throw new Error(`Drag furnitur tidak mengubah posisi: ${JSON.stringify({ before, after })}`);
  await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.undo());
  await page.waitForTimeout(180);
  const undone = await page.evaluate((id) => window.__FROYEK_SELECTION_E2E__?.furniturePosition(id), furniture.id);
  const undoRestored = JSON.stringify(undone) === JSON.stringify(before);
  if (!undoRestored) throw new Error(`Undo tidak mengembalikan posisi furnitur: ${JSON.stringify({ before, undone })}`);

  await page.getByRole('button', { name: /Kabinet & Perabot/i }).click();
  const originalHouseName = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.houseName() ?? null);
  await page.getByRole('button', { name: /Buat Kitchen Set Baru/i }).click();
  const wizard = page.locator('[data-tour="wizard-modal"]');
  await wizard.waitFor({ state: 'visible' });
  const wizardOpened = await wizard.isVisible();
  const houseName = originalHouseName;
  await page.waitForFunction(async (expectedName) => {
    const databases = await indexedDB.databases();
    for (const dbInfo of databases.filter((item) => item.name?.endsWith('_3d_db'))) {
      if (!dbInfo.name) continue;
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(dbInfo.name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const rows = await new Promise((resolve, reject) => {
        const request = database.transaction('houseScenes', 'readonly').objectStore('houseScenes').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (rows.some((row) => row.id !== 'draft' && row.name === expectedName && row.scene?.meta?.projectName === expectedName)) return true;
    }
    return false;
  }, houseName);
  const preservedHouse = await page.evaluate(async (expectedName) => {
    const databases = await indexedDB.databases();
    for (const dbInfo of databases.filter((item) => item.name?.endsWith('_3d_db'))) {
      if (!dbInfo.name) continue;
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(dbInfo.name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const rows = await new Promise((resolve, reject) => {
        const request = database.transaction('houseScenes', 'readonly').objectStore('houseScenes').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const row = rows.find((item) => item.id !== 'draft' && item.name === expectedName && item.scene?.meta?.projectName === expectedName);
      if (row) return { id: row.id, name: row.name, projectId: row.scene.meta.projectId, sceneProjectName: row.scene.meta.projectName, matchesId: row.id === row.scene.meta.projectId };
    }
    return null;
  }, houseName);
  if (!wizardOpened) throw new Error('Buat Kitchen Set Baru tidak membuka wizard.');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const afterReload = await page.evaluate(() => ({
    houseName: window.__FROYEK_SELECTION_E2E__?.houseName() ?? null,
    kitchenWizardVisible: Boolean(document.querySelector('[data-tour="wizard-modal"]')),
    bodyText: document.body.innerText.slice(0, 180),
  }));

  const report = {
    ok: pageErrors.length === 0,
    objects: targetResults,
    setup,
    dragFurniture: { before, after, changed: Boolean(dragChanged), undo: undone, restored: undoRestored },
    newKitchen: { wizardOpened, preservedHouse, afterReload },
    pageErrors,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error), pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
