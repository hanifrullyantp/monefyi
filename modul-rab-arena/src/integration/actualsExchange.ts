import type { ActualRecord, Finishing, Project } from "../data/types";

export const T1_MIN_PROJECTS_PER_REGION = 5;
export const T2_MIN_PROJECTS_TOTAL = 10;
export const T2_MIN_REGIONS = 2;

export const REALISASI_CSV_TEMPLATE =
  "nama_proyek,daerah,luas,lantai,finishing,rab_total,actual_total,sumber,aktual_tanah_pondasi,aktual_struktur,aktual_dinding\n";

export const REALISASI_JSON_TEMPLATE = JSON.stringify(
  {
    schemaVersion: 1,
    synthetic: false,
    projects: [],
  },
  null,
  2,
);

export interface ExportedRealisasiProject {
  id: string;
  projectId: string;
  namaProyek: string;
  daerah: string;
  lokasi: string;
  luas: number;
  lantai: number;
  finishing: Finishing;
  rabTotal: number;
  actualTotal: number;
  sumber: string;
  tanggal: string;
  synthetic: false;
  perPaket: Record<string, number>;
  estimatePerPaket?: Record<string, number>;
}

export interface VerifiedRealisasiEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  synthetic: false;
  projects: ExportedRealisasiProject[];
}

export interface RegionReadinessSummary {
  key: string;
  location: string;
  count: number;
  withPackagesCount: number;
  readyT1: boolean;
}

export interface CalibrationReadinessSummary {
  verifiedRecords: ActualRecord[];
  unverifiedCount: number;
  syntheticRejectedCount: number;
  byRegion: RegionReadinessSummary[];
  bestRegion: RegionReadinessSummary | null;
  regionsReadyT1: number;
  t1Ready: boolean;
  t1Label: string;
  t2Ready: boolean;
  t2Label: string;
  activeRegion: {
    location: string;
    count: number;
    withPackagesCount: number;
    readyT3: boolean;
    t3Label: string;
  };
}

export function actualTotalOf(record: ActualRecord): number {
  if (typeof record.actualTotal === "number" && Number.isFinite(record.actualTotal) && record.actualTotal > 0) {
    return Math.round(record.actualTotal);
  }
  return Object.values(record.perPaket ?? {}).reduce((sum, v) => sum + (Number.isFinite(v) && v > 0 ? Math.round(v) : 0), 0);
}

export function rabTotalOf(record: ActualRecord): number {
  const estTotal = record.estimateAtRecord?.total;
  if (typeof estTotal === "number" && Number.isFinite(estTotal) && estTotal > 0) {
    return Math.round(estTotal);
  }
  return Object.values(record.estimateAtRecord?.perPaket ?? {}).reduce(
    (sum, v) => sum + (Number.isFinite(v) && v > 0 ? Math.round(v) : 0),
    0,
  );
}

export function isVerifiedRealisasiRecord(record: ActualRecord): boolean {
  if (record.synthetic === true) return false;
  if (!record.sumber || !record.sumber.trim()) return false;
  const loc = (record.context?.location ?? "").trim();
  if (!loc || loc === "—" || loc === "Tidak tercatat") return false;
  if (!Number.isFinite(record.context?.area) || record.context.area <= 0) return false;
  if (!Number.isFinite(record.context?.floors) || record.context.floors < 1) return false;
  return actualTotalOf(record) > 0 && rabTotalOf(record) > 0;
}

