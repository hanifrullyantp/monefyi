import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { createServer, preview } from "vite";
import { launchBrowser } from "./lib/screen-helper.mjs";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function decodeDataUrlPng(dataUrl) {
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  return PNG.sync.read(Buffer.from(b64, "base64"));
}

async function runSnapshotsConsistencyAndThumbnails() {
  const harnessPlugin = {
    name: "check-3d-harness",
    resolveId(id) {
      if (id === "/__check3d_harness.tsx") return id;
    },
    load(id) {
      if (id === "/__check3d_harness.tsx") {
        return `
          import React from "react";
          import { createRoot } from "react-dom/client";
          import { House3D } from "/src/viz3d/House3D.tsx";
          import { renderThumbnail } from "/src/viz3d/thumbnail.ts";
          import { SEED_PROJECTS } from "/src/data/seed.ts";
          import { createBuildingModel } from "/src/data/config.ts";
          import { buildAutoRooms } from "/src/geometry/layout.ts";
          import { buildArchitecturalOpenings } from "/src/architecture/search.ts";
          import { generateFurnitureForLayout } from "/src/architecture/furniture.ts";
          import { defaultFacade, defaultSpec } from "/src/data/spec.ts";
          export {
            React,
            createRoot,
            House3D,
            renderThumbnail,
            SEED_PROJECTS,
            createBuildingModel,
            buildAutoRooms,
            buildArchitecturalOpenings,
            generateFurnitureForLayout,
            defaultFacade,
            defaultSpec,
          };
        `;
      }
    },
  };

  const server = await createServer({
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    plugins: [harnessPlugin],
    logLevel: "silent",
  });
  await server.listen();
  const port = server.httpServer.address().port;
  const browser = await launchBrowser(["--no-sandbox", "--enable-unsafe-swiftshader"]);

  const snapDir = path.resolve(process.cwd(), "../docs/audit/screens/3d-snapshots");
  await mkdir(snapDir, { recursive: true });

  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(60000);
    page.on("console", (m) => {
      if (m.type() === "error" || m.text().startsWith("[3d]")) console.error("[page]", m.text());
    });
    page.on("pageerror", (e) => console.error("[pageerror]", e));
    console.error("[check-3d] navigating to dev server...");
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
    console.error("[check-3d] evaluating harness...");

    // 1. Render 3 snapshot thumbnail PNG + uji konsistensi House3D vs thumbnail + ukur waktu thumbnail
    const evalResult = await page.evaluate(async () => {
      const {
        React,
        createRoot,
        House3D,
        renderThumbnail,
        SEED_PROJECTS,
        createBuildingModel,
        buildAutoRooms,
        buildArchitecturalOpenings,
        generateFurnitureForLayout,
        defaultFacade,
        defaultSpec,
      } = await import("/__check3d_harness.tsx");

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
      model3.openings = buildArchitecturalOpenings(model3.rooms, model3.levels);
      model3.furniture = generateFurnitureForLayout(model3.rooms, model3.openings);

      const cases = [
        {
          id: "proj-sampel-45",
          model: SEED_PROJECTS[0].model,
          facade: SEED_PROJECTS[0].facade ?? defaultFacade("minimalis", SEED_PROJECTS[0].model.floors),
          spec: SEED_PROJECTS[0].spec ?? defaultSpec(SEED_PROJECTS[0].model),
        },
        {
          id: "proj-sampel-70",
          model: SEED_PROJECTS[1].model,
          facade: SEED_PROJECTS[1].facade ?? defaultFacade("tropis", SEED_PROJECTS[1].model.floors),
          spec: SEED_PROJECTS[1].spec ?? defaultSpec(SEED_PROJECTS[1].model),
        },
        {
          id: "demo-120-2l",
          model: model3,
          facade: defaultFacade("klasik_modern", 2),
          spec: defaultSpec(model3),
        },
      ];

      // Info WebGL
      const probeCanvas = document.createElement("canvas");
      const gl = probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
      let glInfo = {
        renderer: "unavailable",
        vendor: "unavailable",
        unmaskedRenderer: "unavailable",
        unmaskedVendor: "unavailable",
      };
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        glInfo = {
          renderer: gl.getParameter(gl.RENDERER),
          vendor: gl.getParameter(gl.VENDOR),
          unmaskedRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "n/a",
          unmaskedVendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : "n/a",
        };
      }

      const snapshots = [];
      const consistency = [];
      const thumbnailPerf = [];

      // Mount container terisolasi 840x400 transparan untuk House3D frame pertama
      const mount = document.createElement("div");
      mount.style.position = "fixed";
      mount.style.left = "0";
      mount.style.top = "0";
      mount.style.width = "840px";
      mount.style.height = "400px";
      mount.style.background = "transparent";
      mount.style.zIndex = "99999";
      document.body.appendChild(mount);

      for (const c of cases) {
        console.log(`[3d] starting case ${c.id}`);
        // A. Thumbnail snapshot
        const thumbUrl = await renderThumbnail(c.model, c.facade, c.spec, {
          quality: "sedang",
          width: 840,
          height: 400,
          preset: "isometrik",
          bypassCache: true,
        });
        console.log(`[3d] rendered thumb ${c.id}`);
        if (!thumbUrl) throw new Error(`renderThumbnail null for ${c.id}`);
        snapshots.push({ id: c.id, name: c.model.name, dataUrl: thumbUrl });

        // B. Render frame pertama House3D (ukuran 840x400 sama, background transparan, tanpa interaksi)
        const host = document.createElement("div");
        host.style.width = "840px";
        host.style.height = "400px";
        host.style.background = "transparent";
        mount.appendChild(host);
        const root = createRoot(host);
        root.render(
          React.createElement(House3D, {
            model: c.model,
            facade: c.facade,
            spec: c.spec,
            quality: "sedang",
            preset: "isometrik",
            showCutawayControl: false,
          }),
        );

        // Tunggu canvas ter-mount & render sinkron selesai
        await new Promise((resolve, reject) => {
          const t0 = performance.now();
          const check = () => {
            const canvas = host.querySelector("canvas");
            const skel = host.querySelector(".skeleton");
            if (canvas && !skel && canvas.width === 840 && canvas.height === 400) {
              requestAnimationFrame(() => resolve());
              return;
            }
            if (performance.now() - t0 > 8000) {
              reject(new Error(`Timeout waiting House3D canvas for ${c.id}`));
              return;
            }
            setTimeout(check, 20);
          };
          check();
        });

        const canvas = host.querySelector("canvas");
        const house3dUrl = canvas.toDataURL("image/png");
        console.log(`[3d] rendered House3D ${c.id}`);
        consistency.push({
          id: c.id,
          name: c.model.name,
          thumbUrl,
          house3dUrl,
        });
        root.unmount();
        host.remove();

        // C. Benchmark waktu render thumbnail (1x warm-up + 10x median)
        const warmT0 = performance.now();
        await renderThumbnail(c.model, c.facade, c.spec, {
          quality: "sedang",
          width: 840,
          height: 400,
          bypassCache: true,
        });
        const warmupMs = performance.now() - warmT0;

        const runsMs = [];
        for (let i = 0; i < 10; i++) {
          const t0 = performance.now();
          await renderThumbnail(c.model, c.facade, c.spec, {
            quality: "sedang",
            width: 840,
            height: 400,
            bypassCache: true,
          });
          runsMs.push(Math.round((performance.now() - t0) * 100) / 100);
        }

        thumbnailPerf.push({
          id: c.id,
          name: c.model.name,
          area: c.model.area,
          floors: c.model.floors,
          warmupMs: Math.round(warmupMs * 100) / 100,
          runsMs,
        });
      }

      mount.remove();
      return { glInfo, snapshots, consistency, thumbnailPerf };
    });

    for (const snap of evalResult.snapshots) {
      const png = decodeDataUrlPng(snap.dataUrl);
      await writeFile(path.join(snapDir, `${snap.id}.png`), PNG.sync.write(png));
    }

    const consistencyResults = [];
    for (const item of evalResult.consistency) {
      const thumbPng = decodeDataUrlPng(item.thumbUrl);
      const h3dPng = decodeDataUrlPng(item.house3dUrl);
      if (thumbPng.width !== h3dPng.width || thumbPng.height !== h3dPng.height) {
        throw new Error(
          `Ukuran tidak cocok pada ${item.id}: ${thumbPng.width}x${thumbPng.height} vs ${h3dPng.width}x${h3dPng.height}`,
        );
      }
      const diffPng = new PNG({ width: thumbPng.width, height: thumbPng.height });
      const diffPixels = pixelmatch(thumbPng.data, h3dPng.data, diffPng.data, thumbPng.width, thumbPng.height, {
        threshold: 0.1,
        includeAA: false,
      });
      const totalPixels = thumbPng.width * thumbPng.height;
      const diffPercent = Math.round((diffPixels / totalPixels) * 10000) / 100;
      consistencyResults.push({
        id: item.id,
        name: item.name,
        width: thumbPng.width,
        height: thumbPng.height,
        diffPixels,
        totalPixels,
        diffPercent,
        passed: diffPercent < 2,
      });
    }

    for (const item of evalResult.thumbnailPerf) {
      item.medianMs = Math.round(median(item.runsMs) * 100) / 100;
      item.minMs = Math.min(...item.runsMs);
      item.maxMs = Math.max(...item.runsMs);
    }

    await page.close();
    return {
      glInfo: evalResult.glInfo,
      snapshotFiles: evalResult.snapshots.map((s) => `docs/audit/screens/3d-snapshots/${s.id}.png`),
      consistency: consistencyResults,
      thumbnails: evalResult.thumbnailPerf,
    };
  } finally {
    await browser.close();
    await server.close();
  }
}

