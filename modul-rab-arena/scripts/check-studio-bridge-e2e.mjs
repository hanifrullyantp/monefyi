import { execSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { launchBrowser } from "./lib/screen-helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODUL_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(MODUL_DIR, "..");
const STUDIO_DIR = path.join(ROOT_DIR, "apps", "studio-3d");
const STUDIO_DIST = path.join(STUDIO_DIR, "dist");
const WEB_DIR = path.join(ROOT_DIR, "apps", "web");

const NO_BUILD = process.argv.includes("--no-build");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

function startStaticServer(rootDir, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || "/").split("?")[0];
      const safeRel = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
      let filePath = path.join(rootDir, safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, "index.html");
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function bundleHostHarness() {
  const entrySource = `
    import { SEED_PROJECTS } from "${MODUL_DIR.replace(/\\/g, "/")}/src/data/seed.ts";
    import { createBuildingModel } from "${MODUL_DIR.replace(/\\/g, "/")}/src/data/config.ts";
    import { defaultFacade, defaultSpec } from "${MODUL_DIR.replace(/\\/g, "/")}/src/data/spec.ts";
    import { generateLayouts } from "${MODUL_DIR.replace(/\\/g, "/")}/src/geometry/solver.ts";
    import { projectToHouseScene } from "${MODUL_DIR.replace(/\\/g, "/")}/src/integration/houseScene.ts";
    import {
      MAX_ARCH_HASH_CHARS,
      buildFroyekStudioLaunchPlan,
      createFroyek3dHostSession,
      openFroyekStudioTab,
    } from "${WEB_DIR.replace(/\\/g, "/")}/src/services/froyek3dBridge.ts";

    function buildLargeOneFloorProject() {
      const baseModel = createBuildingModel({
        id: "bm-e2e-large",
        name: "Rumah E2E Besar 160",
        area: 160,
        floors: 1,
        bedrooms: 4,
        bathrooms: 3,
        location: "Yogyakarta",
        finishing: "menengah",
        landArea: 220,
        roof: { type: "pelana", pitch: 28, overhang: 0.6 },
      });
      const alts = generateLayouts(
        {
          area: baseModel.area,
          floors: 1,
          bedrooms: baseModel.bedrooms,
          bathrooms: baseModel.bathrooms,
          roadDirection: 0,
          seed: 55,
        },
        1,
        baseModel.levels,
        { includeFurniture: true },
      );
      const alt = alts[0];
      return {
        id: "proj-e2e-large",
        name: "Rumah E2E Besar 160",
        createdAt: "2026-12-01T09:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
        status: "detail",
        archived: false,
        location: "Yogyakarta",
        model: {
          ...baseModel,
          levels: alt?.levels ?? baseModel.levels,
          rooms: alt?.rooms ?? baseModel.rooms,
          openings: alt?.openings ?? [],
          furniture: alt?.furniture ?? [],
        },
        spec: defaultSpec({ floors: 1, soil: baseModel.soil }),
        facade: defaultFacade("minimalis", 1),
        lastSavedAt: "2026-12-01T10:00:00.000Z",
        stage: 2,
        answers: [],
      };
    }

    const logState = {
      status: "idle",
      readyOrigins: [],
      acks: [],
      patches: [],
      saves: [],
      applyBackCalls: [],
      errors: [],
      initialTotalRp: 0,
      initialGeometryHash: "",
    };
    window.__E2E_LOG__ = logState;
    window.__ACTIVE_SESSION__ = null;

    window.__LAUNCH_STUDIO__ = (opts) => {
      if (window.__ACTIVE_SESSION__) {
        window.__ACTIVE_SESSION__.dispose();
      }
      const project = opts.mode === "large" ? buildLargeOneFloorProject() : SEED_PROJECTS[0];
      const scene = projectToHouseScene(project);
      logState.status = "idle";
      logState.readyOrigins = [];
      logState.acks = [];
      logState.patches = [];
      logState.saves = [];
      logState.applyBackCalls = [];
      logState.errors = [];
      logState.initialGeometryHash = scene.meta.geometryHash;

      const plan = buildFroyekStudioLaunchPlan(scene, {
        baseUrl: opts.studioBaseUrl,
        hostOrigin: window.location.origin,
        nonce: opts.nonce,
        maxHashChars: opts.mode === "large" ? 1 : MAX_ARCH_HASH_CHARS,
      });

      let studioWin = null;
      const session = createFroyek3dHostSession({
        nonce: plan.nonce,
        initialProject: project,
        initialScene: scene,
        getTargetWindow: () => studioWin,
        applyBack: (savedScene) => {
          logState.applyBackCalls.push({
            revision: savedScene.meta.revision,
            geometryHash: savedScene.meta.geometryHash,
            levels: savedScene.levels.length,
          });
        },
        onStatusChange: (st) => {
          logState.status = st;
        },
        onReady: ({ origin }) => {
          logState.readyOrigins.push(origin);
        },
        onAck: (msg) => {
          logState.acks.push(msg);
        },
        onScenePatch: (p) => {
          logState.patches.push({
            levels: p.scene.levels.length,
            geometryHash: p.scene.meta.geometryHash,
            totalRp: p.rab.total,
          });
        },
        onSave: (p) => {
          logState.saves.push({
            target: p.target,
            levels: p.scene.levels.length,
            geometryHash: p.scene.meta.geometryHash,
            totalRp: p.rab.total,
          });
        },
        onError: (err) => {
          logState.errors.push(err);
        },
      });
      window.__ACTIVE_SESSION__ = session;
      logState.initialTotalRp = session.getState().rab.total;
      studioWin = openFroyekStudioTab(plan.url);
      window.__STUDIO_WIN__ = studioWin;
      return {
        plan,
        initialTotalRp: logState.initialTotalRp,
        initialGeometryHash: scene.meta.geometryHash,
      };
    };

    window.__LAUNCH_RAW_NO_NONCE_CHECK__ = (studioBaseUrl, nonce) => {
      const scene = projectToHouseScene(SEED_PROJECTS[0]);
      logState.rawErrors = [];
      window.addEventListener("message", (ev) => {
        if (ev.data && ev.data.type === "FROYEK_3D_ERROR") {
          logState.rawErrors.push(ev.data);
        }
      });
      const url = studioBaseUrl + "/?bridge=1&nonce=" + encodeURIComponent(nonce) + "&hostOrigin=" + encodeURIComponent(window.location.origin);
      const win = window.open(url, "_blank");
      window.__RAW_WIN__ = win;
      window.__RAW_SCENE__ = scene;
      return url;
    };
  `;

  const result = await esbuild({
    stdin: {
      contents: entrySource,
      resolveDir: WEB_DIR,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    alias: {
      "@rab-module": path.join(MODUL_DIR, "src"),
    },
    define: {
      "import.meta.env": JSON.stringify({
        VITE_FROYEK_3D_URL: "http://127.0.0.1:4174",
      }),
    },
  });

  return result.outputFiles[0].text;
}

function startHostServer(bundleJs, port) {
  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8" /><title>Froyek Host Bridge E2E Harness</title></head>
<body>
  <div id="status">Host Ready</div>
  <script type="module">${bundleJs}</script>
</body>
</html>`;
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`E2E ASSERTION FAILED: ${msg}`);
  }
}

async function run() {
  if (!NO_BUILD || !fs.existsSync(path.join(STUDIO_DIST, "index.html"))) {
    execSync("npm run build", {
      cwd: STUDIO_DIR,
      env: { ...process.env, VITE_STUDIO_BRAND: "froyek" },
      stdio: "inherit",
    });
  }

  const hostBundleJs = await bundleHostHarness();
  const hostServer = await startHostServer(hostBundleJs, 4173);
  const studioServer = await startStaticServer(STUDIO_DIST, 4174);

  const browser = await launchBrowser([
    "--no-sandbox",
    "--enable-unsafe-swiftshader",
    ...(process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=gl"] : []),
    "--disable-features=SkiaGraphite",
    "--disable-accelerated-2d-canvas",
  ]);

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const hostPage = await context.newPage();
    const pageErrors = [];
    const forbiddenAuthRequests = [];

    hostPage.on("pageerror", (e) => pageErrors.push(`host: ${e.message}`));
    await hostPage.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });

    // --- SKENARIO 1: Pendek (#arch=<lz> <= 7500) + Brand & Auth Isolation ---
    const popup1Promise = context.waitForEvent("page");
    const launch1 = await hostPage.evaluate(() =>
      window.__LAUNCH_STUDIO__({
        mode: "small",
        nonce: "e2e-nonce-small-01",
        studioBaseUrl: "http://127.0.0.1:4174",
      }),
    );
    assert(launch1.plan.inlineHashIncluded === true, "Mode kecil harus menyertakan #arch=");
    assert(launch1.plan.archHashLength <= 7500, "Mode kecil harus <= 7500 karakter");

    const studioPage1 = await popup1Promise;
    studioPage1.on("pageerror", (e) => pageErrors.push(`studio1: ${e.message}`));
    studioPage1.on("request", (req) => {
      const u = req.url();
      if (u.includes("/api/3d/auth") || u.includes("/api/instant3d/shares")) {
        forbiddenAuthRequests.push(u);
      }
    });

    await studioPage1.waitForSelector('button:has-text("Simpan RAB")', { timeout: 25000 });
    const title1 = await studioPage1.title();
    assert(title1.includes("Froyek 3D Studio"), `Title harus memuat 'Froyek 3D Studio', dapat: ${title1}`);

    const bodyText1 = await studioPage1.locator("body").innerText();
    assert(!bodyText1.includes("kitchen_users"), "Tidak boleh memunculkan auth kitchen_users Intero");
    assert(bodyText1.toUpperCase().includes("LIVE FROYEK RAB"), "RabLiveHud harus menunjukkan status Live Froyek RAB");

    await hostPage.waitForFunction(
      () => window.__E2E_LOG__.status === "connected" && window.__E2E_LOG__.acks.length >= 1,
      null,
      { timeout: 15000 },
    );
    const log1 = await hostPage.evaluate(() => window.__E2E_LOG__);
    assert(log1.readyOrigins.includes("http://127.0.0.1:4174"), "READY harus berasal dari http://127.0.0.1:4174");
    await studioPage1.close();

    // --- SKENARIO 2: Besar (> 7500, TANPA #arch=) + Mutasi Geometri UI + Simpan RAB ---
    const popup2Promise = context.waitForEvent("page");
    const launch2 = await hostPage.evaluate(() =>
      window.__LAUNCH_STUDIO__({
        mode: "large",
        nonce: "e2e-nonce-large-02",
        studioBaseUrl: "http://127.0.0.1:4174",
      }),
    );
    assert(launch2.plan.inlineHashIncluded === false, "Mode besar tidak boleh menyertakan #arch=");
    assert(!launch2.plan.url.includes("#arch="), "URL mode besar harus bersih dari #arch=");

    const studioPage2 = await popup2Promise;
    studioPage2.on("pageerror", (e) => pageErrors.push(`studio2: ${e.message}`));
    studioPage2.on("request", (req) => {
      const u = req.url();
      if (u.includes("/api/3d/auth") || u.includes("/api/instant3d/shares")) {
        forbiddenAuthRequests.push(u);
      }
    });

    try {
      await studioPage2.waitForSelector('button:has-text("Simpan RAB")', { timeout: 25000 });
    } catch (err) {
      const diagHost = await hostPage.evaluate(() => window.__E2E_LOG__);
      const diagStudio = await studioPage2.evaluate(() => ({
        url: window.location.href,
        title: document.title,
        text: document.body.innerText.slice(0, 600),
      }));
      console.error("E2E_SCENARIO2_DIAG:", JSON.stringify({ diagHost, diagStudio, pageErrors }, null, 2));
      throw err;
    }
    assert(!studioPage2.url().includes("#arch="), "Tab studio mode besar tidak menerima #arch= lewat URL");

    await hostPage.waitForFunction(() => window.__E2E_LOG__.status === "connected", null, { timeout: 15000 });

    // Edit geometri nyata via UI Studio 3D: Tambah Lantai Atas + Tangga Otomatis
    await studioPage2.locator('button[title="Tambah Lantai Atas + Tangga Otomatis"]').click();
    await hostPage.waitForFunction(() => window.__E2E_LOG__.patches.length >= 1, null, { timeout: 15000 });

    // Klik Simpan RAB di HUD 3D
    await studioPage2.locator('button:has-text("Simpan RAB")').click();
    await hostPage.waitForFunction(
      () => window.__E2E_LOG__.saves.length >= 1 && window.__E2E_LOG__.applyBackCalls.length >= 1,
      null,
      { timeout: 15000 },
    );

    const log2 = await hostPage.evaluate(() => window.__E2E_LOG__);
    const saved = log2.saves[0];
    assert(/^[0-9a-f]{16}$/.test(saved.geometryHash), `geometryHash baru harus 16-hex, dapat: ${saved.geometryHash}`);
    assert(saved.geometryHash !== launch2.initialGeometryHash, "geometryHash wajib berubah setelah + Lantai");
    assert(saved.levels >= 2, `Jumlah lantai sesudah + Lantai harus >= 2, dapat: ${saved.levels}`);
    assert(saved.totalRp > launch2.initialTotalRp, "Total Rupiah RAB wajib naik sesudah + Lantai");
    await studioPage2.close();

    // --- SKENARIO 3: Penolakan Keamanan FROYEK_3D_INIT tanpa nonce ---
    const popup3Promise = context.waitForEvent("page");
    await hostPage.evaluate(() =>
      window.__LAUNCH_RAW_NO_NONCE_CHECK__("http://127.0.0.1:4174", "e2e-sec-nonce-03"),
    );
    const studioPage3 = await popup3Promise;
    await studioPage3.waitForSelector("button", { timeout: 20000 });
    await hostPage.evaluate(() => {
      window.__RAW_WIN__.postMessage(
        { type: "FROYEK_3D_INIT", scene: window.__RAW_SCENE__ },
        "http://127.0.0.1:4174",
      );
    });
    await hostPage.waitForFunction(
      () => Array.isArray(window.__E2E_LOG__.rawErrors) && window.__E2E_LOG__.rawErrors.some((e) => e.code === "MISSING_NONCE"),
      null,
      { timeout: 15000 },
    );
    const rawErrors = await hostPage.evaluate(() => window.__E2E_LOG__.rawErrors);
    await studioPage3.close();

    assert(forbiddenAuthRequests.length === 0, `Permintaan auth/share terlarang terdeteksi: ${forbiddenAuthRequests.join(", ")}`);
    assert(pageErrors.length === 0, `Page errors terdeteksi: ${pageErrors.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          scenario1_smallHash: {
            urlHasArch: true,
            archHashLength: launch1.plan.archHashLength,
            title: title1,
            readyOrigins: log1.readyOrigins,
            ackCount: log1.acks.length,
          },
          scenario2_largeNoHashRoundTrip: {
            urlHadNoArch: true,
            initialTotalRp: launch2.initialTotalRp,
            nextTotalRp: saved.totalRp,
            deltaRp: saved.totalRp - launch2.initialTotalRp,
            initialGeometryHash: launch2.initialGeometryHash,
            savedGeometryHash: saved.geometryHash,
            savedLevels: saved.levels,
            applyBackCount: log2.applyBackCalls.length,
          },
          scenario3_securityRejectMissingNonce: rawErrors,
          forbiddenAuthRequests,
          pageErrors,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await new Promise((r) => hostServer.close(r));
    await new Promise((r) => studioServer.close(r));
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