export function summarizeCalibrationReadiness(
  records: ActualRecord[],
  activeLocation?: string,
): CalibrationReadinessSummary {
  const verifiedRecords: ActualRecord[] = [];
  let syntheticRejectedCount = 0;
  let unverifiedCount = 0;

  for (const r of records) {
    if (r.synthetic === true) {
      syntheticRejectedCount += 1;
      continue;
    }
    if (isVerifiedRealisasiRecord(r)) {
      verifiedRecords.push(r);
    } else {
      unverifiedCount += 1;
    }
  }

  const regionMap = new Map<string, RegionReadinessSummary>();
  for (const r of verifiedRecords) {
    const location = r.context.location.trim();
    const key = location.toLowerCase();
    const hasPackages = Object.keys(r.perPaket ?? {}).length > 0;
    const prev = regionMap.get(key);
    if (prev) {
      prev.count += 1;
      if (hasPackages) prev.withPackagesCount += 1;
      prev.readyT1 = prev.count >= T1_MIN_PROJECTS_PER_REGION;
    } else {
      regionMap.set(key, {
        key,
        location,
        count: 1,
        withPackagesCount: hasPackages ? 1 : 0,
        readyT1: false,
      });
    }
  }

  const byRegion = [...regionMap.values()].sort(
    (a, b) => b.count - a.count || a.location.localeCompare(b.location, "id-ID"),
  );
  const bestRegion = byRegion[0] ?? null;
  const regionsReadyT1 = byRegion.filter((r) => r.readyT1).length;
  const t1Ready = regionsReadyT1 >= 1;

  let t1Label = `BELUM T1 (0/${T1_MIN_PROJECTS_PER_REGION} proyek nyata di 1 daerah)`;
  if (t1Ready && bestRegion) {
    t1Label = `Siap T1 (${bestRegion.count}/${T1_MIN_PROJECTS_PER_REGION} proyek)`;
  } else if (bestRegion && bestRegion.count > 0) {
    t1Label = `BELUM T1 (${bestRegion.count}/${T1_MIN_PROJECTS_PER_REGION} proyek nyata di ${bestRegion.location})`;
  }

  const t2Ready = regionsReadyT1 >= T2_MIN_REGIONS && verifiedRecords.length >= T2_MIN_PROJECTS_TOTAL;
  const t2Label = t2Ready
    ? `Siap T2 (${verifiedRecords.length}/${T2_MIN_PROJECTS_TOTAL} proyek · ${regionsReadyT1} daerah)`
    : `BELUM T2 (${verifiedRecords.length}/${T2_MIN_PROJECTS_TOTAL} proyek · ${regionsReadyT1}/${T2_MIN_REGIONS} daerah ≥${T1_MIN_PROJECTS_PER_REGION})`;

  const trimmedActive = (activeLocation ?? "").trim();
  const activeLocDisplay = trimmedActive && trimmedActive !== "—" ? trimmedActive : bestRegion?.location ?? "—";
  const matchedActive =
    activeLocDisplay !== "—" ? regionMap.get(activeLocDisplay.toLowerCase()) ?? null : null;
  const activeCount = matchedActive?.count ?? 0;
  const activeWithPkg = matchedActive?.withPackagesCount ?? 0;
  const readyT3 = activeCount >= T1_MIN_PROJECTS_PER_REGION;
  const t3Label = readyT3
    ? `Siap T3 (${activeCount}/${T1_MIN_PROJECTS_PER_REGION} proyek)`
    : `BELUM T3 (${activeCount}/${T1_MIN_PROJECTS_PER_REGION} proyek)`;

  return {
    verifiedRecords,
    unverifiedCount,
    syntheticRejectedCount,
    byRegion,
    bestRegion,
    regionsReadyT1,
    t1Ready,
    t1Label,
    t2Ready,
    t2Label,
    activeRegion: {
      location: activeLocDisplay,
      count: activeCount,
      withPackagesCount: activeWithPkg,
      readyT3,
      t3Label,
    },
  };
}

