import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildArena, withPreviewApp } from "./lib/screen-helper.mjs";

const outDir = path.resolve(process.cwd(), "../docs/audit/screens/phase-2");

async function main() {
  if (!existsSync(path.resolve(process.cwd(), "dist/index.html")) || !process.argv.includes("--no-build")) {
    buildArena();
  }
  await mkdir(outDir, { recursive: true });

  const summary = await withPreviewApp(async ({ port, browser }) => {
    const reports = [];

    for (const vp of [
      { name: "desktop", width: 1366, height: 900 },
      { name: "mobile", width: 360, height: 800 },
    ]) {
      const page = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
        reducedMotion: "reduce",
        deviceScaleFactor: 1,
      });
      page.setDefaultTimeout(15000);
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const assertNoOverflow = async (label) => {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.equal(overflow, 0, `Horizontal overflow on ${label} @ ${vp.width}px: ${overflow}`);
        return overflow;
      };

      try {
        await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "domcontentloaded" });
        await page.locator(".studio-model img").first().waitFor();
        await page.locator(".card-price").first().waitFor();
        await page.locator(".studio-project .project-information").first().click();
        await page.locator("#total-title").waitFor();

        // Buka tab Denah
        await page.getByRole("tablist", { name: "Tampilan model" }).getByRole("tab").nth(1).click();
        const canvas = page.locator('svg[aria-label^="Denah lantai"]');
        await canvas.waitFor();
        const chip = page.getByTestId("plan-rab-chip");
        await chip.waitFor();
        await page.waitForFunction(
          () => /Total Rp\s*[\d.]+/.test(document.querySelector('[data-testid="plan-rab-chip"]')?.textContent ?? ""),
        );

        const overflowDefault = await assertNoOverflow("inline-denah");
        await page.screenshot({ path: path.join(outDir, `inline-denah-${vp.name}.png`) });

        // Verifikasi target sentuh >= 44x44px dan tidak menutupi kanvas di 360px
        let touchTargetsOk = true;
        let minTouchWidth = Infinity;
        let minTouchHeight = Infinity;
        let toolbarCoversCanvas = false;

        if (vp.width <= 360) {
          const metrics = await page.evaluate(() => {
            const toolbar = document.querySelector('[data-testid="plan-inline-toolbar"]');
            const btns = toolbar ? [...toolbar.querySelectorAll("button")] : [];
            const rects = btns.map((b) => {
              const r = b.getBoundingClientRect();
              return { label: b.getAttribute("aria-label"), w: r.width, h: r.height };
            });
            const tbRect = toolbar?.getBoundingClientRect();
            const svgRect = document.querySelector('svg[aria-label^="Denah lantai"]')?.getBoundingClientRect();
            const overlapsCenter = Boolean(
              tbRect &&
                svgRect &&
                tbRect.top < svgRect.top + svgRect.height * 0.7 &&
                tbRect.bottom > svgRect.top + svgRect.height * 0.3,
            );
            return { rects, overlapsCenter };
          });
          for (const r of metrics.rects) {
            minTouchWidth = Math.min(minTouchWidth, r.w);
            minTouchHeight = Math.min(minTouchHeight, r.h);
            if (r.w < 43.5 || r.h < 43.5) touchTargetsOk = false;
          }
          toolbarCoversCanvas = metrics.overlapsCenter;
          assert.ok(metrics.rects.length >= 10, "Toolbar inline harus memiliki >= 10 tombol alat");
          assert.ok(touchTargetsOk, `Target sentuh < 44px: ${minTouchWidth}x${minTouchHeight}`);
          assert.equal(toolbarCoversCanvas, false, "Toolbar 360px tidak boleh menutupi area utama kanvas");
        }

        // Pilih ruang & geser dengan pointer
        const firstRoom = canvas.locator("g.room-focusable[role='button']").first();
        await firstRoom.waitFor();
        const polyBefore = await firstRoom.locator("polygon").getAttribute("points");
        const box = await firstRoom.boundingBox();
        assert.ok(box, "Room bounding box must exist");
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 10, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(150);
        const polyAfterDrag = await firstRoom.locator("polygon").getAttribute("points");
        assert.notEqual(polyAfterDrag, polyBefore, "Drag ruang inline harus memindahkan posisi/poligon");

        // Buka panel Alternatif Generator (architectNotes & feasibility)
        await page.getByRole("button", { name: "Pilih alternatif denah" }).click();
        const altDialog = page.getByRole("dialog");
        await altDialog.waitFor();
        const overflowAlt = await assertNoOverflow("inline-alternatif");
        await page.screenshot({ path: path.join(outDir, `inline-alternatif-${vp.name}.png`) });

        // Pilih alternatif kedua agar RAB diperbarui tanpa menutup kanvas dengan overlay Catatan Arsitek
        await altDialog.locator("button", { hasText: /Tipologi/i }).nth(1).click();
        await page.waitForFunction(
          () => !document.querySelector('[role="dialog"]'),
        );
        await page.waitForTimeout(300);
        // Pastikan kanvas tidak tertutup overlay Catatan Arsitek dan tombol Catatan tersedia di bar atas
        const catatanBtn = page.getByRole("button", { name: "Buka catatan arsitek" });
        await catatanBtn.waitFor();
        const overflowEdited = await assertNoOverflow("inline-edited");
        await page.screenshot({ path: path.join(outDir, `inline-edited-${vp.name}.png`) });

        // Cek guard pindah tab saat draft kotor memunculkan dialog konfirmasi in-app
        await page.getByRole("tablist", { name: "Tampilan model" }).getByRole("tab").nth(0).click();
        const guardDialog = page.getByRole("dialog");
        await guardDialog.waitFor();
        await guardDialog.getByRole("button", { name: "Kembali edit" }).click();

        assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);

        reports.push({
          viewport: vp,
          overflowDefault,
          overflowAlt,
          overflowEdited,
          touchTargetsOk,
          minTouchWidth: Number.isFinite(minTouchWidth) ? Math.round(minTouchWidth) : null,
          minTouchHeight: Number.isFinite(minTouchHeight) ? Math.round(minTouchHeight) : null,
          toolbarCoversCanvas,
          dragMovedRoom: polyAfterDrag !== polyBefore,
          dirtyTabGuardDialog: true,
          pageErrors,
        });
      } finally {
        await page.close();
      }
    }

    return reports;
  });

  await writeFile(path.join(outDir, "check-plan-inline.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify({ ok: true, summary }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
