import { execSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

export const VIEWPORTS = [
  { name: "desktop", width: 1366, height: 900 },
  { name: "mobile", width: 360, height: 800 },
];

export function buildArena() {
  execSync("npm run build", { cwd: process.cwd(), stdio: "inherit" });
}

async function waitStable(page) {
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
    const hasExpandedSticky = [...document.querySelectorAll("div.sticky.top-0")].some(
      (b) => b.getBoundingClientRect().height > 2,
    );
    if (hasExpandedSticky) {
      window.scrollTo(0, 1000);
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
      window.scrollTo(0, 0);
    }
  });
  await page.waitForFunction(
    () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      const bars = [...document.querySelectorAll("div.sticky.top-0")];
      return bars.every((bar) => bar.getBoundingClientRect().height <= 2);
    },
    null,
    { timeout: 5000 },
  );
  await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

async function waitNoSkeleton(page) {
  await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0, null, {
    timeout: 15000,
  });
}

export async function launchBrowser(args = ["--no-sandbox", "--enable-unsafe-swiftshader"]) {
  try {
    return await chromium.launch({ args });
  } catch {
    try {
      return await chromium.launch({ channel: "chrome", args });
    } catch {
      return await chromium.launch({
        executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        args,
      });
    }
  }
}

export async function withPreviewApp(fn) {
  const app = await preview({ configFile: false, logLevel: "silent", preview: { host: "127.0.0.1", port: 0 } });
  const port = app.httpServer.address().port;
  const browser = await launchBrowser(["--no-sandbox", "--enable-unsafe-swiftshader"]);
  try {
    return await fn({ port, browser });
  } finally {
    await browser.close();
    await new Promise((resolve) => app.httpServer.close(resolve));
  }
}

/**
 * Mengambil screenshot dan bounding box area target (untuk di-mask pada uji piksel non-target)
 * untuk ke-4 layar: workspace, project-3d, project-denah, layout-editor.
 */
export async function captureAllScreens({ port, browser, outDir, fullPage = true }) {
  if (outDir) await mkdir(outDir, { recursive: true });
  const results = [];

  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      reducedMotion: "reduce",
      deviceScaleFactor: 1,
    });
    page.setDefaultTimeout(15000);
    // Bekukan rotasi placeholder kosmetik 3800ms di HomeScreen agar uji piksel deterministik
    await page.addInitScript(() => {
      const origSetInterval = window.setInterval.bind(window);
      window.setInterval = (fn, delay, ...rest) => {
        if (delay === 3800) return 0;
        return origSetInterval(fn, delay, ...rest);
      };
    });

    try {
      // 1. workspace
      await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "domcontentloaded" });
      await page.locator(".studio-model img").first().waitFor();
      await page.locator(".card-price").first().waitFor();
      await waitNoSkeleton(page);
      await waitStable(page);
      const workspaceMasks = await collectTargetRects(page, "workspace");
      const workspaceBuf = await page.screenshot({
        path: outDir ? path.join(outDir, `workspace-${vp.name}.png`) : undefined,
        fullPage,
      });
      results.push({ key: `workspace-${vp.name}`, buffer: workspaceBuf, masks: workspaceMasks, viewport: vp });

      // 2. project-3d (buka proyek pertama: Rumah Bapak Andi)
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator(".studio-project .project-information").first().click();
      await page.locator("#total-title").waitFor();
      await page.locator("canvas").first().waitFor();
      await waitNoSkeleton(page);
      await waitStable(page);
      const p3dMasks = await collectTargetRects(page, "project-3d");
      const p3dBuf = await page.screenshot({
        path: outDir ? path.join(outDir, `project-3d-${vp.name}.png`) : undefined,
        fullPage,
      });
      results.push({ key: `project-3d-${vp.name}`, buffer: p3dBuf, masks: p3dMasks, viewport: vp });

      // 3. project-denah (tab Denah: tab ke-2 di tablist Tampilan model, karena label teks hidden di mobile <640px)
      await page.getByRole("tablist", { name: "Tampilan model" }).getByRole("tab").nth(1).click();
      await page.locator('svg[aria-label^="Denah lantai"]').waitFor();
      await waitNoSkeleton(page);
      await waitStable(page);
      const pDenahMasks = await collectTargetRects(page, "project-denah");
      const pDenahBuf = await page.screenshot({
        path: outDir ? path.join(outDir, `project-denah-${vp.name}.png`) : undefined,
        fullPage,
      });
      results.push({ key: `project-denah-${vp.name}`, buffer: pDenahBuf, masks: pDenahMasks, viewport: vp });

      // 4. layout-editor
      await page.getByRole("button", { name: /Editor denah/ }).first().click();
      await page.locator('svg[role="application"]').waitFor();
      await page.locator('svg[viewBox="0 0 100 80"]').first().waitFor();
      await waitNoSkeleton(page);
      await waitStable(page);
      const editorMasks = await collectTargetRects(page, "layout-editor");
      const editorBuf = await page.screenshot({
        path: outDir ? path.join(outDir, `layout-editor-${vp.name}.png`) : undefined,
        fullPage,
      });
      results.push({ key: `layout-editor-${vp.name}`, buffer: editorBuf, masks: editorMasks, viewport: vp });
    } finally {
      await page.close();
    }
  }

  return results;
}

async function collectTargetRects(page, screen) {
  return page.evaluate((scr) => {
    const rects = [];
    const addRect = (el, pad = 2) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      rects.push({
        x: Math.max(0, Math.floor(r.left + window.scrollX - pad)),
        y: Math.max(0, Math.floor(r.top + window.scrollY - pad)),
        width: Math.ceil(r.width + pad * 2),
        height: Math.ceil(r.height + pad * 2),
      });
    };

    document.querySelectorAll("canvas").forEach((c) => addRect(c));

    if (scr === "workspace") {
      document.querySelectorAll(".studio-model").forEach((el) => addRect(el));
    } else if (scr === "project-3d" || scr === "project-denah") {
      const tablist = document.querySelector('[role="tablist"][aria-label="Tampilan model"]');
      const viewerCard = tablist?.parentElement?.parentElement;
      const contentArea = viewerCard?.children?.[1];
      addRect(contentArea, 2);
    } else if (scr === "layout-editor") {
      const appSvg = document.querySelector('svg[role="application"]');
      addRect(appSvg?.parentElement ?? appSvg, 2);
      document.querySelectorAll('svg[viewBox="0 0 100 80"]').forEach((svg) => addRect(svg, 2));
    }

    return rects;
  }, screen);
}
