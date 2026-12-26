import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..', '..');
const port = 4177;
const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' });
const playwright = await import(pathToFileURL(path.join(root, 'modul-rab-arena', 'node_modules', 'playwright', 'index.mjs')).href);
const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
const pageErrors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1000 } });
  page.on('pageerror', (error) => pageErrors.push(String(error?.message ?? error)));
  await page.goto(`http://127.0.0.1:${port}/?bridge=1&e2e-structural-layers=1`, { waitUntil: 'networkidle' });
  await page.getByTestId('architecture-production-mode').waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
  const fixture = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.ensureStructuralFixture() ?? false);
  const mepFixture = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.ensureMepFixture() ?? false);
  await page.waitForTimeout(400);
  await page.getByTestId('architecture-production-mode').click();
  await page.waitForTimeout(300);
  const toggles = ['toggle-structural-foundation', 'toggle-structural-rebar', 'toggle-structural-trusses', 'toggle-mep-layer', 'toggle-exposed-brick'];
  const clicked = [];
  for (const testId of toggles) {
    const locator = page.getByTestId(testId);
    if (await locator.count()) { await locator.click(); clicked.push(testId); await page.waitForTimeout(180); }
  }
  const engineering = await page.evaluate(() => ({
    mep: window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.mepProbe?.(),
    structural: window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.structuralProbe?.(),
    brick: window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.brickProbe?.(),
  }));
  const realEngineering = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.realEngineeringProbe?.());
  const missingStructural = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.missingStructuralProbe?.());
  const baselineHouse = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.explodeDiagnostics?.());
  const houseSlider = page.getByLabel('Urai Per Lantai');
  await houseSlider.fill('800');
  await page.waitForTimeout(300);
  const explodedHouse = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.explodeDiagnostics?.());
  const movedHouse = explodedHouse?.groups?.filter((group) => group.kind === 'level' || group.kind === 'roof').map((group) => {
    const base = baselineHouse?.groups?.find((candidate) => candidate.id === group.id);
    return { id: group.id, dx: group.x - base.x, dy: group.y - base.y, dz: group.z - base.z };
  }) ?? [];
  await page.getByTestId('reassemble-explode').click();
  await page.waitForTimeout(250);
  const restoredHouse = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.explodeDiagnostics?.());
  const houseRestored = baselineHouse?.groups?.every((base) => {
    const current = restoredHouse?.groups?.find((candidate) => candidate.id === base.id);
    return current && Math.hypot(current.x - base.x, current.y - base.y, current.z - base.z) <= 1;
  }) ?? false;
  const houseYOnly = movedHouse.length > 0 && movedHouse.some((move) => Math.abs(move.dy) > 1) && movedHouse.every((move) => Math.abs(move.dx) <= 1 && Math.abs(move.dz) <= 1);
  const beforePhotoDiagnostic = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.capturePresentation?.());
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('download-presentation-photo').click();
  const download = await downloadPromise;
  const downloadedPath = await download.path();
  const png = await page.evaluate(async (dataUrl) => {
    const image = new Image(); image.src = dataUrl; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let min = 255; let max = 0; let nonEmpty = 0;
    for (let i = 0; i < pixels.length; i += 4) { const value = pixels[i] + pixels[i + 1] + pixels[i + 2]; min = Math.min(min, value); max = Math.max(max, value); if (value > 8) nonEmpty += 1; }
    return { width: image.width, height: image.height, min, max, variation: max - min, nonEmpty };
  }, beforePhotoDiagnostic?.dataUrl);
  const interiorSlider = page.getByTestId('cabinet-explode-slider');
  if (await interiorSlider.count()) { await interiorSlider.fill('500'); await page.waitForTimeout(250); }
  const cabinetExploded = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.explodeDiagnostics?.());
  if (await page.getByTestId('reassemble-explode').count()) await page.getByTestId('reassemble-explode').click();
  const cameraButtons = ['front', 'left', 'right', 'top', 'reset'];
  for (const preset of cameraButtons) await page.getByTestId(`camera-preset-${preset}`).click();
  const beforePhoto = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cameraPhotoProbe?.());
  await page.getByTestId('download-presentation-photo').click();
  await page.waitForTimeout(250);
  const afterPhoto = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cameraPhotoProbe?.());
  const engineeringCounts = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.engineeringDiagnostics?.());
  const cabinetFixture = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.ensureCabinetExplodeFixture?.());
  await page.waitForTimeout(500);
  const cabinetBaseline = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cabinetExplodeDiagnostics?.());
  const cabinetSlider = page.getByTestId('cabinet-explode-slider');
  if (await cabinetSlider.count()) await cabinetSlider.fill('500');
  await page.waitForTimeout(300);
  const cabinetAfter = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cabinetExplodeDiagnostics?.());
  const cabinetUnits = cabinetAfter?.units ?? [];
  const cabinetVectors = cabinetUnits.map((unit) => {
    const base = cabinetBaseline?.units?.find((candidate) => candidate.id === unit.id);
    const doorBase = base?.doors?.[0]; const doorAfter = unit.doors?.[0];
    const handleBase = base?.handles?.[0]; const handleAfter = unit.handles?.[0];
    return { id: unit.id, rotationY: unit.rotationY, door: doorBase && doorAfter ? { dx: doorAfter.x - doorBase.x, dy: doorAfter.y - doorBase.y, dz: doorAfter.z - doorBase.z } : null, handle: handleBase && handleAfter ? { dx: handleAfter.x - handleBase.x, dy: handleAfter.y - handleBase.y, dz: handleAfter.z - handleBase.z } : null };
  });
  const cabinetSelectedOnly = cabinetVectors.find((vector) => vector.id === cabinetFixture?.first);
  const cabinetOther = cabinetVectors.find((vector) => vector.id === cabinetFixture?.second);
  const cabinetReassemble = page.getByTestId('reassemble-explode');
  if (await cabinetReassemble.count()) await cabinetReassemble.click();
  await page.waitForTimeout(200);
  const cabinetRestored = await page.evaluate(() => window.__FROYEK_SELECTION_E2E__?.cabinetExplodeDiagnostics?.() ?? window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cabinetExplodeDiagnostics?.());
  await page.evaluate((id) => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.selectCabinetForExplode?.(id), cabinetFixture?.second);
  await page.getByTestId('cabinet-explode-slider').fill('500');
  await page.waitForTimeout(250);
  const secondCabinetAfter = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cabinetExplodeDiagnostics?.());
  const secondBase = cabinetBaseline?.units?.find((candidate) => candidate.id === cabinetFixture?.second);
  const secondAfter = secondCabinetAfter?.units?.find((candidate) => candidate.id === cabinetFixture?.second);
  const secondDoorVector = secondBase?.doors?.[0] && secondAfter?.doors?.[0] ? { dx: secondAfter.doors[0].x - secondBase.doors[0].x, dy: secondAfter.doors[0].y - secondBase.doors[0].y, dz: secondAfter.doors[0].z - secondBase.doors[0].z } : null;
  const secondHandleVector = secondBase?.handles?.[0] && secondAfter?.handles?.[0] ? { dx: secondAfter.handles[0].x - secondBase.handles[0].x, dy: secondAfter.handles[0].y - secondBase.handles[0].y, dz: secondAfter.handles[0].z - secondBase.handles[0].z } : null;
  const resetChecks = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.cabinetExplodeResetChecks?.());
  const accountingBalanced = Object.values(engineering.mep?.accounting ?? {}).every((entry) => entry.graph === entry.drawn + entry.skipped);
  const otherUnmoved = Boolean(cabinetOther && cabinetOther.door && cabinetOther.handle && Math.hypot(cabinetOther.door.dx, cabinetOther.door.dy, cabinetOther.door.dz) <= 1e-9 && Math.hypot(cabinetOther.handle.dx, cabinetOther.handle.dy, cabinetOther.handle.dz) <= 1e-9);
  const cabinetVectorPass = Boolean(cabinetSelectedOnly?.door && cabinetSelectedOnly.handle && otherUnmoved && Math.hypot(cabinetSelectedOnly.door.dx - cabinetSelectedOnly.handle.dx, cabinetSelectedOnly.door.dy - cabinetSelectedOnly.handle.dy, cabinetSelectedOnly.door.dz - cabinetSelectedOnly.handle.dz) <= 1 && secondDoorVector && secondHandleVector && Math.hypot(secondDoorVector.dx - secondHandleVector.dx, secondDoorVector.dy - secondHandleVector.dy, secondDoorVector.dz - secondHandleVector.dz) <= 1 && Math.hypot(secondDoorVector.dx, secondDoorVector.dy, secondDoorVector.dz) > 0);
  const cabinetRotations = cabinetVectors.map((vector) => vector.rotationY).filter((value) => Number.isFinite(value));
  const cabinetRotationCoverage = cabinetRotations.some((value) => Math.abs(value) <= 0.01) && cabinetRotations.some((value) => Math.abs(Math.abs(value) - Math.PI / 2) <= 0.01);
  const result = { ok: pageErrors.length === 0 && fixture && mepFixture && clicked.length === toggles.length && realEngineering?.diagnostics?.mep?.meshCount > 0 && accountingBalanced && missingStructural?.structuralToggleCount === 0 && /belum tersedia/i.test(missingStructural?.text ?? '') && houseRestored && houseYOnly && png?.width > 0 && png?.height > 0 && png.variation > 0 && png.nonEmpty > 0 && Boolean(downloadedPath) && cabinetVectorPass && cabinetRotationCoverage && resetChecks?.afterMove === 0 && resetChecks?.afterAdd === 0 && resetChecks?.afterMode === 0, fixture, mepFixture, clicked, accountingBalanced, engineering, realEngineering, missingStructural, engineeringCounts, house: { baseline: baselineHouse, exploded: explodedHouse, moved: movedHouse, restored: houseRestored, yOnly: houseYOnly }, cabinet: { fixture: cabinetFixture, baseline: cabinetBaseline, after: cabinetAfter, vectors: cabinetVectors, rotations: cabinetRotations, rotationCoverage: cabinetRotationCoverage, secondDoorVector, secondHandleVector, restored: cabinetRestored, resetChecks, vectorPass: cabinetVectorPass }, png, downloadedPath, cameraButtons, beforePhoto, afterPhoto, pageErrors };
  console.log(JSON.stringify(result, (key, value) => key === 'parent' || key === 'children' ? undefined : value, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error), pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