export function buildVerifiedRealisasiPayload(
  records: ActualRecord[],
  projects: Project[] = [],
): { payload: VerifiedRealisasiEnvelope; skippedCount: number } {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const verified = records.filter(isVerifiedRealisasiRecord);
  const exported: ExportedRealisasiProject[] = verified.map((r) => {
    const linked = projectMap.get(r.projectId);
    const loc = r.context.location.trim();
    const estPkg = r.estimateAtRecord?.perPaket ?? {};
    return {
      id: r.id,
      projectId: r.projectId,
      namaProyek: r.projectName?.trim() || linked?.name || `Proyek ${loc} ${r.context.area} m²`,
      daerah: loc,
      lokasi: loc,
      luas: r.context.area,
      lantai: r.context.floors,
      finishing: r.context.finishing,
      rabTotal: rabTotalOf(r),
      actualTotal: actualTotalOf(r),
      sumber: (r.sumber ?? "").trim(),
      tanggal: r.tanggal,
      synthetic: false,
      perPaket: { ...r.perPaket },
      ...(Object.keys(estPkg).length > 0 ? { estimatePerPaket: { ...estPkg } } : {}),
    };
  });

  return {
    payload: {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      synthetic: false,
      projects: exported,
    },
    skippedCount: records.length - exported.length,
  };
}

