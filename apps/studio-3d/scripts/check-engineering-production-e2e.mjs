import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(dir, '..', '..');
const modulDir = path.join(root, 'modul-rab-arena');
const scenePath = path.join(os.tmpdir(), `froyek-rumah-keluarga-sari-${process.pid}.scene.json`);
const generatorPath = path.join(os.tmpdir(), `froyek-generate-house-scene-${process.pid}.ts`);
const port = 4177;
const layerIds = [
  ['foundation', 'toggle-structural-foundation'],
  ['concrete', 'toggle-structural-concrete'],
  ['rebar', 'toggle-structural-rebar'],
  ['trusses', 'toggle-structural-trusses'],
  ['mep', 'toggle-mep-layer'],
];
const settleRender = async (page) => page.waitForTimeout(700);
const captureCanvasPixels = async (page) => {
  const png = await page.locator('canvas').screenshot();
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  }, png.toString('base64'));
};

function runSceneGenerator() {
  const source = `
import fs from 'node:fs';
import { SEED_PROJECTS } from ${JSON.stringify(path.join(modulDir, 'src/data/seed.ts'))};
import { projectToHouseScene } from ${JSON.stringify(path.join(modulDir, 'src/integration/houseScene.ts'))};

const project = SEED_PROJECTS.find((candidate) => candidate.name === 'Rumah Keluarga Sari');
if (!project) throw new Error('SEED_PROJECTS tidak memuat Rumah Keluarga Sari');
const scene = projectToHouseScene(project);
fs.writeFileSync(${JSON.stringify(scenePath)}, JSON.stringify(scene, null, 2));
console.log(JSON.stringify({ project: project.name, scenePath: ${JSON.stringify(scenePath)}, levels: scene.levels.length }));
`;
  fs.writeFileSync(generatorPath, source);
  const tsx = path.join(modulDir, 'node_modules/.bin/tsx');
  const generated = spawnSync(tsx, [generatorPath], { cwd: modulDir, encoding: 'utf8' });
  if (generated.status !== 0) throw new Error(`Gagal membuat scene: ${generated.stderr || generated.stdout}`);
}

function encodeB64Url(json) {
  return Buffer.from(json, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

runSceneGenerator();
const sceneJson = fs.readFileSync(scenePath, 'utf8');
const server = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' });
const playwright = await import(pathToFileURL(path.join(modulDir, 'node_modules', 'playwright', 'index.mjs')).href);
const executablePath = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'].find((candidate) => fs.existsSync(candidate));
const browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
const pageErrors = [];

try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1000 } });
  page.on('pageerror', (error) => pageErrors.push(String(error?.message ?? error)));
  const url = `http://127.0.0.1:${port}/?import=auto&e2e-structural-layers=1#froyek_b64=${encodeB64Url(sceneJson)}`;
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.getByTestId('architecture-production-mode').waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);

  const loaded = await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.realEngineeringProbe?.());
  if (!loaded?.hasStructural || !loaded?.hasMep || loaded.levels < 1) throw new Error('Scene Rumah Keluarga Sari tidak termuat sebagai scene engineering nyata');

  await page.getByTestId('architecture-production-mode').click();
  const panel = page.getByTestId('engineering-layer-panel');
  await panel.waitFor();

  const layerResults = {};
  for (const [layer, testId] of layerIds) {
    const toggle = page.getByTestId(testId);
    if (await toggle.count() !== 1) throw new Error(`Toggle ${testId} tidak tersedia`);
    const started = performance.now();
    await toggle.click();
    await settleRender(page);
    const on = await page.evaluate((name) => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.engineeringLayerProbe?.(name), layer);
    const buildElapsedMs = performance.now() - started;
    const offStarted = performance.now();
    await toggle.click();
    await settleRender(page);
    const off = await page.evaluate((name) => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.engineeringLayerProbe?.(name), layer);
    layerResults[layer] = {
      buildElapsedMs: Number(buildElapsedMs.toFixed(2)),
      meshCount: on?.meshCount ?? 0,
      visibleMeshCountOn: on?.visibleMeshCount ?? 0,
      visibleMeshCountOff: off?.visibleMeshCount ?? 0,
      offElapsedMs: Number((performance.now() - offStarted).toFixed(2)),
      ...(layer === 'mep' ? {
        reportedBuildMs: (await page.evaluate(() => window.__FROYEK_STRUCTURAL_LAYERS_E2E__?.mepProbe?.()))?.buildMs ?? null,
      } : {}),
    };
  }

  const concreteToggle = page.getByTestId('toggle-structural-concrete');
  await concreteToggle.click();
  await settleRender(page);
  const concreteBeforeRebar = await captureCanvasPixels(page);
  const rebarToggle = page.getByTestId('toggle-structural-rebar');
  await rebarToggle.click();
  await settleRender(page);
  const concreteWithRebar = await captureCanvasPixels(page);
  await rebarToggle.click();
  await settleRender(page);
  const concreteAfterRebarOff = await captureCanvasPixels(page);
  await concreteToggle.click();

  const pixelDifference = (left, right) => {
    if (left.length !== right.length) return { meanAbsoluteDelta: Infinity, changedFraction: 1 };
    let total = 0; let changed = 0;
    for (let index = 0; index < left.length; index += 1) {
      const delta = Math.abs(left[index] - right[index]); total += delta; if (delta > 4) changed += 1;
    }
    return { meanAbsoluteDelta: total / left.length, changedFraction: changed / left.length };
  };
  const beforeAfterPixels = pixelDifference(concreteBeforeRebar, concreteAfterRebarOff);
  const beforeWithRebarPixels = pixelDifference(concreteBeforeRebar, concreteWithRebar);
  const materialRestored = beforeAfterPixels.meanAbsoluteDelta <= 2 && beforeAfterPixels.changedFraction <= 0.08 && beforeWithRebarPixels.meanAbsoluteDelta > beforeAfterPixels.meanAbsoluteDelta * 2;
  const result = {
    ok: pageErrors.length === 0 && Object.values(layerResults).every((layer) => layer.visibleMeshCountOn > 0 && layer.visibleMeshCountOff === 0) && materialRestored,
    scene: {
      path: scenePath,
      bytes: Buffer.byteLength(sceneJson),
      loadedLevels: loaded.levels,
      hasStructural: loaded.hasStructural,
      hasMep: loaded.hasMep,
    },
    layers: layerResults,
    material: {
      beforeAfterPixels,
      beforeWithRebarPixels,
      restored: materialRestored,
    },
    pageErrors,
  };
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error), pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
  fs.rmSync(generatorPath, { force: true });
  fs.rmSync(scenePath, { force: true });
}
