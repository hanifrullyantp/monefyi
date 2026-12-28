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
    const html = '<!doctype html><html lang="id"><meta charset="utf-8"><div id="root"></div><script type="module" src="' + entryUrl + '"></script></html>';
    const harness = {
      name: "dev-os-isolated-entry",
      resolveId(id) {
        if (id === entryUrl) return path.join(app, entryUrl);
      },
      load(id) {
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
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/dev-os-phase4") return next();
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(await server.transformIndexHtml(req.url, html));
        });
      },
    };
    const server = await createServer({
      root: app,
      configFile: landing ? false : path.join(web, "vite.config.ts"),
      plugins: landing ? [react(), harness] : [harness],
      resolve: landing ? { alias: { "@": path.join(app, "src") }, dedupe: ["react", "react-dom"] } : undefined,
      define: {
        "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(origin),
        "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify("isolated-browser-only"),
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

export async function checkDevOs(page, { url, web, isolated = false, viewport = { width: 1440, height: 900 } }) {
  const result = { url, viewport, views: [], nodes: [], pageErrors: [], consoleErrors: [], overlaps: [] };
  const onPageError = error => result.pageErrors.push(error.message);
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
    }

    await page.goto(url, { waitUntil: "commit" });
    if (web) await page.getByRole("button", { name: /Track B · Command Center/ }).click();
    const navigation = page.getByRole("navigation", { name: "Tampilan Dev OS" });
    const layout = async label => {
      const entries = await page.locator(".dev-os-nav, .dev-os-top, .dev-os-inspector-footer, .dev-os-viewbar, .dev-os-matrix tbody tr, .dev-os-checks li, .dev-os-fix-dialog[open] footer")
        .evaluateAll(groups => groups.flatMap(group => {
          const controls = Array.from(group.querySelectorAll("button, select, input"))
            .filter(element => element.getClientRects().length)
            .map(element => ({ element, rect: element.getBoundingClientRect() }));
          const walker = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
          const text = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const element = node.parentElement;
            if (!node.textContent.trim() || element.closest("button, select, input")) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) text.push({ element, rect });
          }
          const items = [...controls, ...text];
          return items.flatMap(({ element, rect }, index) => items.slice(index + 1)
            .filter(({ element: otherElement, rect: other }) => element !== otherElement &&
              Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1 &&
              Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1)
            .map(({ element: other }) => [element.textContent.trim(), other.textContent.trim()]));
        }));
      for (const pair of entries) result.overlaps.push([label, ...pair]);
    };

    const views = ["Pohon Fitur & Matriks", "Peta Koneksi Pipa", "Kanban 2 Tim & AI", "Pustaka Dokumen"];
    const treeScroll = page.getByRole("region", { name: views[0] }).locator(".dev-os-scroll");
    await treeScroll.waitFor();
    result.fold = await treeScroll.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return {
        top: Math.round(bounds.top),
        visibleHeight: Math.round(Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0)),
        maxHeight: parseFloat(getComputedStyle(element).maxHeight),
        horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    ensure(result.fold.top < viewport.height * 0.45 && result.fold.visibleHeight >= 350 && result.fold.maxHeight >= 520,
      "Area pohon fitur belum cukup leluasa di atas lipatan layar.");
    ensure(result.fold.horizontalOverflow <= 1, "Halaman meluber secara horizontal.");
    const alertList = page.locator("#dev-os-alert-list");
    const alertToggle = page.getByRole("button", { name: /Lihat peringatan|Tutup daftar/ });
    const alertIsExpectedOpen = await page.locator('#dev-os-alert-list li[data-tone="rose"]').count() > 0;
    ensure((await alertList.isHidden()) === !alertIsExpectedOpen || await alertToggle.getAttribute("aria-expanded") === "true",
      "Status daftar peringatan tidak sesuai dengan perilaku auto-open blocker kritis.");
    for (const [index, title] of views.entries()) {
      if (index > 0) await navigation.getByRole("button", { name: title, exact: title !== "Pustaka Dokumen" }).click();
      await page.getByRole("region", { name: title, exact: true }).waitFor();
      await layout(title);
      result.views.push(title);
    }

    await navigation.getByRole("button", { name: views[0], exact: true }).click();
    const tree = page.getByRole("region", { name: views[0] });
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    for (const level of ["L3", "L4"]) {
      const row = tree.locator(`tr[data-feature-level="${level}"]`).first();
      const parentLevel = level === "L3" ? "L2" : "L3";
      const expand = tree.locator(`tr[data-feature-level="${parentLevel}"] button[aria-expanded="false"]`);
      while (!await row.count() && await expand.count()) await expand.first().click();
      const node = row.locator("button[aria-pressed]");
      const title = (await node.innerText()).trim().slice(level.length).trim();
      await node.click();
      await inspector.getByRole("heading", { name: title, exact: true }).waitFor();
      await inspector.getByRole("heading", { name: "Checklist Bukti Kesiapan" }).waitFor();
      await inspector.getByRole("heading", { name: "Dokumen & Kode Terkait" }).waitFor();
      await inspector.getByLabel("Penanggung jawab").waitFor();
      const order = await inspector.evaluate(element => {
        const checklist = Array.from(element.querySelectorAll("h3")).find(heading => heading.textContent === "Checklist Bukti Kesiapan");
        const attachments = element.querySelector(".dev-os-attachments");
        const footer = element.querySelector("footer");
        return (checklist.compareDocumentPosition(attachments) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          (attachments.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      ensure(order, "Urutan Inspector berubah.");
      const id = await inspector.locator("header small").innerText();
      result.nodes.push({ level, id, title });
      await layout("Inspector " + id);
    }
    ensure(new Set(result.nodes.map(node => node.id)).size === 2, "Inspector memperlihatkan node yang sama.");

    result.card = "Tidak diuji tanpa Supabase test instance dan sesi Super Admin";

    if (await alertList.isHidden()) await alertToggle.click();
    const critical = page.locator('#dev-os-alert-list li[data-tone="rose"]').first();
    const blocker = await critical.locator("code").innerText();
    await critical.getByRole("button", { name: /Perbaiki Sekarang/ }).click();
    const dialog = page.getByRole("dialog", { name: "Buat Prompt Perbaikan" });
    const preview = await dialog.getByLabel("Preview prompt").inputValue();
    ensure(preview.includes(blocker) && preview.includes("node scripts/dev-admin-report.mjs --verify-auto"),
      "Preview prompt tidak memuat blocker dan perintah verifikasi.");
    await layout("FixPromptModal");
    result.prompt = { blocker, length: preview.length };
    await dialog.getByRole("button", { name: "Tutup prompt" }).click();
    ensure(!result.pageErrors.length && !result.overlaps.length, "Browser mencatat page error atau overlap.");
  } catch (error) {
    result.failure = error.message;
  } finally {
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--serve")) {
  await serveIsolatedEntries();
}
