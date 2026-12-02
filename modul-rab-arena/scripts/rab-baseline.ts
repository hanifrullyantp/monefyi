import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeRab } from "../src/engine/rab";
import { DEFAULT_SETTINGS, createBuildingModel } from "../src/data/config";
import type { Catalog, ConfidenceLabel, Finishing, RabResult } from "../src/data/types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");

const AREAS = [36, 45, 70, 90, 120, 150] as const;
const FLOORS = [1, 2] as const;
const FINISHINGS: Finishing[] = ["standar", "menengah", "premium"];
const LOCATIONS = ["Yogyakarta", "Jakarta", "Kupang"] as const;
const CATALOG_MODES = ["belum", "terverifikasi"] as const;
const FIXED_NOW = new Date("2026-12-01T00:00:00Z");

function parseOutArg(argv: string[]): string {
  const idx = argv.indexOf("--out");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(process.cwd(), argv[idx + 1]);
  }
  return path.join(REPO_ROOT, "docs/audit/rab-baseline/baseline.json");
}

function loadKatalog(mode: (typeof CATALOG_MODES)[number]): Catalog {
  const raw = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
  return {
    komponen: raw.komponen.map((k) => ({ ...k })),
    analisis: raw.analisis.map((a) => ({
      ...a,
      keyakinan: mode === "terverifikasi" ? ("terverifikasi" as const) : a.keyakinan,
    })),
    workItems: raw.workItems.map((w) => ({ ...w })),
  };
}

function countByLabel(result: RabResult): Record<ConfidenceLabel, number> {
  const counts: Record<ConfidenceLabel, number> = {
    Akurat: 0,
    "Perlu cek": 0,
    "Tidak lengkap": 0,
  };
  for (const item of result.items) {
    counts[item.keyakinan] = (counts[item.keyakinan] ?? 0) + 1;
  }
  return counts;
}

function main() {
  const outPath = parseOutArg(process.argv.slice(2));
  const catalogs: Record<(typeof CATALOG_MODES)[number], Catalog> = {
    belum: loadKatalog("belum"),
    terverifikasi: loadKatalog("terverifikasi"),
  };

  const cases = [];
  for (const area of AREAS) {
    for (const floors of FLOORS) {
      for (const finishing of FINISHINGS) {
        for (const location of LOCATIONS) {
          for (const catalogMode of CATALOG_MODES) {
            const id = `a${area}-f${floors}-${finishing}-${location.toLowerCase()}-${catalogMode}`;
            const model = createBuildingModel({
              id,
              name: `Baseline ${area}m2 ${floors}lt ${finishing} ${location}`,
              area,
              floors,
              finishing,
              location,
            });
            const result = computeRab({
              model,
              settings: { ...DEFAULT_SETTINGS },
              catalog: catalogs[catalogMode],
              now: FIXED_NOW,
            });
            const directCost = result.items.reduce((s, it) => s + (it.directAmount ?? 0), 0);
            const indikator = (result as RabResult & {
              indikator?: { koefisien: number; hargaDasar: number; volume: number };
            }).indikator ?? null;

            cases.push({
              id,
              area,
              floors,
              finishing,
              location,
              catalogMode,
              total: result.total,
              p10: result.p10,
              p90: result.p90,
              directCost,
              perM2: result.perM2,
              label: result.label,
              confidence: result.confidence,
              verifiedPercent: result.verifiedPercent,
              priceConfidence: result.priceConfidence,
              labelCounts: countByLabel(result),
              indikator,
            });
          }
        }
      }
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: FIXED_NOW.toISOString(),
        caseCount: cases.length,
        cases,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Wrote ${cases.length} baseline cases to ${outPath}`);
}

main();

