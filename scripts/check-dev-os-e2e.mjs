import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

// Run with --serve, then call checkDevOs with a Playwright page at each printed URL.
async function serveIsolatedEntries() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const web = path.join(root, "apps/web");
  const { createServer } = await import("../apps/web/node_modules/vite/dist/node/index.js");
  const { default: react } = await import("../apps/web/node_modules/@vitejs/plugin-react/dist/index.js");
  const entries = [
    { name: "landing", port: 3518, component: "src/app/admin/readiness/page.tsx", css: "src/app/globals.css" },
    { name: "web", port: 5518, component: "src/components/admin/AdminHelicopterReadinessTab.tsx", css: "src/index.css" },
  ];

  for (const { name, port, component, css } of entries) {
    const app = path.join(root, "apps", name);
    const landing = name === "landing";
    const origin = "http://localhost:" + port;
    const entryUrl = "/dev-os-phase4-entry.jsx";
    const landingSupabaseMock = "\0dev-os-landing-supabase";
    const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      ${landing ? "<style>#root { height: 100dvh; display: flex; flex-direction: column; }</style>" : ""}
      </head><body><div id="root"></div><script type="module" src="${entryUrl}"></script></body></html>`;
    const harness = {
      name: "dev-os-isolated-entry",
      enforce: "pre",
      resolveId(id) {
        if (landing && id === "@/lib/supabase/client") return landingSupabaseMock;
        if (id === entryUrl) return path.join(app, entryUrl);
      },
      load(id) {
        if (id === landingSupabaseMock) {
          return `export const getSupabaseClient = () => ({
            auth: { getSession: async () => ({ data: { session: {
              access_token: "dev-os-local-fixture", user: { id: "dev-os-local-fixture" },
            } } }) }, rpc: async () => ({ data: true }),
          });`;
        }
        if (id !== path.join(app, entryUrl)) return;
        return [
          'import React from "react";',
          'import { createRoot } from "react-dom/client";',
          'import Entry from "/' + component + '";',
          'import "/' + css + '";',
          'createRoot(document.getElementById("root")).render(<Entry />);',
        ].join("\n");
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => respond(req, res, next).catch(next));
        async function respond(req, res, next) {
          if (landing && req.url?.startsWith("/api/admin/dev-")) {
            const url = new URL(req.url, origin);
            let body;
            if (req.method === "GET" && req.headers.authorization === "Bearer dev-os-local-fixture") {
              if (url.pathname === "/api/admin/dev-kanban") body = { ok: true, cards: [], reports: [] };
              if (url.pathname === "/api/admin/dev-telemetry") {
                body = { ok: true, git: { branch: "fixture/readiness", sha: "1234567890abcdef" } };
              }
              if (url.pathname === "/api/admin/dev-data") {
                const { buildCommandCenterData, readCommandCenterDocument, searchCommandCenterDocuments } = await server.ssrLoadModule("/src/lib/readiness/commandCenter.ts");
                const doc = url.searchParams.get("doc");
                if (doc) {
                  const content = readCommandCenterDocument(doc);
                  if (content !== undefined) body = { ok: true, content };
                } else if (url.searchParams.has("q")) {
                  body = { ok: true, paths: searchCommandCenterDocuments(url.searchParams.getAll("q")) };
                } else {
                  body = { ok: true, data: buildCommandCenterData() };
                }
              }
            }
            res.statusCode = body ? 200 : 404;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            return res.end(JSON.stringify(body ?? { ok: false, error: "Operasi tidak tersedia dalam harness lokal." }));
          }
          if (req.url !== "/dev-os-phase4") return next();
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(await server.transformIndexHtml(req.url, html));
        }
      },
    };
    const server = await createServer({
      root: app,
      configFile: landing ? false : path.join(web, "vite.config.ts"),
      optimizeDeps: {
        noDiscovery: true,
        include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime",
          "lucide-react", "zustand", "zustand/middleware",
          ...(landing ? ["@dnd-kit/core", "@radix-ui/react-dialog", "@xyflow/react", "react-compiler-runtime"]
            : ["@supabase/supabase-js", "react-router-dom", "@hello-pangea/dnd"])],
      },
      plugins: landing ? [react(), harness] : [harness],
      resolve: landing ? {
        alias: [{ find: /^@(?!\/lib\/supabase\/client$)\//, replacement: path.join(app, "src") + "/" }],
        dedupe: ["react", "react-dom"],
      } : undefined,
      define: {
        // Web requires a URL and key to initialize its client; Landing uses the fixture above.
        "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(origin),
        "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify("isolated-browser-only"),
        "import.meta.env.VITE_FROYEK_ADMIN_URL": JSON.stringify(""),
      },
      server: { host: "localhost", port, strictPort: true, fs: { allow: [root] } },
    });
    await server.listen();
    console.log(name + " " + origin + "/dev-os-phase4");
  }
}

const landingUi = {
  navigation: "Bagian kesiapan",
  views: [
    ["Ringkasan", "Ringkasan kesiapan"],
    ["Fitur", "Pohon fitur dan matriks kesiapan"],
    ["Alur", "Peta koneksi pipa"],
    ["Tugas", "Papan tugas"],
    ["Dokumen", "Pustaka Dokumen"],
  ],
  inspector: "Panel detail",
  checklist: "Daftar periksa bukti kesiapan",
  alertFix: "Perbaiki",
  promptPreview: "Pratinjau instruksi",
};

const webUi = {
  navigation: "Tampilan Dev OS",
  views: [
    ["Fitur", "Pohon Fitur & Matriks"],
    ["Pipeline", "Peta Koneksi Pipa"],
    ["Kanban", "Kanban 2 Tim & AI"],
    ["Docs", "Pustaka Dokumen"],
  ],
  inspector: "Inspector",
  checklist: "Checklist Bukti Kesiapan",
  alertFix: /Perbaiki Sekarang/,
  promptPreview: "Preview prompt",
};

export async function checkDevOs(page, { url, web, isolated = false, viewport = { width: 1440, height: 900 } }) {
  const ui = web ? webUi : landingUi;
  const result = { url, viewport, views: [], nodes: [], pageErrors: [], consoleErrors: [], overlaps: [] };
  const onPageError = error => result.pageErrors.push(error.message);
  const localRequests = "**/*";
  const routeLocal = route => new URL(route.request().url()).origin === new URL(url).origin
    ? route.continue() : route.abort();
  const onConsole = message => {
    if (message.type() === "error") {
      result.consoleErrors.push({ message: message.text(), url: message.location().url });
    }
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  const ensure = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    await page.setViewportSize(result.viewport);
    if (isolated) {
      ensure(new URL(url).hostname === "localhost", "Harness terisolasi hanya tersedia di localhost.");
      await page.route(localRequests, routeLocal);
    }

    await page.goto(url, { waitUntil: "commit" });
    const navigation = page.getByRole("navigation", { name: ui.navigation, exact: true });
    await navigation.waitFor();
    if (isolated && !web) {
      const provenance = page.locator('[title^="Metadata Git tersedia"]').filter({ hasText: "fixture/readiness 1234567" });
      await provenance.waitFor({ state: "attached" });
    }
    ensure(await navigation.getByRole("button").count() === ui.views.length, "Jumlah tampilan pada navigasi berubah.");
    const guide = page.locator("details.dev-os-guide");
    const reportLog = page.locator("#dev-os-report-log");
    const reportToggle = page.locator('button[aria-controls="dev-os-report-log"]');
    await guide.waitFor();
    ensure(await guide.getAttribute("open") === null, "Panduan seharusnya terlipat saat dibuka.");
    ensure(await reportToggle.getAttribute("aria-expanded") === "false" && await reportLog.isHidden(),
      "Riwayat laporan seharusnya terlipat saat dibuka.");
    const alertToggle = page.getByRole("button", { name: /^Peringatan prioritas:/ });
    const alertList = page.locator("#dev-os-alert-list");
    await alertList.waitFor({ state: "attached" });
    const criticalAlerts = alertList.locator('li[data-tone="rose"]');
    const expectAlertState = async open => {
      await alertList.waitFor({ state: open ? "visible" : "hidden" });
      ensure(await alertToggle.getAttribute("aria-expanded") === String(open), "Status tombol peringatan tidak sesuai dengan daftar.");
    };
    await expectAlertState(web && await criticalAlerts.count() > 0);
    if (await alertList.isVisible()) {
      await alertList.getByRole("button", { name: "Tutup peringatan" }).click();
      await expectAlertState(false);
    }
    await reportToggle.click();
    await reportLog.waitFor();
    await reportToggle.click();
    await reportLog.waitFor({ state: "hidden" });
    const layout = async label => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const entries = await page.locator(".dev-os-nav, .dev-os-top, .dev-os-priority-strip, .dev-os-priority [role=group], .dev-os-priority li .dev-os-toolbar, .dev-os-inspector-footer, .dev-os-viewbar, .dev-os-matrix tbody tr, .dev-os-checks li, .dev-os-dialog[open] footer")
        .evaluateAll(groups => groups.flatMap(group => {
          if (!group.getClientRects().length || group.closest("[hidden], dialog:not([open])")) return [];
          // The alert popover intentionally overlays other UI and has its own layout groups.
          const belongsToGroup = element => !group.matches(".dev-os-top") || !element.closest(".dev-os-priority, dialog");
          const controls = Array.from(group.querySelectorAll("button, select, input"))
            .filter(element => belongsToGroup(element) && element.getClientRects().length)
            .map(element => ({ element, rect: element.getBoundingClientRect() }));
          const walker = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
          const text = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const element = node.parentElement;
            if (!node.textContent.trim() || !belongsToGroup(element) || element.closest("button, select, input")) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) text.push({ element, rect });
          }
          const items = [...controls, ...text];
          return items.flatMap(({ element, rect }, index) => items.slice(index + 1)
            .filter(({ element: otherElement, rect: other }) => element !== otherElement &&
              Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1 &&
              Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1)
            .map(({ element: other }) => [element.getAttribute("aria-label") || element.textContent.trim(),
              other.getAttribute("aria-label") || other.textContent.trim()]));
        }));
      for (const pair of entries) result.overlaps.push([label, ...pair]);
    };

    const openView = async ([tab, title], initial = false) => {
      const button = navigation.getByRole("button", { name: tab, exact: true });
      if (!initial) await button.click();
      const region = page.getByRole("region", { name: title, exact: true });
      await region.waitFor();
      ensure(await button.getAttribute("aria-current") === "page", `Tab ${tab} tidak ditandai aktif.`);
      return region;
    };
    const featureView = ui.views.find(([tab]) => tab === "Fitur");
    for (const [index, view] of ui.views.entries()) {
      const region = await openView(view, index === 0);
      const [, title] = view;
      await layout(title);
      result.views.push(title);
      if (view !== featureView) continue;
      result.fold = await region.locator(".dev-os-scroll").evaluate(element => {
        window.scrollTo({ top: 0, behavior: "instant" });
        const bounds = element.getBoundingClientRect();
        const maxHeight = getComputedStyle(element).maxHeight;
        return {
          top: Math.round(bounds.top),
          visibleHeight: Math.round(Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0)),
          maxHeight: maxHeight === "none" ? null : parseFloat(maxHeight),
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      // Web includes the workspace header and zone tabs above the Command Center.
      const latestStart = viewport.height * (web ? 0.55 : 0.45);
      ensure(result.fold.top < latestStart && result.fold.visibleHeight >= Math.min(350, viewport.height * 0.45),
        "Area pohon fitur belum cukup leluasa di atas lipatan layar.");
      ensure(result.fold.horizontalOverflow <= 1, "Halaman meluber secara horizontal.");
    }

    const tree = await openView(featureView);
    const rootRows = tree.locator('tr[data-feature-level="L0"]');
    const childRows = tree.locator('tr[data-feature-level]:not([data-feature-level="L0"])');
    await childRows.first().waitFor();
    await tree.getByRole("button", { name: "Lipat semua", exact: true }).click();
    await childRows.first().waitFor({ state: "detached" });
    await rootRows.first().waitFor();
    ensure(await rootRows.locator('button[aria-expanded="true"]').count() === 0, "Cabang matriks belum terlipat.");
    await layout("Matriks terlipat");
    await tree.getByRole("button", { name: "Buka cabang utama", exact: true }).click();
    await childRows.first().waitFor();

    const inspector = page.locator("#dev-os-inspector").and(page.getByLabel(ui.inspector, { exact: true }));
    for (const level of ["L3", "L4"]) {
      const row = tree.locator(`tr[data-feature-level="${level}"]`).first();
      const parentLevels = level === "L3" ? ["L2", "L1", "L0"] : ["L3", "L2", "L1", "L0"];
      while (!await row.count()) {
        let expanded = false;
        for (const parent of parentLevels) {
          const branch = tree.locator(`tr[data-feature-level="${parent}"] button[aria-expanded="false"]`).first();
          if (!await branch.count()) continue;
          await branch.click();
          expanded = true;
          break;
        }
        ensure(expanded, `Matriks tidak memuat node ${level}.`);
      }
      const node = row.locator("button[aria-pressed]");
      const title = (await node.innerText()).trim().slice(level.length).trim();
      await node.click();
      await inspector.getByRole("heading", { name: title, exact: true }).waitFor();
      const checklist = inspector.getByRole("heading", { name: ui.checklist, exact: true });
      await checklist.waitFor();
      await inspector.getByRole("heading", { name: "Dokumen & Kode Terkait" }).waitFor();
      await inspector.getByRole("combobox", { name: /^Penanggung jawab/ }).waitFor();
      const order = await checklist.evaluate(heading => {
        const element = heading.closest("#dev-os-inspector");
        const attachments = element.querySelector(".dev-os-attachments");
        const footer = element.querySelector("footer");
        return attachments && footer && (heading.compareDocumentPosition(attachments) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          (attachments.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      ensure(order, "Urutan Inspector berubah.");
      const id = await inspector.locator("header small").innerText();
      result.nodes.push({ level, id, title });
      await layout("Inspector " + id);
      if (await inspector.evaluate(element => element.tagName === "DIALOG")) {
        await inspector.getByRole("button", { name: "Tutup panel detail", exact: true }).click();
        await inspector.waitFor({ state: "hidden" });
      }
    }
    ensure(new Set(result.nodes.map(node => node.id)).size === 2, "Inspector memperlihatkan node yang sama.");

    result.card = "Tidak diuji tanpa Supabase test instance dan sesi Super Admin";

    await alertToggle.click();
    await expectAlertState(true);
    const otherAlerts = alertList.locator('li[data-tone="amber"]');
    const criticalCount = await criticalAlerts.count();
    ensure(criticalCount > 0 && await otherAlerts.count() > 0, "Data tes harus memuat kedua tingkat peringatan.");
    const criticalFilter = alertList.getByRole("button", { name: /^Kritis · / });
    await criticalFilter.click();
    ensure(await criticalFilter.getAttribute("aria-pressed") === "true" &&
      await criticalAlerts.count() === criticalCount && await otherAlerts.count() === 0,
    "Filter kritis tidak menyaring daftar peringatan dengan benar.");
    await layout("Peringatan prioritas");
    const critical = criticalAlerts.first();
    const blocker = await critical.locator("code").innerText();
    await critical.getByRole("button", { name: ui.alertFix, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Buat Prompt Perbaikan" });
    await dialog.waitFor();
    const preview = await dialog.getByRole("textbox", { name: ui.promptPreview, exact: true }).inputValue();
    ensure(preview.includes(blocker) && preview.includes("node scripts/dev-admin-report.mjs --verify-auto"),
      "Preview prompt tidak memuat blocker dan perintah verifikasi.");
    await layout("FixPromptModal");
    result.prompt = { blocker, length: preview.length };
    await dialog.getByRole("button", { name: "Tutup prompt" }).click();
    await dialog.waitFor({ state: "hidden" });
    ensure(!result.pageErrors.length && !result.overlaps.length, "Browser mencatat page error atau overlap.");
  } catch (error) {
    result.failure = error.message;
  } finally {
    if (isolated && !page.isClosed()) await page.unroute(localRequests, routeLocal);
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--serve")) {
  await serveIsolatedEntries();
}
