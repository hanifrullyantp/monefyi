import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer, preview } from "vite";
import { launchBrowser } from "./lib/screen-helper.mjs";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function measureThumbnails() {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "silent",
  });
  await server.listen();
  const address = server.httpServer.address();
  const port = address.port;

  const browser = await launchBrowser(["--no-sandbox", "--enable-unsafe-swiftshader"]);

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });

    const thumbMetrics = await page.evaluate(async () => {
      const [{ renderThumbnail }, { SEED_PROJECTS }, { createBuildingModel }, { buildAutoRooms }] =
        await Promise.all([
          import("/src/viz3d/thumbnail.ts"),
          import("/src/data/seed.ts"),
          import("/src/data/config.ts"),
          import("/src/geometry/layout.ts"),
        ]);

      // 3 model demo: 2 dari SEED_PROJECTS + 1 model demo 120 m2 2 lantai
      const model3 = createBuildingModel({
        name: "Rumah Demo 120",
        area: 120,
        floors: 2,
        bedrooms: 4,
        bathrooms: 3,
        finishing: "premium",
        roof: { type: "limasan", pitch: 30, overhang: 0.6 },
        location: "Jakarta",
      });
      model3.rooms = buildAutoRooms(model3);

      const models = [
        SEED_PROJECTS[0].model,
        SEED_PROJECTS[1].model,
        model3,
      ];

      // Baca info WebGL renderer/vendor dari canvas offscreen
      const probeCanvas = document.createElement("canvas");
      const gl = probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
      let glInfo = { renderer: "unavailable", vendor: "unavailable", unmaskedRenderer: "unavailable", unmaskedVendor: "unavailable" };
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        glInfo = {
          renderer: gl.getParameter(gl.RENDERER),
          vendor: gl.getParameter(gl.VENDOR),
          unmaskedRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "n/a",
          unmaskedVendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : "n/a",
        };
      }

      const perModel = [];
      for (let mIdx = 0; mIdx < models.length; mIdx++) {
        const baseModel = models[mIdx];
        // Warm-up 1x (cache key unik)
        const warmupStart = performance.now();
        await renderThumbnail({
          ...baseModel,
          roof: { ...baseModel.roof, pitch: baseModel.roof.pitch + 0.00001 },
        });
        const warmupMs = performance.now() - warmupStart;

        const runs = [];
        for (let i = 1; i <= 10; i++) {
          // Variasi micro pitch agar tidak terkena cache Map memori, sehingga mengukur waktu render nyata
          const uncachedModel = {
            ...baseModel,
            roof: { ...baseModel.roof, pitch: baseModel.roof.pitch + i * 0.0001 },
          };
          const t0 = performance.now();
          const url = await renderThumbnail(uncachedModel);
          const dt = performance.now() - t0;
          if (!url) throw new Error(`renderThumbnail returned null for ${baseModel.name}`);
          runs.push(Math.round(dt * 100) / 100);
        }

        perModel.push({
          name: baseModel.name,
          area: baseModel.area,
          floors: baseModel.floors,
          warmupMs: Math.round(warmupMs * 100) / 100,
          runsMs: runs,
        });
      }

      return { glInfo, perModel };
    });

    for (const item of thumbMetrics.perModel) {
      item.medianMs = Math.round(median(item.runsMs) * 100) / 100;
      item.minMs = Math.min(...item.runsMs);
      item.maxMs = Math.max(...item.runsMs);
    }

    await page.close();
    return thumbMetrics;
  } finally {
    await browser.close();
    await server.close();
  }
}

