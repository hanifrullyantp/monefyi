import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { LayoutAlternative, LayoutBrief, Room } from "../src/data/types";
import { generateLayouts, generateLayoutsLegacy } from "../src/geometry/solver";
import { assessFeasibility } from "../src/architecture/feasibility";
import { boundingBox, centroid, pointInPolygon, polygonArea } from "../src/geometry/polygon";
import { evaluateLayout, type EvaluationResult, type HardViolationCode } from "../src/architecture/evaluate";

const AREAS = [36, 45, 54, 70, 90, 120, 150] as const;
const FLOORS = [1, 2] as const;
const BEDROOMS = [2, 3, 4] as const;
const BATHROOMS = [1, 2, 3] as const;
const ROAD_BEARINGS = [0, 90, 180, 270] as const;
const SEEDS = [1, 2, 3, 4, 5] as const;

function parseArgs(argv: string[]) {
  let gen: "legacy" | "new" = "legacy";
  let outDir = "../docs/audit/layout-baseline";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--gen" && argv[i + 1]) {
      const val = argv[++i];
      if (val === "legacy" || val === "new") gen = val;
      else throw new Error(`Unsupported --gen value: ${val}`);
    } else if (argv[i] === "--out" && argv[i + 1]) {
      outDir = argv[++i];
    }
  }
  return { gen, outDir: path.resolve(process.cwd(), outDir) };
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch] ?? ch));
}

