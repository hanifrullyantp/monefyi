import fs from "node:fs";
import path from "node:path";

interface BaselineCase {
  id: string;
  catalogMode: string;
  total: number;
  directCost: number;
  perM2: number;
  confidence: string;
  verifiedPercent: number;
  priceConfidence: number;
  labelCounts: Record<string, number>;
  indikator: { koefisien: number; hargaDasar: number; volume: number } | null;
}

interface BaselineDoc {
  caseCount: number;
  cases: BaselineCase[];
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarize(cases: BaselineCase[]) {
  const akuratItems = cases.reduce((s, c) => s + (c.labelCounts.Akurat ?? 0), 0);
  const akuratProjects = cases.filter((c) => c.confidence === "Akurat").length;
  return {
    caseCount: cases.length,
    akuratItems,
    akuratProjects,
    medianVerifiedPercent: median(cases.map((c) => c.verifiedPercent)),
    medianPriceConfidence: median(cases.map((c) => c.priceConfidence)),
  };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error("Usage: tsx scripts/compare-baseline.ts <before.json> <after.json>");
    process.exit(1);
  }
  const before = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), args[0]), "utf8")) as BaselineDoc;
  const after = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), args[1]), "utf8")) as BaselineDoc;

  const afterMap = new Map(after.cases.map((c) => [c.id, c]));
  const diffs: Array<{ id: string; field: string; before: number; after: number }> = [];

  for (const b of before.cases) {
    const a = afterMap.get(b.id);
    if (!a) {
      diffs.push({ id: b.id, field: "missing", before: 1, after: 0 });
      continue;
    }
    if (b.total !== a.total) diffs.push({ id: b.id, field: "total", before: b.total, after: a.total });
    if (b.directCost !== a.directCost) diffs.push({ id: b.id, field: "directCost", before: b.directCost, after: a.directCost });
    if (b.perM2 !== a.perM2) diffs.push({ id: b.id, field: "perM2", before: b.perM2, after: a.perM2 });
  }

  const report = {
    beforeCases: before.caseCount,
    afterCases: after.caseCount,
    rupiahDiffCount: diffs.length,
    diffs,
    beforeSummary: summarize(before.cases),
    afterSummary: summarize(after.cases),
    indikatorAfter: after.cases.length
      ? {
          medianKoefisien: median(after.cases.map((c) => c.indikator?.koefisien ?? 0)),
          medianHargaDasar: median(after.cases.map((c) => c.indikator?.hargaDasar ?? 0)),
          medianVolume: median(after.cases.map((c) => c.indikator?.volume ?? 0)),
        }
      : null,
  };

  console.log(JSON.stringify(report, null, 2));
  if (diffs.length > 0) process.exit(2);
}

main();