function parsePositiveInt(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.round(raw) : 0;
  const cleaned = String(raw ?? "").replace(/[^\d.-]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function parsePositiveNum(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? "").trim().replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizeFinishing(raw: unknown): Finishing | null {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "standar" || val === "menengah" || val === "premium") return val;
  return null;
}

function isTruthySynthetic(raw: unknown): boolean {
  if (raw === true || raw === 1) return true;
  const s = String(raw ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "ya" || s === "yes";
}

function parseNumberMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = parsePositiveInt(v);
    if (k.trim() && n > 0) out[k.trim()] = n;
  }
  return out;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseRealisasiImport(
  rawText: string,
  fileName = "",
): { records: ActualRecord[]; errors: string[]; kind: "json" | "csv" } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { records: [], errors: ["Konten impor kosong."], kind: fileName.toLowerCase().endsWith(".csv") ? "csv" : "json" };
  }

  const looksJson =
    fileName.toLowerCase().endsWith(".json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[");

  if (looksJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!parsed || typeof parsed !== "object") {
        return { records: [], errors: ["Struktur JSON tidak valid."], kind: "json" };
      }

      if (!Array.isArray(parsed)) {
        const envelope = parsed as Record<string, unknown>;
        if (isTruthySynthetic(envelope.synthetic) || isTruthySynthetic(envelope.isSynthetic)) {
          return {
            records: [],
            errors: ["Data sintetik (synthetic: true) ditolak. Hanya proyek realisasi lapangan nyata yang dapat diimpor."],
            kind: "json",
          };
        }
      }

      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as Record<string, unknown>).projects)
          ? ((parsed as Record<string, unknown>).projects as unknown[])
          : Array.isArray((parsed as Record<string, unknown>).realisasi)
            ? ((parsed as Record<string, unknown>).realisasi as unknown[])
            : [];

      if (items.length === 0) {
        return { records: [], errors: ["Array projects/realisasi kosong atau tidak ditemukan."], kind: "json" };
      }

      const records: ActualRecord[] = [];
      const errors: string[] = [];
      const baseTs = Date.now();

      items.forEach((rawItem, idx) => {
        const label = `Baris #${idx + 1}`;
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
          errors.push(`${label}: bukan objek proyek.`);
          return;
        }
        const item = rawItem as Record<string, unknown>;
        if (isTruthySynthetic(item.synthetic) || isTruthySynthetic(item.isSynthetic)) {
          errors.push(`${label}: data sintetik (synthetic: true) ditolak.`);
          return;
        }

        const ctx = (item.context && typeof item.context === "object" ? item.context : {}) as Record<string, unknown>;
        const estObj = (item.estimateAtRecord && typeof item.estimateAtRecord === "object"
          ? item.estimateAtRecord
          : {}) as Record<string, unknown>;

        const daerah = String(item.daerah ?? item.lokasi ?? item.location ?? ctx.location ?? "").trim();
        const luas = parsePositiveNum(item.luas ?? item.area ?? ctx.area);
        const lantai = Math.round(parsePositiveNum(item.lantai ?? item.floors ?? ctx.floors));
        const finishing = normalizeFinishing(item.finishing ?? ctx.finishing);
        const sumber = String(item.sumber ?? item.referensi ?? item.source ?? "").trim();

        const perPaket = parseNumberMap(item.perPaket);
        const estimatePerPaket = parseNumberMap(item.estimatePerPaket ?? estObj.perPaket);
        const sumPkgAct = Object.values(perPaket).reduce((s, v) => s + v, 0);
        const sumPkgEst = Object.values(estimatePerPaket).reduce((s, v) => s + v, 0);

        const actualTotal = parsePositiveInt(item.actualTotal ?? item.realisasi ?? item.aktualTotal ?? sumPkgAct);
        const rabTotal = parsePositiveInt(
          item.rabTotal ?? item.rab_total ?? item.rabFinal ?? item.estimasiTotal ?? estObj.total ?? sumPkgEst,
        );

        const rowErrors: string[] = [];
        if (!daerah) rowErrors.push("daerah/lokasi kosong");
        if (!(luas > 0)) rowErrors.push("luas harus > 0");
        if (!(lantai >= 1 && lantai <= 4)) rowErrors.push("lantai harus 1–4");
        if (!finishing) rowErrors.push("finishing harus standar/menengah/premium");
        if (!(rabTotal > 0)) rowErrors.push("rabTotal harus > 0");
        if (!(actualTotal > 0)) rowErrors.push("actualTotal harus > 0");
        if (!sumber) rowErrors.push("sumber/referensi wajib diisi");

        if (rowErrors.length > 0) {
          errors.push(`${label}: ${rowErrors.join(", ")}.`);
          return;
        }

        const id = String(item.id ?? "").trim() || `act-imp-${baseTs}-${idx + 1}`;
        const projectId = String(item.projectId ?? "").trim() || `ext-${baseTs}-${idx + 1}`;
        const projectName = String(item.namaProyek ?? item.projectName ?? item.nama ?? item.name ?? "").trim() || undefined;
        const tanggal = String(item.tanggal ?? "").trim() || new Date().toISOString();

        records.push({
          id,
          projectId,
          projectName,
          tanggal,
          perPaket,
          actualTotal,
          sumber,
          synthetic: false,
          estimateAtRecord: { total: rabTotal, perPaket: estimatePerPaket },
          context: { finishing: finishing!, location: daerah, area: luas, floors: lantai },
        });
      });

      return { records, errors, kind: "json" };
    } catch (err) {
      return {
        records: [],
        errors: [err instanceof Error ? `JSON tidak valid: ${err.message}` : "JSON tidak valid."],
        kind: "json",
      };
    }
  }

  // CSV parsing
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { records: [], errors: ["CSV membutuhkan minimal header dan 1 baris data."], kind: "csv" };
  }
  const sep = lines[0].includes(";") ? ";" : ",";
  const headers = splitCsvLine(lines[0], sep).map((h) =>
    h
      .toLowerCase()
      .replace(/[\s-]+/g, "_")
      .replace(/^"|"$/g, ""),
  );

  const pick = (rec: Record<string, string>, aliases: string[]): string => {
    for (const key of aliases) {
      if (rec[key] !== undefined && rec[key] !== "") return rec[key];
    }
    return "";
  };

  const hasAny = (aliases: string[]) => aliases.some((a) => headers.includes(a));
  const missingCols: string[] = [];
  if (!hasAny(["daerah", "lokasi", "location"])) missingCols.push("daerah/lokasi");
  if (!hasAny(["luas", "area"])) missingCols.push("luas");
  if (!hasAny(["lantai", "floors"])) missingCols.push("lantai");
  if (!hasAny(["finishing"])) missingCols.push("finishing");
  if (!hasAny(["rab_total", "rabtotal", "rab_final", "estimasi", "estimasi_total", "rab"])) missingCols.push("rab_total");
  if (!hasAny(["actual_total", "actualtotal", "realisasi", "aktual", "aktual_total"])) missingCols.push("actual_total");
  if (!hasAny(["sumber", "referensi", "source"])) missingCols.push("sumber");

  if (missingCols.length > 0) {
    return {
      records: [],
      errors: [`Kolom CSV wajib belum lengkap: ${missingCols.join(", ")}.`],
      kind: "csv",
    };
  }

  const aktualCols = headers.filter((h) => h.startsWith("aktual_") && h !== "aktual_total");
  const estimasiCols = headers.filter((h) => h.startsWith("estimasi_") && h !== "estimasi_total");
  const records: ActualRecord[] = [];
  const errors: string[] = [];
  const baseTs = Date.now();

  lines.slice(1).forEach((line, idx) => {
    const rowNum = idx + 2;
    const cells = splitCsvLine(line, sep);
    const rec = Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""]));

    if (isTruthySynthetic(pick(rec, ["synthetic", "is_synthetic"]))) {
      errors.push(`Baris ${rowNum}: data sintetik (synthetic: true) ditolak.`);
      return;
    }

    const daerah = pick(rec, ["daerah", "lokasi", "location"]).trim();
    const luas = parsePositiveNum(pick(rec, ["luas", "area"]));
    const lantai = Math.round(parsePositiveNum(pick(rec, ["lantai", "floors"])));
    const finishing = normalizeFinishing(pick(rec, ["finishing"]));
    const sumber = pick(rec, ["sumber", "referensi", "source"]).trim();
    const projectName = pick(rec, ["nama_proyek", "nama", "name", "project_name"]).trim() || undefined;
    const tanggal = pick(rec, ["tanggal", "date"]).trim() || new Date().toISOString();

    const perPaket: Record<string, number> = {};
    for (const col of aktualCols) {
      const val = parsePositiveInt(rec[col]);
      if (val > 0) perPaket[col.slice("aktual_".length)] = val;
    }
    const estimatePerPaket: Record<string, number> = {};
    for (const col of estimasiCols) {
      const val = parsePositiveInt(rec[col]);
      if (val > 0) estimatePerPaket[col.slice("estimasi_".length)] = val;
    }

    const sumPkgAct = Object.values(perPaket).reduce((s, v) => s + v, 0);
    const sumPkgEst = Object.values(estimatePerPaket).reduce((s, v) => s + v, 0);
    const rabTotal = parsePositiveInt(
      pick(rec, ["rab_total", "rabtotal", "rab_final", "estimasi", "estimasi_total", "rab"]) || sumPkgEst,
    );
    const actualTotal = parsePositiveInt(
      pick(rec, ["actual_total", "actualtotal", "realisasi", "aktual", "aktual_total"]) || sumPkgAct,
    );

    const rowErrors: string[] = [];
    if (!daerah) rowErrors.push("daerah/lokasi kosong");
    if (!(luas > 0)) rowErrors.push("luas harus > 0");
    if (!(lantai >= 1 && lantai <= 4)) rowErrors.push("lantai harus 1–4");
    if (!finishing) rowErrors.push("finishing harus standar/menengah/premium");
    if (!(rabTotal > 0)) rowErrors.push("rab_total harus > 0");
    if (!(actualTotal > 0)) rowErrors.push("actual_total harus > 0");
    if (!sumber) rowErrors.push("sumber wajib diisi");

    if (rowErrors.length > 0) {
      errors.push(`Baris ${rowNum}: ${rowErrors.join(", ")}.`);
      return;
    }

    records.push({
      id: `act-csv-${baseTs}-${idx + 1}`,
      projectId: `ext-csv-${baseTs}-${idx + 1}`,
      projectName,
      tanggal,
      perPaket,
      actualTotal,
      sumber,
      synthetic: false,
      estimateAtRecord: { total: rabTotal, perPaket: estimatePerPaket },
      context: { finishing: finishing!, location: daerah, area: luas, floors: lantai },
    });
  });

  return { records, errors, kind: "csv" };
}