async function runMemoryLeakAndIdleCheck(port) {
  const browser = await launchBrowser(["--no-sandbox", "--enable-unsafe-swiftshader"]);
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await cdp.send("Performance.enable");

  try {
    await page.goto(`http://127.0.0.1:${port}/?debug3d=1`, { waitUntil: "domcontentloaded" });
    await page.locator(".studio-project .project-information").first().waitFor();

    // Uji idle render loop (V-05) di Proyek 1
    await page.locator(".studio-project .project-information").first().click();
    await page.locator("#total-title").waitFor();
    await page.locator("canvas").first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0);
    await page.waitForTimeout(450);

    const idleStart = await page.evaluate(() => window.__rab3dStats?.renderCalls ?? 0);
    await page.waitForTimeout(1200);
    const idleEnd = await page.evaluate(() => window.__rab3dStats?.renderCalls ?? 0);

    // Kembali ke home untuk memulai 20x switch proyek
    await page.getByRole("button", { name: /Proyek/ }).first().click();
    await page.locator(".studio-project .project-information").first().waitFor();

    const readMem = async (cycle) => {
      await cdp.send("HeapProfiler.collectGarbage");
      const { metrics } = await cdp.send("Performance.getMetrics");
      const heapBytes = metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? 0;
      const stats = await page.evaluate(() => window.__rab3dStats ?? null);
      return {
        cycle,
        jsHeapMB: Math.round((heapBytes / (1024 * 1024)) * 100) / 100,
        geometries: stats?.geometries ?? -1,
        textures: stats?.textures ?? -1,
        programs: stats?.programs ?? -1,
        disposeCalls: stats?.disposeCalls ?? 0,
      };
    };

    // Warm-up 2x lalu catat baseline siklus 0
    for (let w = 0; w < 2; w++) {
      await page.locator(".studio-project .project-information").nth(w % 2).click();
      await page.locator("canvas").first().waitFor();
      await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0);
      await page.getByRole("button", { name: /Proyek/ }).first().click();
      await page.locator(".studio-project .project-information").first().waitFor();
    }

    const samples = [await readMem(0)];

    for (let i = 1; i <= 20; i++) {
      const idx = i % 2;
      await page.locator(".studio-project .project-information").nth(idx).click();
      await page.locator("#total-title").waitFor();
      await page.locator("canvas").first().waitFor();
      await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0);

      if (i % 5 === 0) {
        console.error(`[check-3d] memory switch ${i}/20`);
        // Rekam stats saat House3D aktif terpasang
        const activeSample = await readMem(i);
        activeSample.phase = "mounted";
        samples.push(activeSample);
      }

      await page.getByRole("button", { name: /Proyek/ }).first().click();
      await page.locator(".studio-project .project-information").first().waitFor();

      if (i % 5 === 0) {
        const unmountedSample = await readMem(i);
        unmountedSample.phase = "unmounted";
        samples.push(unmountedSample);
      }
    }

    const unmountedSamples = samples.filter((s) => !s.phase || s.phase === "unmounted");
    const baseline = unmountedSamples[0];
    const finalSample = unmountedSamples[unmountedSamples.length - 1];
    const mountedSamples = samples.filter((s) => s.phase === "mounted");

    const geoReturned = finalSample.geometries <= baseline.geometries + 2;
    const texReturned = finalSample.textures <= baseline.textures + 2;
    const heapDeltaMB = Math.round((finalSample.jsHeapMB - baseline.jsHeapMB) * 100) / 100;
    const heapBounded = heapDeltaMB < 15;
    const mountedGeosBounded = mountedSamples.every((s) => s.geometries <= mountedSamples[0].geometries + 5);

    return {
      idleCheck: {
        renderCallsBefore: idleStart,
        renderCallsAfter1200ms: idleEnd,
        idleRendersDelta: idleEnd - idleStart,
        passed: idleEnd - idleStart === 0,
      },
      switches: 20,
      baseline,
      finalSample,
      heapDeltaMB,
      geoReturned,
      texReturned,
      mountedGeosBounded,
      heapBounded,
      passed: geoReturned && texReturned && mountedGeosBounded && heapBounded && idleEnd - idleStart === 0,
      samples,
    };
  } finally {
    await page.close();
    await browser.close();
  }
}