async function runOrbitFpsMode(port, launchArgs, cpuThrottleRate) {
  let browser;
  try {
    browser = await launchBrowser(launchArgs);
  } catch (err) {
    return { error: String(err), launchArgs, cpuThrottleRate };
  }

  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(20000);
  try {
    let cdp = null;
    if (cpuThrottleRate > 1) {
      cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottleRate });
    }

    await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "domcontentloaded" });
    await page.locator(".studio-project .project-information").first().click();
    await page.locator("#total-title").waitFor();
    const canvas = page.locator("canvas").first();
    await canvas.waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0);

    const glInfo = await page.evaluate(() => {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      if (!gl) return { available: false, renderer: "none", vendor: "none", unmaskedRenderer: "none", unmaskedVendor: "none" };
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        available: true,
        renderer: gl.getParameter(gl.RENDERER),
        vendor: gl.getParameter(gl.VENDOR),
        unmaskedRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "n/a",
        unmaskedVendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : "n/a",
      };
    });

    const box = await canvas.boundingBox();
    if (!box) throw new Error("Canvas bounding box not found");

    // Mulai hitung frame rAF tepat selama 5 detik sambil drag orbit mouse
    const countPromise = page.evaluate(
      (durationMs) =>
        new Promise((resolve) => {
          let frames = 0;
          const start = performance.now();
          let last = start;
          const deltas = [];
          function step(now) {
            frames++;
            deltas.push(now - last);
            last = now;
            if (now - start >= durationMs) {
              const elapsed = now - start;
              const sortedDeltas = deltas.slice(1).sort((a, b) => a - b);
              const mid = Math.floor(sortedDeltas.length / 2);
              const med =
                sortedDeltas.length === 0
                  ? 0
                  : sortedDeltas.length % 2 === 0
                    ? (sortedDeltas[mid - 1] + sortedDeltas[mid]) / 2
                    : sortedDeltas[mid];
              resolve({
                frames,
                elapsedMs: Math.round(elapsed * 100) / 100,
                fps: Math.round((frames / (elapsed / 1000)) * 100) / 100,
                medianFrameMs: Math.round(med * 100) / 100,
              });
              return;
            }
            requestAnimationFrame(step);
          }
          requestAnimationFrame(step);
        }),
      5000,
    );

    // Drag orbit melingkar/bolak-balik selama ~5 detik
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const dragStart = Date.now();
    let stepIdx = 0;
    while (Date.now() - dragStart < 4900) {
      stepIdx++;
      const angle = stepIdx * 0.22;
      const tx = cx + Math.cos(angle) * 90;
      const ty = cy + Math.sin(angle) * 35;
      await page.mouse.move(tx, ty, { steps: 3 });
      await page.waitForTimeout(40);
    }
    await page.mouse.up();

    const fpsResult = await countPromise;
    return {
      cpuThrottleRate,
      launchArgs,
      glInfo,
      ...fpsResult,
    };
  } finally {
    await page.close();
    await browser.close();
  }
}

async function measureOrbitFps() {
  const app = await preview({ configFile: false, logLevel: "silent", preview: { host: "127.0.0.1", port: 0 } });
  const port = app.httpServer.address().port;
  try {
    // Mode A: coba --use-angle=metal terlebih dahulu, jika WebGL gagal fallback ke swiftshader
    let modeA = await runOrbitFpsMode(port, ["--no-sandbox", "--use-angle=metal"], 1);
    if (modeA.error || !modeA.glInfo?.available) {
      const fallback = await runOrbitFpsMode(port, ["--no-sandbox", "--enable-unsafe-swiftshader"], 1);
      modeA = { ...fallback, metalAttempt: modeA };
    }
    // Mode B: CPU throttling 4x
    const modeB = await runOrbitFpsMode(port, ["--no-sandbox", "--enable-unsafe-swiftshader"], 4);
    return { modeA, modeB };
  } finally {
    await new Promise((resolve) => app.httpServer.close(resolve));
  }
}

async function main() {
  const thumbnails = await measureThumbnails();
  const orbitFps = await measureOrbitFps();
  const result = {
    measuredAt: new Date().toISOString(),
    thumbnails,
    orbitFps,
  };
  const outPath = path.resolve(process.cwd(), "../docs/audit/3d-baseline.json");
  await writeFile(outPath, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