function renderAlternativeSvg(alt: LayoutAlternative, brief: LayoutBrief, evalRes: EvaluationResult): string {
  const scale = 34;
  const pad = 28;
  const headerH = 44;
  const gap = 28;
  const levelBoxes = alt.levels.map((lv) => {
    const pts = lv.footprint.points;
    const b = boundingBox(pts);
    return { lv, b, wPx: Math.max(120, b.w * scale), hPx: Math.max(120, b.h * scale) };
  });

  const totalW = Math.max(
    420,
    pad * 2 + levelBoxes.reduce((s, x) => s + x.wPx, 0) + Math.max(0, levelBoxes.length - 1) * gap,
  );
  const maxBodyH = Math.max(...levelBoxes.map((x) => x.hPx), 160);
  const totalH = headerH + pad + maxBodyH + 34;

  const badIds = new Set(evalRes.hard.flatMap((v) => v.roomIds));
  const roomColors = ["#DDF2E8", "#E5EEF9", "#F7EAD7", "#EDE9FE", "#FCE7F3", "#E0F2FE"];

  let curX = pad;
  const levelsMarkup = levelBoxes
    .map(({ lv, b, wPx }) => {
      const ox = curX;
      const oy = headerH + 14;
      curX += wPx + gap;
      const fpPts = lv.footprint.points
        .map((p) => `${(ox + (p.x - b.x) * scale).toFixed(1)},${(oy + (p.y - b.y) * scale).toFixed(1)}`)
        .join(" ");
      const lvRooms: Room[] = alt.rooms.filter((r) => r.level === lv.index);
      const roomMap = new Map(lvRooms.map((r) => [r.id, r]));
      const roomsMarkup = lvRooms
        .map((r, idx) => {
          const isBad = badIds.has(r.id);
          const fill = isBad ? "#FEE2E2" : r.wet ? "#DBEAFE" : roomColors[idx % roomColors.length];
          const stroke = isBad ? "#DC2626" : "#334155";
          const pts = r.polygon
            .map((p) => `${(ox + (p.x - b.x) * scale).toFixed(1)},${(oy + (p.y - b.y) * scale).toFixed(1)}`)
            .join(" ");
          return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${isBad ? 2 : 1.5}"/>`;
        })
        .join("");

      const furnMarkup = (alt.furniture ?? [])
        .filter((f) => (f.level ?? 0) === lv.index)
        .map((f) => {
          const fx = (ox + (f.x - b.x) * scale).toFixed(1);
          const fy = (oy + (f.y - b.y) * scale).toFixed(1);
          const fw = (f.w * scale).toFixed(1);
          const fd = (f.d * scale).toFixed(1);
          return `<rect x="${fx}" y="${fy}" width="${fw}" height="${fd}" rx="1.5" fill="#FFFFFF" fill-opacity="0.72" stroke="#64748B" stroke-width="0.75"/>`;
        })
        .join("");

      const openingsMarkup = (alt.openings ?? [])
        .filter((op) => (op.level ?? 0) === lv.index && op.wallSegment)
        .map((op) => {
          const { x1, y1, x2, y2 } = op.wallSegment;
          const ax = ox + (x1 - b.x) * scale;
          const ay = oy + (y1 - b.y) * scale;
          const bx = ox + (x2 - b.x) * scale;
          const by = oy + (y2 - b.y) * scale;
          const len = Math.hypot(bx - ax, by - ay);
          if (len < 1) return "";
          if (op.type === "jendela" || op.type === "bouvenlight") {
            const col = op.type === "bouvenlight" ? "#0284C7" : "#1D4ED8";
            return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#FFFFFF" stroke-width="4"/><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${col}" stroke-width="1.8"/>`;
          }
          const ux = (bx - ax) / len;
          const uy = (by - ay) / len;
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          const n1 = { x: -uy, y: ux };
          const n2 = { x: uy, y: -ux };
          const r0 = roomMap.get(op.roomIds[0]);
          const inward = r0 && pointInPolygon({ x: mx + n1.x * 0.25, y: my + n1.y * 0.25 }, r0.polygon) ? n1 : n2;
          const lx = ax + inward.x * len;
          const ly = ay + inward.y * len;
          const sweep = ux * inward.y - uy * inward.x > 0 ? 1 : 0;
          return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#FFFFFF" stroke-width="4"/><path d="M ${bx.toFixed(1)} ${by.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 ${sweep} ${lx.toFixed(1)} ${ly.toFixed(1)}" fill="none" stroke="#0F766E" stroke-width="0.9" stroke-dasharray="2 1.5"/><line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#0F766E" stroke-width="1.4"/>`;
        })
        .join("");

      const labelsMarkup = lvRooms
        .map((r) => {
          const c = centroid(r.polygon);
          const area = polygonArea(r.polygon);
          const cx = (ox + (c.x - b.x) * scale).toFixed(1);
          const cy = (oy + (c.y - b.y) * scale).toFixed(1);
          return `<text x="${cx}" y="${Number(cy) - 2}" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" font-weight="700" fill="#1E293B" stroke="#FFFFFF" stroke-width="2" paint-order="stroke">${escapeXml(r.name)}</text><text x="${cx}" y="${Number(cy) + 8.5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="7.5" fill="#475569" stroke="#FFFFFF" stroke-width="1.8" paint-order="stroke">${area.toFixed(1)}m²</text>`;
        })
        .join("");

      return `<g><polygon points="${fpPts}" fill="#FFFFFF" stroke="#157F5F" stroke-width="3.5"/>${roomsMarkup}${furnMarkup}${openingsMarkup}${labelsMarkup}<text x="${ox}" y="${oy - 5}" font-family="Arial,sans-serif" font-size="10" font-weight="700" fill="#0F172A">L${lv.index + 1} (${b.w.toFixed(1)}×${b.h.toFixed(1)}m)</text></g>`;
    })
    .join("");

  const statusColor = evalRes.passedHard ? "#15803D" : "#B91C1C";
  const statusText = evalRes.passedHard
    ? `LOLOS · Soft ${evalRes.soft.total} · Sirk ${(evalRes.circulationRatio * 100).toFixed(0)}%`
    : `GAGAL (${evalRes.hard.length}: ${[...new Set(evalRes.hard.map((h) => h.code))].join(",")}) · Soft ${evalRes.soft.total}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(totalW)} ${Math.round(totalH)}"><rect width="${Math.round(totalW)}" height="${Math.round(totalH)}" fill="#F8FAF9"/><text x="${pad}" y="18" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#0F172A">${brief.area}m² · ${brief.floors}L · ${brief.bedrooms}KT/${brief.bathrooms}KM · arah ${brief.roadDirection}° · seed ${brief.seed} (${alt.typology})</text><text x="${pad}" y="33" font-family="Arial,sans-serif" font-size="10" font-weight="700" fill="${statusColor}">${escapeXml(statusText)}</text>${levelsMarkup}</svg>`;
}

