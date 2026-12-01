import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { buildArena, captureAllScreens, withPreviewApp } from "./lib/screen-helper.mjs";

function parseArgs(argv) {
  let baselineDir = "../docs/audit/screens/baseline-nontarget";
  let updateBaseline = false;
  let noBuild = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--baseline" && argv[i + 1]) baselineDir = argv[++i];
    else if (argv[i] === "--update-baseline") updateBaseline = true;
    else if (argv[i] === "--no-build") noBuild = true;
  }
  return { baselineDir: path.resolve(process.cwd(), baselineDir), updateBaseline, noBuild };
}

function applyMask(png, masks) {
  const out = new PNG({ width: png.width, height: png.height });
  png.data.copy(out.data);
  for (const m of masks) {
    const x0 = Math.max(0, Math.min(png.width, m.x));
    const y0 = Math.max(0, Math.min(png.height, m.y));
    const x1 = Math.max(0, Math.min(png.width, m.x + m.width));
    const y1 = Math.max(0, Math.min(png.height, m.y + m.height));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * png.width + x) << 2;
        // Warna mask netral seragam (magenta gelap solid)
        out.data[idx] = 255;
        out.data[idx + 1] = 0;
        out.data[idx + 2] = 255;
        out.data[idx + 3] = 255;
      }
    }
  }
  return out;
}

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const { baselineDir, updateBaseline, noBuild } = parseArgs(process.argv.slice(2));
  await mkdir(baselineDir, { recursive: true });
  if (!noBuild) buildArena();

  const captured = await withPreviewApp(({ port, browser }) =>
    captureAllScreens({ port, browser, outDir: null, fullPage: false }),
  );

  const report = [];
  let totalDiff = 0;

  for (const item of captured) {
    const rawPng = PNG.sync.read(item.buffer);
    const maskedPng = applyMask(rawPng, item.masks);
    const basePath = path.join(baselineDir, `${item.key}.png`);

    if (updateBaseline || !(await fileExists(basePath))) {
      await writeFile(basePath, PNG.sync.write(maskedPng));
      report.push({ key: item.key, action: "baseline_written", diffPixels: 0, masks: item.masks.length });
      continue;
    }

    const basePng = PNG.sync.read(await readFile(basePath));
    if (basePng.width !== maskedPng.width || basePng.height !== maskedPng.height) {
      throw new Error(
        `Dimensi berbeda pada ${item.key}: baseline ${basePng.width}x${basePng.height} vs actual ${maskedPng.width}x${maskedPng.height}`,
      );
    }

    const diffPng = new PNG({ width: basePng.width, height: basePng.height });
    const diffPixels = pixelmatch(basePng.data, maskedPng.data, diffPng.data, basePng.width, basePng.height, {
      threshold: 0.1,
      includeAA: false,
    });
    totalDiff += diffPixels;
    if (diffPixels > 0) {
      await writeFile(path.join(baselineDir, `${item.key}.diff.png`), PNG.sync.write(diffPng));
    }
    report.push({ key: item.key, diffPixels, width: maskedPng.width, height: maskedPng.height, masks: item.masks.length });
  }

  console.log(JSON.stringify({ baselineDir, totalDiff, results: report }, null, 2));
  if (totalDiff > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