async function runOrbitFpsMode(port, launchArgs, cpuThrottleRate) {
  let browser;
  try {
    browser = await launchBrowser(launchArgs);
  } catch (err) {
    return { error: String(err), launchArgs, cpuThrottleRate };
  }

  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(35000);
  try {
    await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "domcontentloaded" });
    await page.locator(".studio-project .project-information").first().click();
    await page.locator("#total-title").waitFor();
    const canvas = page.locator("canvas").first();
    await canvas.waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0);

    if (cpuThrottleRate > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottleRate });
    }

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

    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const dragStart = Date.now();
    let stepIdx = 0;
    while (Date.now() - dragStart < 4900) {
      stepIdx++;
      const angle = stepIdx * 0.22;
      await page.mouse.move(cx + Math.cos(angle) * 90, cy + Math.sin(angle) * 35, { steps: 3 });
      await page.waitForTimeout(40);
    }
    await page.mouse.up();

    const fpsResult = await countPromise;
    return { cpuThrottleRate, launchArgs, glInfo, ...fpsResult };
  } catch (err) {
    return { error: String(err), launchArgs, cpuThrottleRate };
  } finally {
    await Promise.race([page.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
  }
}

async function runPreviewSuite() {
  const app = await preview({ configFile: false, logLevel: "silent", preview: { host: "127.0.0.1", port: 0 } });
  const port = app.httpServer.address().port;
  try {
    console.error("[check-3d] starting memory leak & idle check...");
    const memory = await runMemoryLeakAndIdleCheck(port);
    console.error("[check-3d] starting orbit FPS modeA (--use-angle=metal)...");
    let modeA = await runOrbitFpsMode(port, ["--no-sandbox", "--use-angle=metal"], 1);
    if (modeA.error || !modeA.glInfo?.available) {
      console.error("[check-3d] metal unavailable, falling back to swiftshader...");
      const fallback = await runOrbitFpsMode(port, ["--no-sandbox", "--enable-unsafe-swiftshader"], 1);
      modeA = { ...fallback, metalAttempt: modeA };
    }
    console.error("[check-3d] starting orbit FPS modeB (CPU 4x throttle)...");
    const modeB = await runOrbitFpsMode(port, ["--no-sandbox", "--enable-unsafe-swiftshader"], 4);
    console.error("[check-3d] finished orbit FPS modeB");
    return { memory, orbitFps: { modeA, modeB } };
  } finally {
    app.httpServer.closeAllConnections?.();
    await new Promise((resolve) => app.httpServer.close(resolve));
  }
}

async function main() {
  const devSuite = await runSnapshotsConsistencyAndThumbnails();
  const previewSuite = await runPreviewSuite();

  const report = {
    measuredAt: new Date().toISOString(),
    ...devSuite,
    memoryAndIdle: previewSuite.memory,
    orbitFps: previewSuite.orbitFps,
  };

  const outPath = path.resolve(process.cwd(), "../docs/audit/3d-phase3.json");
  await writeFile(outPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));

  const consistencyFailed = report.consistency.some((c) => !c.passed);
  if (consistencyFailed) {
    console.error("Konsistensi House3D vs thumbnail >= 2%!");
    process.exitCode = 1;
  }
  if (!report.memoryAndIdle.passed) {
    console.error("Uji anti-memory-leak atau idle loop gagal!");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