async function main() {
  const { gen, outDir } = parseArgs(process.argv.slice(2));

  const svgDir = path.join(outDir, "svg");
  const svgSampleDir = path.join(outDir, "svg-sample");
  await mkdir(svgDir, { recursive: true });
  await mkdir(svgSampleDir, { recursive: true });

  const t0 = performance.now();
  const records: Array<{
    key: string;
    brief: { area: number; floors: number; bedrooms: number; bathrooms: number; roadBearing: number; seed: number };
    typology: string;
    solverScore: number;
    passedHard: boolean;
    hardCodes: HardViolationCode[];
    hardCount: number;
    soft: EvaluationResult["soft"];
    circulationRatio: number;
    metrics: EvaluationResult["metrics"];
  }> = [];

  const violationsByCode: Record<HardViolationCode, number> = {
    unreachable: 0,
    bedroom_passthrough: 0,
    km_via_bedroom: 0,
    no_exterior_wall: 0,
    below_min_size: 0,
    overlap: 0,
    outside_footprint: 0,
    carport_not_front: 0,
    teras_not_front: 0,
  };
  const briefsWithViolationByCode: Record<HardViolationCode, number> = { ...violationsByCode };

  let passCount = 0;
  let feasibleCount = 0;
  let feasiblePassCount = 0;
  let infeasibleCount = 0;
  let infeasiblePassCount = 0;
  let permenkesKmCount = 0;
  let solverScoreSum = 0;
  let circRatioSum = 0;
  const softSums = { total: 0, zoning: 0, adjacency: 0, circulationLength: 0, proportion: 0, wetGrouping: 0 };

  const byFloors: Record<number, { total: number; passed: number; softSum: number; circSum: number }> = {
    1: { total: 0, passed: 0, softSum: 0, circSum: 0 },
    2: { total: 0, passed: 0, softSum: 0, circSum: 0 },
  };
  const byArea: Record<number, { total: number; passed: number; softSum: number; circSum: number }> = {};
  for (const a of AREAS) byArea[a] = { total: 0, passed: 0, softSum: 0, circSum: 0 };

  let sampleCount = 0;

  for (const area of AREAS) {
    for (const floors of FLOORS) {
      for (const bedrooms of BEDROOMS) {
        for (const bathrooms of BATHROOMS) {
          for (const roadBearing of ROAD_BEARINGS) {
            for (const seed of SEEDS) {
              const brief: LayoutBrief = {
                area,
                floors,
                bedrooms,
                bathrooms,
                roadDirection: roadBearing,
                seed,
              };
              const feasibility = assessFeasibility(brief);
              const alts = gen === "legacy" ? generateLayoutsLegacy(brief, 3) : generateLayouts(brief, 3);
              const best = alts[0];
              const evalRes = evaluateLayout(best, brief);
              const key = `a${area}-f${floors}-kt${bedrooms}-km${bathrooms}-r${roadBearing}-s${seed}`;

              if (feasibility.feasible) {
                feasibleCount++;
                if (evalRes.passedHard) feasiblePassCount++;
              } else {
                infeasibleCount++;
                if (evalRes.passedHard) infeasiblePassCount++;
              }
              if (evalRes.passedHard) passCount++;
              if (evalRes.metrics.permenkesKmCompliant) permenkesKmCount++;
              solverScoreSum += best.score.total;
              circRatioSum += evalRes.circulationRatio;
              softSums.total += evalRes.soft.total;
              softSums.zoning += evalRes.soft.zoning;
              softSums.adjacency += evalRes.soft.adjacency;
              softSums.circulationLength += evalRes.soft.circulationLength;
              softSums.proportion += evalRes.soft.proportion;
              softSums.wetGrouping += evalRes.soft.wetGrouping;

              byFloors[floors].total++;
              if (evalRes.passedHard) byFloors[floors].passed++;
              byFloors[floors].softSum += evalRes.soft.total;
              byFloors[floors].circSum += evalRes.circulationRatio;

              byArea[area].total++;
              if (evalRes.passedHard) byArea[area].passed++;
              byArea[area].softSum += evalRes.soft.total;
              byArea[area].circSum += evalRes.circulationRatio;

              const seenCodes = new Set<HardViolationCode>();
              for (const v of evalRes.hard) {
                violationsByCode[v.code]++;
                seenCodes.add(v.code);
              }
              for (const c of seenCodes) briefsWithViolationByCode[c]++;

              records.push({
                key,
                brief: { area, floors, bedrooms, bathrooms, roadBearing, seed },
                typology: best.typology,
                solverScore: best.score.total,
                passedHard: evalRes.passedHard,
                hardCodes: evalRes.hard.map((h) => h.code),
                hardCount: evalRes.hard.length,
                soft: evalRes.soft,
                circulationRatio: evalRes.circulationRatio,
                metrics: evalRes.metrics,
              });

              const svg = renderAlternativeSvg(best, brief, evalRes);
              await writeFile(path.join(svgDir, `${key}.svg`), svg);
              if (roadBearing === 0 && seed === 1) {
                await writeFile(path.join(svgSampleDir, `${key}.svg`), svg);
                sampleCount++;
              }
            }
          }
        }
      }
    }
  }

  const totalBriefs = records.length;
  const elapsedMs = Math.round(performance.now() - t0);
  const round2 = (n: number) => Math.round(n * 100) / 100;

  const summary = {
    generator: gen,
    generatedAt: new Date().toISOString(),
    notes:
      gen === "legacy"
        ? [
            "Generator legacy belum membaca roadBearing (roadDirection); hasil 0/90/180/270 identik per seed.",
            "Generator legacy tidak menyimpan openings eksplisit sehingga graf pintu memakai inferensi optimistis (tepi bersama >= 0.90 m).",
          ]
        : [
            "Generator baru (Fase 1A–1C) menilai kelayakan fisik, membaca roadBearing, dan menyertakan openings + furniture.",
          ],
    totalBriefs,
    sampleSvgCount: sampleCount,
    elapsedMs,
    feasibleBriefs: feasibleCount,
    feasiblePassedHard: feasiblePassCount,
    feasiblePassRatePercent: feasibleCount > 0 ? round2((feasiblePassCount / feasibleCount) * 100) : 0,
    infeasibleBriefs: infeasibleCount,
    infeasiblePassedHard: infeasiblePassCount,
    hardPassCount: passCount,
    hardPassRatePercent: round2((passCount / totalBriefs) * 100),
    permenkesKmPassRatePercent: round2((permenkesKmCount / totalBriefs) * 100),
    avgSolverScore: round2(solverScoreSum / totalBriefs),
    avgCirculationRatio: round2(circRatioSum / totalBriefs),
    avgSoft: {
      total: round2(softSums.total / totalBriefs),
      zoning: round2(softSums.zoning / totalBriefs),
      adjacency: round2(softSums.adjacency / totalBriefs),
      circulationLength: round2(softSums.circulationLength / totalBriefs),
      proportion: round2(softSums.proportion / totalBriefs),
      wetGrouping: round2(softSums.wetGrouping / totalBriefs),
    },
    violationsByCode,
    briefsWithViolationByCode,
    byFloors: Object.fromEntries(
      Object.entries(byFloors).map(([f, v]) => [
        f,
        {
          total: v.total,
          passed: v.passed,
          passRatePercent: round2((v.passed / v.total) * 100),
          avgSoftTotal: round2(v.softSum / v.total),
          avgCirculationRatio: round2(v.circSum / v.total),
        },
      ]),
    ),
    byArea: Object.fromEntries(
      Object.entries(byArea).map(([a, v]) => [
        a,
        {
          total: v.total,
          passed: v.passed,
          passRatePercent: round2((v.passed / v.total) * 100),
          avgSoftTotal: round2(v.softSum / v.total),
          avgCirculationRatio: round2(v.circSum / v.total),
        },
      ]),
    ),
  };

  await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  await writeFile(path.join(outDir, "metrics.json"), JSON.stringify({ summary, records }, null, 2) + "\n");

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
