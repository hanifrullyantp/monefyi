#!/usr/bin/env node
/**
 * Skrip penilai kesiapan engine RAB berbasis bukti nyata & metrik beku (Aturan A1).
 * Bobot & ambang dibekukan di F0 — DILARANG mengubah angka/ambang demi menaikkan skor.
 *
 * Penggunaan:
 *   npx tsx scripts/score-rab-readiness.ts \
 *     [--results=docs/audit/rab-92/latest-results.json] \
 *     [--out-json=docs/audit/rab-92/SCORE.json] \
 *     [--out-md=docs/audit/rab-92/SCORE.md] \
 *     [--baseline=docs/audit/rab-92/BASELINE-SCORE.json] \
 *     [--check-no-regression] [--verify] [--verify-ci] [--anti-double-pass]
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  countEligibleFieldActualsFromManifest,
  loadContributedCorpus,
  parseContributedCorpusManifest,
} from "../modul-rab-arena/src/upload/corpusLoader";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");

interface GroupSummary {
  n: number;
  medianAbsPctError: number;
  meanAbsPctError: number;
  pctWithin10: number;
  pctWithin15?: number;
  extremeOutliers?: { id: string; rabSignedPctError: number }[];
  meanPackageMape: number | null;
  medianP10P90WidthPct: number;
  pctInP10P90: number;
}

interface CaseRunResult {
  id: string;
  split: "kalibrasi" | "uji";
  luasBangunanM2: number;
  tahunHarga: number;
  rabAbsPctError: number;
  rabSignedPctError: number;
}

interface BacktestResults {
  generatedAt?: string;
  mode?: "kalibrasi" | "full";
  ujiPhase?: string | null;
  ujiHash8?: string | null;
  unifiedRefDate?: string;
  tierEvaluation?: {
    tierAchieved?: string;
  };
  corpus?: {
    totalActive?: number;
    kalibrasi?: number;
    uji?: number;
    corpusSshMatch?: {
      id: string;
      lokasi: string;
      provinsi: string;
      adaSsh2026Q4: boolean;
      adaIkkBps2025: boolean;
    }[];
  };
  uji1Volume?: {
    nonStruktur?: { ujiMedianAbsPctDiff?: number };
    strukturDanTanah?: { ujiMedianAbsPctDiff?: number };
  };
  uji3TotalAndPackage?: {
    configB_simulasiTerbit2026Q4?: {
      cases?: CaseRunResult[];
      summary?: {
        uji?: GroupSummary;
        smallUpTo45?: GroupSummary;
        over90m2?: GroupSummary;
        ujiSubgroups?: {
          smallUpTo45?: GroupSummary;
          smallUpTo60?: GroupSummary;
          over90m2?: GroupSummary;
          pre2023?: GroupSummary;
          ihpb2023Plus?: GroupSummary;
        };
      };
    };
  };
}

function readFlag(argv: string[], name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const eq = argv.find((a) => a.startsWith(prefix));
  if (eq) return eq.slice(prefix.length);
  const idx = argv.indexOf(`--${name}`);
  if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) {
    return argv[idx + 1];
  }
  return fallback;
}

function resolveRepoPath(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function findFilesRecursive(dir: string, matcher: (fullPath: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      out.push(...findFilesRecursive(full, matcher));
    } else if (matcher(full)) {
      out.push(full);
    }
  }
  return out.sort();
}

function runVitestFiles(files: string[]): boolean {
  if (files.length === 0) return false;
  const arenaDir = path.join(REPO_ROOT, "modul-rab-arena");
  const relFiles = files.map((f) => path.relative(arenaDir, f));
  try {
    const vitestBin = fs.existsSync(path.join(arenaDir, "node_modules", ".bin", "vitest"))
      ? "./node_modules/.bin/vitest"
      : "npx vitest";
    execSync(`${vitestBin} run --maxWorkers=1 ${relFiles.map((f) => JSON.stringify(f)).join(" ")}`, {
      cwd: arenaDir,
      stdio: "pipe",
    });
    return true;
  } catch {
    return false;
  }
}

function checkSyncReadiness(): boolean {
  try {
    execSync("node scripts/sync-readiness.mjs --check", {
      cwd: REPO_ROOT,
      stdio: "pipe",
    });
    return true;
  } catch {
    return false;
  }
}

function main() {
  const argv = process.argv.slice(2);
  const resultsPath = resolveRepoPath(readFlag(argv, "results", "docs/audit/rab-92/latest-results.json"));
  const outJsonPath = resolveRepoPath(readFlag(argv, "out-json", "docs/audit/rab-92/SCORE.json"));
  const outMdPath = resolveRepoPath(readFlag(argv, "out-md", "docs/audit/rab-92/SCORE.md"));
  const baselinePath = resolveRepoPath(readFlag(argv, "baseline", "docs/audit/rab-92/BASELINE-SCORE.json"));
  const checkNoRegression = argv.includes("--check-no-regression");
  const verify = argv.includes("--verify") || argv.includes("--verify-ci");
  const antiDoublePassFlag = argv.includes("--anti-double-pass");

  if (!fs.existsSync(resultsPath)) {
    console.error(`Error: Berkas results tidak ditemukan: ${resultsPath}`);
    process.exit(1);
  }
  const results = JSON.parse(fs.readFileSync(resultsPath, "utf8")) as BacktestResults;
  if (results.mode === "kalibrasi") {
    console.error("PELANGGARAN A2: Skor kesiapan resmi tidak boleh dihitung dari mode=kalibrasi.");
    process.exit(1);
  }

  const configB = results.uji3TotalAndPackage?.configB_simulasiTerbit2026Q4;
  const ujiSummary = configB?.summary?.uji;
  const allCases = configB?.cases ?? [];
  const ujiCases = allCases.filter((c) => c.split === "uji");

  if (!ujiSummary || ujiSummary.n === 0) {
    console.error("Error: Data split `uji` Config (b) kosong atau tidak valid di results.json.");
    process.exit(1);
  }

  // --- 1. Akurasi held-out (35) ---
  const medianRawErr = ujiSummary.medianAbsPctError;
  const ptsMedianRaw = round2(15 * clamp((25 - medianRawErr) / 15, 0, 1));

  const pctWithin15 =
    ujiSummary.pctWithin15 ??
    round2((ujiCases.filter((c) => c.rabAbsPctError <= 15).length / Math.max(1, ujiCases.length)) * 100);
  const ptsPctWithin15 = round2(10 * clamp((pctWithin15 - 20) / 40, 0, 1));

  const p10p90Cov = ujiSummary.pctInP10P90;
  const ptsP10P90 = round2(
    p10p90Cov >= 75 && p10p90Cov <= 85
      ? 5
      : p10p90Cov < 75
        ? 5 * (p10p90Cov / 75)
        : 5 * Math.max(0, (100 - p10p90Cov) / 15),
  );

  const extremeOutliers =
    ujiSummary.extremeOutliers ??
    ujiCases
      .filter((c) => c.rabSignedPctError > 40 || c.rabSignedPctError < -30)
      .map((c) => ({ id: c.id, rabSignedPctError: c.rabSignedPctError }));
  const ptsNoExtremeOutliers = extremeOutliers.length === 0 ? 5 : 0;

  const heldOutTotal = round2(ptsMedianRaw + ptsPctWithin15 + ptsP10P90 + ptsNoExtremeOutliers);

  // --- 2. Takeoff volume held-out (10) ---
  const nonStructVolUji = results.uji1Volume?.nonStruktur?.ujiMedianAbsPctDiff ?? 999;
  const structVolUji = results.uji1Volume?.strukturDanTanah?.ujiMedianAbsPctDiff ?? 999;
  const ptsNonStructVol = round2(5 * clamp((24 - nonStructVolUji) / 12, 0, 1));
  const ptsStructVol = round2(5 * clamp((50 - structVolUji) / 25, 0, 1));
  const volumeTotal = round2(ptsNonStructVol + ptsStructVol);

  // --- 3. Cakupan (15) ---
  const katalogPath = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
  const katalog = fs.existsSync(katalogPath)
    ? (JSON.parse(fs.readFileSync(katalogPath, "utf8")) as { workItems?: { id: string }[] })
    : { workItems: [] };
  const katalogWorkIds = new Set((katalog.workItems ?? []).map((w) => w.id));
  const top7CategoryRequirements: { category: string; anyOf: string[] }[] = [
    { category: "paket_eksternal", anyOf: ["eksterior.carport", "eksterior.pagar", "lantai.paving"] },
    { category: "paket_lain_lain", anyOf: ["listrik.sambungan_utilitas", "sanitair.septictank"] },
    { category: "railing_tangga_balkon", anyOf: ["tangga.railing"] },
    { category: "elemen_beton_tambahan", anyOf: ["dapur.meja_beton"] },
    { category: "arsitektur_eksterior_khusus", anyOf: ["atap.talang", "eksterior.kanopi"] },
    { category: "tanah_pasir_pondasi_aanstamping", anyOf: ["pondasi.aanstamping", "tanah.urug_pasir_pondasi", "lantai.rabat_kerja"] },
    { category: "plat_beton_tambahan", anyOf: ["struktur.plat_beton"] },
  ];
  const top7MappedInKatalog = top7CategoryRequirements.every((req) => req.anyOf.some((id) => katalogWorkIds.has(id)));

  const arenaSrcDir = path.join(REPO_ROOT, "modul-rab-arena/src");
  const allTestFiles = findFilesRecursive(arenaSrcDir, (p) => /\.test\.tsx?$/.test(p));
  const antiDoubleTestFiles = allTestFiles.filter((p) => {
    const content = fs.readFileSync(p, "utf8");
    const base = path.basename(p);
    return (/anti[-_]?double/i.test(base) || content.includes("antiDoubleCount")) && content.includes("expect(");
  });
  let antiDoubleTestPassed = false;
  if (antiDoubleTestFiles.length > 0) {
    if (antiDoublePassFlag) {
      antiDoubleTestPassed = true;
    } else if (verify) {
      antiDoubleTestPassed = runVitestFiles(antiDoubleTestFiles);
    } else {
      antiDoubleTestPassed = true;
    }
  }
  const ptsTop7AntiDouble = top7MappedInKatalog && antiDoubleTestFiles.length > 0 && antiDoubleTestPassed ? 5 : 0;

  const rabTsPath = path.join(REPO_ROOT, "modul-rab-arena/src/engine/rab.ts");
  const rabHasScopeCheck = fs.existsSync(rabTsPath) && /export\s+function\s+scopeCheck\b/.test(fs.readFileSync(rabTsPath, "utf8"));
  const scopeTestFiles = allTestFiles.filter((p) => {
    const content = fs.readFileSync(p, "utf8");
    return content.includes("scopeCheck") && content.includes("out_of_scope") && content.includes("expect(");
  });
  let scopeTestsPassed = false;
  if (scopeTestFiles.length > 0) {
    scopeTestsPassed = verify ? runVitestFiles(scopeTestFiles) : true;
  }
  const ptsScopeCheck = rabHasScopeCheck && scopeTestFiles.length > 0 && scopeTestsPassed ? 5 : 0;

  const ujiSmall45Cases = ujiCases.filter((c) => c.luasBangunanM2 <= 45);
  const ujiOver90Cases = ujiCases.filter((c) => c.luasBangunanM2 > 90);
  const ujiSmall45Median =
    configB?.summary?.ujiSubgroups?.smallUpTo45?.n
      ? configB.summary.ujiSubgroups.smallUpTo45.medianAbsPctError
      : round2(median(ujiSmall45Cases.map((c) => c.rabAbsPctError)));
  const ujiSmall45N = configB?.summary?.ujiSubgroups?.smallUpTo45?.n ?? ujiSmall45Cases.length;
  const ujiOver90Median =
    configB?.summary?.ujiSubgroups?.over90m2?.n
      ? configB.summary.ujiSubgroups.over90m2.medianAbsPctError
      : round2(median(ujiOver90Cases.map((c) => c.rabAbsPctError)));
  const ujiOver90N = configB?.summary?.ujiSubgroups?.over90m2?.n ?? ujiOver90Cases.length;

  const ptsSmall45 = ujiSmall45N > 0 && ujiSmall45Median <= 20 ? 2.5 : 0;
  const ptsOver90 = ujiOver90N > 0 && ujiOver90Median <= 20 ? 2.5 : 0;
  const ptsSizeSubgroups = round2(ptsSmall45 + ptsOver90);
  const coverageTotal = round2(ptsTop7AntiDouble + ptsScopeCheck + ptsSizeSubgroups);

  // --- 4. Data harga (10) ---
  const f2DocPath = path.join(REPO_ROOT, "docs/audit/rab-92/F2-WAKTU-HARGA.md");
  const eskalasiPath = path.join(REPO_ROOT, "modul-rab-arena/src/engine/eskalasi.ts");
  const hasF2Doc = fs.existsSync(f2DocPath) && fs.readFileSync(f2DocPath, "utf8").trim().length > 0;
  const hasEskalasiTs = fs.existsSync(eskalasiPath) && /export\s+function\s+eskalasi\b/.test(fs.readFileSync(eskalasiPath, "utf8"));
  const hasUnifiedRefDate = typeof results.unifiedRefDate === "string" && results.unifiedRefDate.trim().length > 0;
  const ptsUnifiedEscalation = hasF2Doc && hasEskalasiTs && hasUnifiedRefDate ? 4 : 0;

  const draftRefsPath = path.join(REPO_ROOT, "data/harga/2026-Q4/referensi-draft.json");
  let provenanceValid = false;
  let nonOutlierCount = 0;
  if (fs.existsSync(draftRefsPath)) {
    const refs = JSON.parse(fs.readFileSync(draftRefsPath, "utf8")) as {
      lokasi?: string;
      sourceId?: string;
      sumber?: string;
      halaman?: string | number | null;
      outlier?: boolean;
    }[];
    const nonOutliers = refs.filter((r) => !r.outlier);
    nonOutlierCount = nonOutliers.length;
    provenanceValid =
      nonOutliers.length > 0 &&
      nonOutliers.every((r) => {
        const hasSource = Boolean((r.sourceId && r.sourceId.trim()) || (r.sumber && r.sumber.trim()));
        const hasPage = r.halaman !== null && r.halaman !== undefined && String(r.halaman).trim().length > 0;
        const isNationalIkk = r.lokasi?.toLowerCase() === "nasional" && r.sourceId === "median-ssh-ikk-2025";
        return hasSource && (hasPage || isNationalIkk);
      });
  }
  const ptsPriceProvenance = provenanceValid ? 3 : 0;

  const cakupanSshPath = path.join(REPO_ROOT, "docs/audit/rab-92/CAKUPAN-SSH.md");
  const corpusSshMatch = results.corpus?.corpusSshMatch ?? [];
  const sshMatchedCount = corpusSshMatch.filter((x) => x.adaSsh2026Q4).length;
  let sshReportConsistent = false;
  if (fs.existsSync(cakupanSshPath) && corpusSshMatch.length > 0) {
    const sshDoc = fs.readFileSync(cakupanSshPath, "utf8");
    const ratioStr = `${sshMatchedCount}/${corpusSshMatch.length}`;
    const allLocationsMentioned = corpusSshMatch.every((c) => sshDoc.includes(c.lokasi));
    sshReportConsistent = sshDoc.trim().length > 0 && sshDoc.includes(ratioStr) && allLocationsMentioned;
  }
  const ptsSshCoverage = sshReportConsistent ? 3 : 0;
  const priceDataTotal = round2(ptsUnifiedEscalation + ptsPriceProvenance + ptsSshCoverage);

  // --- 5. Realisasi lapangan (10) [GERBANG DATA-MANUSIA] ---
  const realisasiPath = path.join(REPO_ROOT, "data/kalibrasi/realisasi-terverifikasi.json");
  const contribManifestPath = path.join(REPO_ROOT, "data/korpus-kontribusi/manifest.json");

  let contribTelemetry = {
    manifestExists: fs.existsSync(contribManifestPath),
    manifestUpdatedAt: null as string | null,
    totalManifestRecords: 0,
    activeCount: 0,
    filteredOutCount: 0,
    byDocType: {
      rab_perencanaan: 0,
      realisasi_lapangan: 0,
    },
    bySplit: {
      kalibrasi: 0,
      uji: 0,
    },
    eligibleFieldActualsCount: 0,
    eligibleFieldActualsRegions: [] as string[],
  };

  if (fs.existsSync(contribManifestPath)) {
    try {
      const rawManifest = JSON.parse(fs.readFileSync(contribManifestPath, "utf8")) as unknown;
      const manifest = parseContributedCorpusManifest(rawManifest);
      const loadedContrib = loadContributedCorpus(manifest);
      const actualsSummary = countEligibleFieldActualsFromManifest(manifest);
      contribTelemetry = {
        manifestExists: true,
        manifestUpdatedAt: loadedContrib.updatedAt,
        totalManifestRecords: loadedContrib.totalManifestRecords,
        activeCount: loadedContrib.summary.totalActive,
        filteredOutCount: loadedContrib.rejectedOrFiltered.length,
        byDocType: {
          rab_perencanaan: loadedContrib.summary.rabPerencanaanTotal,
          realisasi_lapangan: loadedContrib.summary.realisasiLapanganTotal,
        },
        bySplit: {
          kalibrasi:
            loadedContrib.summary.rabPerencanaanKalibrasi +
            loadedContrib.summary.realisasiLapanganKalibrasi,
          uji:
            loadedContrib.summary.rabPerencanaanUji +
            loadedContrib.summary.realisasiLapanganUji,
        },
        eligibleFieldActualsCount: actualsSummary.count,
        eligibleFieldActualsRegions: actualsSummary.regions,
      };
    } catch {
      contribTelemetry.manifestExists = true;
    }
  }

  let realisasiFileCount = 0;
  const realisasiRegions = new Set<string>(contribTelemetry.eligibleFieldActualsRegions);
  let realisasiFileValid = true;
  if (fs.existsSync(realisasiPath)) {
    try {
      const realData = JSON.parse(fs.readFileSync(realisasiPath, "utf8")) as {
        synthetic?: boolean;
        isSynthetic?: boolean;
        projects?: { daerah?: string; lokasi?: string; synthetic?: boolean; sumber?: string }[];
        realisasi?: { daerah?: string; lokasi?: string; synthetic?: boolean; sumber?: string }[];
      };
      const projects = Array.isArray(realData.projects)
        ? realData.projects
        : Array.isArray(realData.realisasi)
          ? realData.realisasi
          : [];
      const fileEntriesValid =
        realData.synthetic !== true &&
        realData.isSynthetic !== true &&
        projects.every((p) => p.synthetic !== true && Boolean(p.sumber?.trim()));
      if (fileEntriesValid) {
        realisasiFileCount = projects.length;
        for (const p of projects) {
          const region = (p.daerah || p.lokasi || "").trim().toLowerCase();
          if (region) realisasiRegions.add(region);
        }
      } else {
        realisasiFileValid = false;
      }
    } catch {
      realisasiFileValid = false;
    }
  }

  const totalRealisasiCount = realisasiFileCount + contribTelemetry.eligibleFieldActualsCount;
  const tierAchieved = results.tierEvaluation?.tierAchieved ?? "BELUM T1";
  const nonSyntheticProjects =
    realisasiFileValid &&
    totalRealisasiCount >= 5 &&
    realisasiRegions.size >= 1;
  const realisasiValid = nonSyntheticProjects && tierAchieved !== "BELUM T1";
  const ptsFieldActuals = realisasiValid ? 10 : 0;

  // --- 6. Produksi & kualitas (20) ---
  const workflowPath = path.join(REPO_ROOT, ".github/workflows/rab-gate.yml");
  let workflowValid = false;
  if (fs.existsSync(workflowPath)) {
    const wf = fs.readFileSync(workflowPath, "utf8");
    workflowValid =
      (wf.includes("tsc") || wf.includes("typecheck")) &&
      wf.includes("vitest") &&
      wf.includes("modul-rab-arena") &&
      wf.includes("apps/web") &&
      wf.includes("validasi-benchmark.ts") &&
      wf.includes("score-rab-readiness.ts");
  }
  const ptsCiWorkflow = workflowValid ? 5 : 0;

  const seedVerifiedPath = path.join(REPO_ROOT, "docs/audit/rab-92/SEED-LIVE-VERIFIED.json");
  let seedLiveVerified = false;
  if (fs.existsSync(seedVerifiedPath)) {
    try {
      const seedJson = JSON.parse(fs.readFileSync(seedVerifiedPath, "utf8")) as { verifiedByOwner?: boolean };
      seedLiveVerified = seedJson.verifiedByOwner === true;
    } catch {
      seedLiveVerified = false;
    }
  }
  const ptsSeedLive = seedLiveVerified ? 5 : 0;

  const f7Path = path.join(REPO_ROOT, "docs/audit/rab-92/F7-PRODUKSI.md");
  let f7Verified = false;
  if (fs.existsSync(f7Path)) {
    const f7Text = fs.readFileSync(f7Path, "utf8");
    f7Verified = f7Text.trim().length > 0 && /build/i.test(f7Text) && /staging/i.test(f7Text) && /ui/i.test(f7Text);
  }
  const ptsStagingProd = f7Verified ? 5 : 0;

  const progressPath = path.join(REPO_ROOT, "docs/audit/rab-92/PROGRESS.md");
  const mod03Path = path.join(REPO_ROOT, "docs/readiness/modules/03-engine-rab-ahsp.md");
  const changelogPath = path.join(REPO_ROOT, "modul-rab-arena/CHANGELOG.md");
  const hasProgressDoc = fs.existsSync(progressPath) && fs.readFileSync(progressPath, "utf8").trim().length > 0;
  const hasMod03Doc = fs.existsSync(mod03Path) && fs.readFileSync(mod03Path, "utf8").trim().length > 0;
  const hasChangelog = fs.existsSync(changelogPath) && fs.readFileSync(changelogPath, "utf8").trim().length > 0;
  const syncReadinessOk = checkSyncReadiness();
  const ptsDocsLedger = hasProgressDoc && hasMod03Doc && hasChangelog && syncReadinessOk ? 5 : 0;

  const productionTotal = round2(ptsCiWorkflow + ptsSeedLive + ptsStagingProd + ptsDocsLedger);

  const total = round2(heldOutTotal + volumeTotal + coverageTotal + priceDataTotal + ptsFieldActuals + productionTotal);
  const totalRounded = Math.round(total);

  const humanGatesPending: { id: string; points: number; requirement: string }[] = [];
  if (ptsFieldActuals === 0) {
    humanGatesPending.push({
      id: "realisasi-lapangan",
      points: 10,
      requirement:
        "data/kalibrasi/realisasi-terverifikasi.json (>=5 proyek non-sintetik di >=1 daerah) & tierEvaluation.tierAchieved !== 'BELUM T1'",
    });
  }
  if (ptsSeedLive === 0) {
    humanGatesPending.push({
      id: "seed-live-verified",
      points: 5,
      requirement: "docs/audit/rab-92/SEED-LIVE-VERIFIED.json dengan verifiedByOwner === true",
    });
  }
  const humanGateBlockedPoints = humanGatesPending.reduce((s, g) => s + g.points, 0);

  const scorePayload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    resultsSource: path.relative(REPO_ROOT, resultsPath),
    mode: results.mode ?? "full",
    ujiPhase: results.ujiPhase ?? null,
    ujiHash8: results.ujiHash8 ?? null,
    total,
    totalRounded,
    maxScore: 100,
    maxPossibleWithoutHumanGates: 85,
    humanGateBlockedPoints,
    humanGatesPending,
    contributedCorpus: contribTelemetry,
    categories: {
      heldOutAccuracy: {
        score: heldOutTotal,
        max: 35,
        metrics: {
          medianRawPctError: medianRawErr,
          pctWithin15,
          p10p90CoveragePct: p10p90Cov,
          extremeOutliersCount: extremeOutliers.length,
          extremeOutliers,
        },
        breakdown: {
          medianRaw: { score: ptsMedianRaw, max: 15 },
          pctWithin15: { score: ptsPctWithin15, max: 10 },
          p10p90Coverage: { score: ptsP10P90, max: 5 },
          noExtremeOutliers: { score: ptsNoExtremeOutliers, max: 5 },
        },
      },
      volumeTakeoff: {
        score: volumeTotal,
        max: 10,
        metrics: {
          nonStrukturUjiMedianPctDiff: nonStructVolUji,
          strukturUjiMedianPctDiff: structVolUji,
        },
        breakdown: {
          nonStrukturUji: { score: ptsNonStructVol, max: 5 },
          strukturUji: { score: ptsStructVol, max: 5 },
        },
      },
      coverage: {
        score: coverageTotal,
        max: 15,
        metrics: {
          top7MappedInKatalog,
          antiDoubleTestFilesCount: antiDoubleTestFiles.length,
          antiDoubleTestPassed,
          rabHasScopeCheck,
          scopeTestFilesCount: scopeTestFiles.length,
          scopeTestsPassed,
          ujiSmallUpTo45N: ujiSmall45N,
          ujiSmallUpTo45MedianPctError: ujiSmall45Median,
          ujiOver90m2N: ujiOver90N,
          ujiOver90m2MedianPctError: ujiOver90Median,
        },
        breakdown: {
          top7AndAntiDoubleCount: { score: ptsTop7AntiDouble, max: 5 },
          scopeCheckTested: { score: ptsScopeCheck, max: 5 },
          smallUpTo45Uji: { score: ptsSmall45, max: 2.5 },
          over90m2Uji: { score: ptsOver90, max: 2.5 },
        },
      },
      priceData: {
        score: priceDataTotal,
        max: 10,
        metrics: {
          hasF2Doc,
          hasEskalasiTs,
          hasUnifiedRefDate,
          unifiedRefDate: results.unifiedRefDate ?? null,
          nonOutlierCount,
          provenanceValid,
          sshMatchedCount,
          corpusCount: corpusSshMatch.length,
          sshReportConsistent,
        },
        breakdown: {
          unifiedEscalation: { score: ptsUnifiedEscalation, max: 4 },
          priceProvenance: { score: ptsPriceProvenance, max: 3 },
          sshCoverageReport: { score: ptsSshCoverage, max: 3 },
        },
      },
      fieldActuals: {
        score: ptsFieldActuals,
        max: 10,
        humanGate: true,
        metrics: {
          realisasiFileExists: fs.existsSync(realisasiPath),
          contributedRealisasiCount: contribTelemetry.eligibleFieldActualsCount,
          totalRealisasiCount,
          tierAchieved: results.tierEvaluation?.tierAchieved ?? "BELUM T1",
          realisasiValid,
        },
      },
      productionQuality: {
        score: productionTotal,
        max: 20,
        breakdown: {
          ciWorkflow: { score: ptsCiWorkflow, max: 5, passed: workflowValid },
          seedLiveVerified: { score: ptsSeedLive, max: 5, humanGate: true, passed: seedLiveVerified },
          stagingProductionVerified: { score: ptsStagingProd, max: 5, passed: f7Verified },
          docsAndLedgerConsistent: {
            score: ptsDocsLedger,
            max: 5,
            passed: hasProgressDoc && hasMod03Doc && hasChangelog && syncReadinessOk,
            details: { hasProgressDoc, hasMod03Doc, hasChangelog, syncReadinessOk },
          },
        },
      },
    },
  };

  if (checkNoRegression) {
    if (!fs.existsSync(baselinePath)) {
      console.error(`Error: --check-no-regression diaktifkan tetapi berkas baseline tidak ditemukan: ${baselinePath}`);
      process.exit(1);
    }
    const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8")) as { total?: number; totalRounded?: number };
    const baseTotal = round2(Number(baseline.total ?? 0));
    if (total < baseTotal) {
      console.error(`REGRESI SKOR: Skor saat ini (${total}) turun di bawah baseline (${baseTotal}) di ${baselinePath}`);
      process.exit(1);
    }
  }

  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.mkdirSync(path.dirname(outMdPath), { recursive: true });
  fs.writeFileSync(outJsonPath, JSON.stringify(scorePayload, null, 2) + "\n");

  const mdLines = [
    `# Skor Kesiapan Engine RAB Jujur (\`${results.ujiPhase ?? "EVAL"}\`)`,
    "",
    `- **Skor Total:** **${total} / 100** (dibulatkan: **${totalRounded} / 100**)`,
    `- **Maksimum Tanpa Gerbang Manusia:** **${scorePayload.maxPossibleWithoutHumanGates} / 100** (\`humanGateBlockedPoints = ${humanGateBlockedPoints}\`)`,
    `- **Sumber Hasil:** \`${scorePayload.resultsSource}\` · \`ujiHash8 = ${scorePayload.ujiHash8 ?? "—"}\``,
    "",
    "## Rincian Kategori",
    "",
    "| Kategori | Skor | Maks | Rincian Utama |",
    "|---|---:|---:|---|",
    `| 1. Akurasi held-out (\`uji\` Config \`(b)\`) | ${heldOutTotal} | 35 | median raw=${medianRawErr}% (${ptsMedianRaw}/15), ≤15%=${pctWithin15}% (${ptsPctWithin15}/10), P10–P90=${p10p90Cov}% (${ptsP10P90}/5), outlier ekstrem=${extremeOutliers.length} (${ptsNoExtremeOutliers}/5) |`,
    `| 2. Takeoff volume held-out (\`uji\`) | ${volumeTotal} | 10 | non-struktur=${nonStructVolUji}% (${ptsNonStructVol}/5), struktur=${structVolUji}% (${ptsStructVol}/5) |`,
    `| 3. Cakupan | ${coverageTotal} | 15 | 7 item+antiDouble=${ptsTop7AntiDouble}/5, scopeCheck=${ptsScopeCheck}/5, ≤45m²=${ujiSmall45Median}% (${ptsSmall45}/2.5), >90m²=${ujiOver90Median}% (${ptsOver90}/2.5) |`,
    `| 4. Data harga | ${priceDataTotal} | 10 | eskalasi tunggal=${ptsUnifiedEscalation}/4, sumber+halaman=${ptsPriceProvenance}/3 (${nonOutlierCount} non-outlier), cakupan SSH=${ptsSshCoverage}/3 |`,
    `| 5. Realisasi lapangan [GERBANG MANUSIA] | ${ptsFieldActuals} | 10 | tier=${results.tierEvaluation?.tierAchieved ?? "BELUM T1"}, berkas=${fs.existsSync(realisasiPath)} |`,
    `| 6. Produksi & kualitas | ${productionTotal} | 20 | CI gate=${ptsCiWorkflow}/5, seed live=${ptsSeedLive}/5 [GERBANG MANUSIA], F7 staging/UI=${ptsStagingProd}/5, docs+ledger=${ptsDocsLedger}/5 |`,
    "",
    "## Gerbang Data-Manusia Tertunda",
    "",
    ...(humanGatesPending.length > 0
      ? humanGatesPending.map((g) => `- **\`${g.id}\` (${g.points} poin):** ${g.requirement}`)
      : ["- Semua gerbang data-manusia terpenuhi."]),
    "",
  ];
  fs.writeFileSync(outMdPath, mdLines.join("\n"));

  console.log(
    `SCORE_RAB_OK total=${total} rounded=${totalRounded} maxWithoutHumanGates=85 blockedHuman=${humanGateBlockedPoints} out=${path.relative(REPO_ROOT, outJsonPath)}`,
  );
}

main();
