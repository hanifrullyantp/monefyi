import { CONFIG, PACKAGE_LABELS, PACKAGE_SCHEDULE, indexForJenis } from "../data/config";
import type {
  Analisis, AppSettings, AuditKomponen, BoqItem, BuildingModel, CalibrationFactors, Catalog, ConfidenceLabel,
  Komponen, KomponenJenis, MaterialPriceIndexPoint, PackageBreakdown, PriceBookEntry, PriceReference, Project,
  RabResult, RegionIndexEntry, RekapRow, ScenarioVersion, WorkItem,
} from "../data/types";
import { createPriceResolverIndex, resolveKomponen } from "./priceResolver";
import { SPEC_GROUPS, materialFactorsFor, facadeCostElements } from "../data/spec";
import { hargaBersumber, jenisAnalisisOf, normalizeKomponen } from "../data/komponenSource";
import type { FacadeSpec, SpecGroupKey, SpecState } from "../data/types";
import { deriveGeometry, formulaVariables } from "../geometry/derived";
import { computeStructuralTakeoff } from "../geometry/structuralTakeoff";
import { computeSmkk, smkkToAuditRows } from "./smkk";
import { computePricing, computeRap, type PricingPolicy, type RapConfig } from "./pricing";
import { evaluateFormula } from "./formula";
import { lineAmount, roundVolume } from "./money";
import { mulberry32 } from "./prng";
import { runChecks } from "./checks";
import { buildMepBoqExtraItems } from "../mep/mepTakeoff";

/* ============ Harga satuan dari analisis ============ */

export interface UnitPriceOptions {
  location: string;
  /** Faktor pengali hasil kalibrasi yang disetujui (default 1). */
  factor?: number;
  /** Faktor produktivitas tenaga (kalibrasi, default 1). */
  tenagaFactor?: number;
  materialFactor?: number;
  /** 1 + (overhead+profit)/100 bila mode dalam_harga. */
  uplift?: number;
  now?: Date;
}

export function isStale(tanggal: string, months: number, now: Date = new Date()): boolean {
  const t = new Date(tanggal).getTime();
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t > months * 30.44 * 24 * 3600 * 1000;
}

export function koefTerverifikasi(analysis?: Analisis): boolean {
  if (!analysis) return false;
  if (analysis.keyakinan !== "terverifikasi") return false;
  if (analysis.verifikasiMetode !== "per_analisis") return false;
  if (jenisAnalisisOf(analysis) === "komposit") return false;
  const hal = analysis.sumber?.halaman;
  return typeof hal === "string" ? hal.trim().length > 0 : Boolean(hal);
}

/**
 * Harga satuan = round( Σ(koefisien × (1+waste) × harga komponen × indeks wilayah[jenis]) × faktor × uplift ).
 * Pembulatan HANYA di akhir, ke rupiah integer.
 */
function allocateContributions(rows: AuditKomponen[], budget: number, weights: number[]): number[] {
  const result = rows.map(() => 0);
  const present = (['tenaga', 'alat', 'bahan'] as const).filter(kind => rows.some(r => r.jenis === kind));
  let remaining = budget;
  // Round wages and equipment independently; material absorbs the final rupiah residual.
  present.forEach((kind, groupIndex) => {
    const indices = rows.flatMap((r, i) => r.jenis === kind ? [i] : []);
    const sum = indices.reduce((s, i) => s + weights[i], 0);
    const part = groupIndex === present.length - 1 ? remaining : Math.min(remaining, Math.round(sum));
    let rest = part;
    indices.forEach((i, j) => {
      result[i] = j === indices.length - 1 ? rest : Math.min(rest, Math.round(weights[i]));
      rest -= result[i];
    });
    remaining -= part;
  });
  return result;
}

export function unitPriceFromAnalysis(analysis: Analisis, komponen: Map<string, Komponen>, opts: UnitPriceOptions) {
  const audit: AuditKomponen[] = [];
  const missing: string[] = [];
  for (const row of analysis.komponen) {
    const k = komponen.get(row.komponenId);
    if (!k) { missing.push(row.komponenId); continue; }
    const waste = row.waste ?? 0;
    const regionIdx = k.indeksTermasuk ? 1 : indexForJenis(opts.location, k.jenis);
    const indeks = regionIdx * (k.jenis === 'tenaga' ? opts.tenagaFactor ?? 1 : 1);
    const specFactor = k.jenis === 'bahan' ? opts.materialFactor ?? 1 : 1;
    const subtotal = row.koefisien * (1 + waste) * k.harga * indeks * specFactor * (opts.factor ?? 1);
    audit.push({ ...normalizeKomponen(k), koefisien: row.koefisien, waste, indeks, specFactor, subtotal });
  }
  const raw = audit.reduce((sum, row) => sum + row.subtotal, 0);
  const netUnitPrice = Math.round(raw);
  const weights: number[] = new Array(audit.length);
  for (let i = 0; i < audit.length; i++) weights[i] = audit[i].subtotal;
  const allocation = allocateContributions(audit, netUnitPrice, weights);
  for (let i = 0; i < audit.length; i++) audit[i].subtotal = allocation[i];
  return { unitPrice: Math.round(netUnitPrice * (opts.uplift ?? 1)), netUnitPrice, raw, audit, missing };
}

/** Compatibility for a standalone invoice without indirect costs or contingency. */
export function computeTotals(subtotal: number, settings: PricingPolicy['settings']) {
  return computeRap({ directCost: subtotal, settings, ppnEnabled: true, rap: { indirectPercent: 0, contingencyPercent: 0 } });
}

/* ============ Input engine ============ */

export interface EngineInput {
  model: BuildingModel;
  settings: AppSettings;
  catalog: Catalog;
  calibration?: CalibrationFactors | null;
  calibrationId?: string;
  overrides?: Project["boqOverrides"];
  extraItems?: BoqItem[];
  actualProgress?: number[];
  now?: Date;
  iterations?: number;
  /** Tingkat spesifikasi per kelompok; menentukan faktor harga bahan. */
  spec?: SpecState;
  facade?: FacadeSpec;
  scope?: { carport: boolean; canopy: boolean; balcony: boolean; secondarySkin: boolean };
  ppnEnabled?: boolean;
  rapConfig?: Partial<RapConfig>;
  /** Aturan struktur minimum yang diimpor (override config bawaan). */
  minSpecLevelOverride?: number;
  /** Override harga per komponen khusus proyek (Fase B3). */
  projectOverrides?: Project["priceOverrides"];
  /** Buku harga pengguna ("Harga Saya", Fase B3). */
  priceBook?: PriceBookEntry[];
  /** Referensi harga resmi daerah / nasional (hanya status "terbit" yang dipakai resolver). */
  priceReferences?: PriceReference[];
  /** Tabel IKK BPS untuk normalisasi referensi nasional. */
  regionIkk?: RegionIndexEntry[];
  /** Seri indeks harga bahan bangunan BPS untuk eskalasi. */
  materialIndices?: MaterialPriceIndexPoint[];
}

export function specGroupForItem(pkg: string, workId: string): SpecGroupKey | null {
  if (workId === 'sanitair.air' || workId.startsWith('air.')) return 'air';
  return SPEC_GROUPS.find(g => g.packages.includes(pkg))?.key ?? null;
}

export const isConfirmed = (model: BuildingModel, slot: string) => model.assumptions[slot]?.confirmed === true;

export function resolveAnalysisId(item: WorkItem, model: BuildingModel) {
  const mapped = item.analisisByFinishing?.[model.finishing];
  if (mapped) return mapped;
  return item.analisisId.replace("{finishing}", model.finishing);
}

interface PreparedItem {
  boq: BoqItem;
  /** Jumlah pra-pembulatan per jenis (untuk Monte Carlo). */
  byJenis: Record<KomponenJenis, number>;
  cvVolume: number;
  cvKoef: number;
  koefOk: boolean;
  slotsOk: boolean;
}

function prepare(input: EngineInput) {
  const { model, settings, catalog } = input;
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const staleLimitMs = settings.priceStaleMonths * 30.44 * 24 * 3600 * 1000;
  const staleByDate = new Map<string, boolean>();
  const checkStaleCached = (tgl: string): boolean => {
    let v = staleByDate.get(tgl);
    if (v === undefined) {
      const t = Date.parse(tgl);
      v = !Number.isFinite(t) || nowMs - t > staleLimitMs;
      staleByDate.set(tgl, v);
    }
    return v;
  };
  const geometry = deriveGeometry(model);
  const structuralSummary = computeStructuralTakeoff(model, geometry);
  const smkk = computeSmkk(model, geometry, model.location, settings.commercialProfile);
  const vars = formulaVariables(model, geometry, structuralSummary);
  if (model.mepTakeoff) {
    // Takeoff MEP presisi menggantikan agregat lama (titik listrik & titik air) tanpa hitung ganda.
    for (const [key, value] of Object.entries(model.mepTakeoff.variables)) vars[key] = value;
    if (model.mepTakeoff.electricalPointCount > 0) vars.jumlah_titik_listrik = model.mepTakeoff.electricalPointCount;
    if (model.mepTakeoff.waterPointCount > 0) vars.jumlah_titik_air = model.mepTakeoff.waterPointCount;
  }
  const resolverCtx = {
    location: model.location,
    now,
    staleMonths: settings.priceStaleMonths,
    projectOverrides: input.projectOverrides,
    priceBook: input.priceBook,
    references: input.priceReferences,
    regionIkk: input.regionIkk,
    materialIndices: input.materialIndices,
  };
  const resolverIndex = createPriceResolverIndex(resolverCtx);
  const komponen = new Map<string, Komponen>();
  for (const raw of catalog.komponen) {
    const resolved = resolveKomponen(raw, resolverCtx, resolverIndex);
    komponen.set(resolved.kode, resolved);
  }
  const analisis = new Map(catalog.analisis.map((a) => [a.id, a]));
  const unitPriceCache = new Map<string, ReturnType<typeof unitPriceFromAnalysis>>();
  const formulaCache = new Map<string, number>();
  const evaluateCached = (formula: string): number => {
    const cached = formulaCache.get(formula);
    if (cached !== undefined) return cached;
    const value = evaluateFormula(formula, vars);
    formulaCache.set(formula, value);
    return value;
  };
  const sourcedByRowCache = new WeakMap<AuditKomponen, boolean>();
  const isSourcedCached = (row: AuditKomponen): boolean => {
    if (row.sumberJenis === "input_pengguna" || row.sumberJenis === "kalibrasi") {
      return !checkStaleCached(row.tanggalBerlaku);
    }
    if (row.sumberJenis === "asumsi" || row.sumberJenis === "contoh" || row.sumberJenis === "eskalasi") {
      return false;
    }
    let cached = sourcedByRowCache.get(row);
    if (cached === undefined) {
      cached = hargaBersumber(row, model.location, now, settings.priceStaleMonths);
      sourcedByRowCache.set(row, cached);
    }
    return cached;
  };
  const uplift = settings.overheadMode === "dalam_harga" ? 1 + (settings.overheadPercent + settings.profitPercent) / 100 : 1;
  const cal = input.calibration;
  const wilayahFactor = cal?.wilayah[model.location] ?? 1;
  const finishingFactor = cal?.finishing[model.finishing] ?? 1;
  const tenagaFactor = cal?.produktivitas ?? 1;
  const warnings: string[] = [];
  const prepared: PreparedItem[] = [];

  const facadeItems: WorkItem[] = [];
  if (input.facade) for (const element of facadeCostElements(input.facade)) {
    const scopeKey = ({ carport: 'carport', kanopi: 'canopy', balkon: 'balcony', skin: 'secondarySkin' } as const)[element.key.split('.')[1] as 'carport'];
    if (scopeKey && input.scope?.[scopeKey] === false) continue;
    let qty = element.qty;
    if (element.key === 'tampak.carport' && vars.luas_carport > 0) {
      if (input.facade.carport === 'terbuka') continue;
      if (input.facade.carport === 'tertutup') qty = vars.luas_carport;
    }
    const variable = element.key.replace('.', '_');
    vars[variable] = qty;
    facadeItems.push({ id: element.key, paket: 'tampak', uraian: element.label, satuan: element.satuan,
      rumus: variable, analisisId: `A.TMP.${element.key.split('.')[1].toUpperCase()}`, kelasSumber: 'terukur',
      slots: ['facade'], cvVolume: 0.12, relasi: 'umum', finishingSensitive: true });
  }

  const hasSanitairSet = catalog.workItems.some(
    (w) => w.id === "sanitair.set" && !input.overrides?.["boq-sanitair.set"]?.removed,
  );
  const hasActiveFacadeItem = (id: string) =>
    facadeItems.some(
      (f) =>
        f.id === id &&
        !input.overrides?.[`boq-${id}`]?.removed &&
        (vars[f.rumus] ?? 0) > 0,
    );
  const hasFacadeKanopi = hasActiveFacadeItem("tampak.kanopi") && input.scope?.canopy !== false;
  const hasFacadeBalkon = hasActiveFacadeItem("tampak.balkon") && input.scope?.balcony !== false;
  const hasFacadeCarport = hasActiveFacadeItem("tampak.carport") && input.scope?.carport !== false;
  const seenWorkItemIds = new Set<string>();

  for (const item of [...catalog.workItems, ...facadeItems]) {
    const override = input.overrides?.[`boq-${item.id}`];
    if (override?.removed) continue;
    if (seenWorkItemIds.has(item.id)) {
      warnings.push(`Item duplikat ${item.id} dilewati untuk mencegah hitung ganda.`);
      continue;
    }
    if (!override) {
      // Hindari hitung ganda bak mandi bata saat set sanitair (kloset+shower+wastafel) sudah aktif
      if (item.id === "sanitair.bak_mandi" && hasSanitairSet) continue;
      // Hindari hitung ganda kanopi & railing balkon antara paket katalog dan facadeCostElements
      if (item.id === "eksterior.kanopi" && (input.scope?.canopy === false || hasFacadeKanopi)) continue;
      if (item.id === "tangga.railing_balkon" && (input.scope?.balcony === false || hasFacadeBalkon)) continue;
      // Rumah 1 lantai < 75 m² tanpa flag torenPompa eksplisit umumnya memakai suplai langsung
      if (
        item.id === "sanitair.toren_pompa" &&
        model.siteScope?.torenPompa === undefined &&
        model.floors <= 1 &&
        geometry.totalFloorArea < 75
      ) {
        continue;
      }
      // Pekerjaan carport & paving halaman hanya aktif bila model/siteScope mengaktifkan lingkup luar
      if (item.id === "eksterior.carport" && (!model.carport || input.scope?.carport === false || hasFacadeCarport)) continue;
      if (item.id === "lantai.paving" && !model.carport && !model.siteScope?.pagar) continue;
      // Air & listrik kerja ditanggung pemilik pada borongan tukang atau kontraktor mikro <= 45 m² 1 lantai
      if (
        item.id === "persiapan.air_listrik_kerja" &&
        (settings.commercialProfile === "borongan_tukang" ||
          (settings.commercialProfile === "kontraktor_swasta" && model.floors <= 1 && geometry.totalFloorArea <= 45))
      ) {
        continue;
      }
    }
    if (override?.volume === undefined && override?.formula === undefined) {
      try {
        if (item.syaratAktif && evaluateCached(item.syaratAktif) <= 0) continue;
      } catch (error) {
        warnings.push(`Syarat aktif ${item.id} tidak valid: ${(error as Error).message}`);
        continue;
      }
    }
    let volume: number;
    let rumus = item.rumus;
    try {
      if (override?.formula && override.formula !== item.rumus) {
        rumus = override.formula;
        volume = roundVolume(evaluateCached(override.formula));
      } else {
        volume = roundVolume(evaluateCached(item.rumus));
      }
      if (override?.volume !== undefined) volume = roundVolume(override.volume);
    } catch (error) {
      warnings.push(`Rumus ${item.id} gagal: ${(error as Error).message}`);
      continue;
    }
    if (volume <= 0) continue;

    const isSmkkItem = item.paket === "smkk" || item.id === "smkk.penerapan";
    const effectiveUplift = isSmkkItem ? 1 : uplift;
    const analysisId = resolveAnalysisId(item, model);
    const analysis = analisis.get(analysisId);
    const paketFactor = cal?.perPaket?.[item.paket] ?? 1;
    const isSmallStandarSanitair =
      !isSmkkItem &&
      !override &&
      model.finishing === "standar" &&
      geometry.totalFloorArea <= 45 &&
      (item.id === "sanitair.set" || item.id === "sanitair.septictank" || item.id === "sanitair.kran");
    const scopeScaleFactor = isSmallStandarSanitair ? 0.6 : 1;
    const calFactor = isSmkkItem ? 1 : (item.finishingSensitive ? finishingFactor : 1) * wilayahFactor * paketFactor;
    const factorTotal = isSmkkItem ? 1 : calFactor * scopeScaleFactor;
    const faktor: BoqItem["faktor"] = [];
    if (isSmkkItem) faktor.push({ nama: "Pengecualian O&P SE 47 Lampiran III hlm. 28", nilai: 1, sumber: smkk.citation });
    if (scopeScaleFactor !== 1) {
      faktor.push({ nama: "Skala sanitair rumah sederhana (<= 45 m² standar)", nilai: scopeScaleFactor, sumber: "cakupan rumah sederhana" });
    }
    if (calFactor !== 1) faktor.push({ nama: "Kalibrasi disetujui", nilai: Math.round(calFactor * 1000) / 1000, sumber: input.calibrationId ?? "kalibrasi" });
    if (!isSmkkItem && paketFactor !== 1) faktor.push({ nama: `Kalibrasi paket (${item.paket})`, nilai: Math.round(paketFactor * 1000) / 1000, sumber: input.calibrationId ?? "kalibrasi" });
    if (!isSmkkItem && tenagaFactor !== 1) faktor.push({ nama: "Produktivitas tenaga (kalibrasi)", nilai: tenagaFactor, sumber: input.calibrationId ?? "kalibrasi" });
    if (effectiveUplift !== 1) faktor.push({ nama: "Overhead+profit dalam harga", nilai: effectiveUplift, sumber: "pengaturan proyek" });

    const group = isSmkkItem ? null : specGroupForItem(item.paket, item.id);
    const factorRow = group ? materialFactorsFor(settings, group) : null;
    const materialFactor = input.spec && group && factorRow ? factorRow.factors[input.spec[group]] : 1;
    if (materialFactor !== 1) faktor.push({ nama: `Faktor bahan: ${item.paket}`, nilai: materialFactor, sumber: factorRow!.source });
    const priceCacheKey = analysis
      ? [analysisId, model.location, factorTotal, tenagaFactor, materialFactor].join('|')
      : '';
    const cachedPrice = priceCacheKey ? unitPriceCache.get(priceCacheKey) : undefined;
    const priced = isSmkkItem
      ? null
      : analysis
        ? (cachedPrice ?? (() => {
          const result = unitPriceFromAnalysis(analysis, komponen, { location: model.location, factor: factorTotal, tenagaFactor, materialFactor });
          unitPriceCache.set(priceCacheKey, result);
          return result;
        })())
        : null;
    if (!isSmkkItem && !priced) warnings.push(`Tanpa AHSP: ${item.uraian} (${analysisId}).`);
    if (priced?.missing.length) warnings.push(`Komponen ${priced.missing.join(', ')} tidak tersedia untuk ${analysisId}.`);
    // Each BOQ row owns its audit rows because directAmount/subtotal are mutated below.
    const audit = isSmkkItem
      ? smkkToAuditRows(smkk, model.location)
      : (priced?.audit.map((row) => ({ ...row })) ?? []);
    const baseNetUnit = isSmkkItem ? smkk.total : (priced?.netUnitPrice ?? 0);
    const directUnitPrice = Math.round(override?.unitPrice ?? baseNetUnit);
    const directAmount = lineAmount(volume, directUnitPrice);
    const unitPrice = Math.round(directUnitPrice * effectiveUplift);
    const overrideRatio = baseNetUnit ? directUnitPrice / baseNetUnit : 1;
    const amounts = allocateContributions(audit, directAmount, audit.map(r => volume * r.subtotal * overrideRatio));
    const byJenis: Record<KomponenJenis, number> = { tenaga: 0, bahan: 0, alat: 0 };
    audit.forEach((r, i) => { r.directAmount = amounts[i]; byJenis[r.jenis] += amounts[i]; });
    if (!audit.length) byJenis.bahan = directAmount;
    if (override?.unitPrice !== undefined) faktor.push({ nama: 'Harga langsung kustom', nilai: directUnitPrice, sumber: 'pengguna' });

    const slotsOk = item.slots.every((slot) => isConfirmed(model, slot));
    const koefOk = isSmkkItem ? false : koefTerverifikasi(analysis);
    const fresh = audit.length > 0 && audit.every((row) => !checkStaleCached(row.tanggalBerlaku));
    const sourcedPrices = audit.length > 0 && audit.every((row) => isSourcedCached(row));
    const verified = Boolean(!isSmkkItem && koefOk && sourcedPrices && fresh && !priced?.missing.length && (materialFactor === 1 || factorRow?.calibrated));
    const keyakinan: ConfidenceLabel = isSmkkItem
      ? (sourcedPrices ? "Perlu cek" : "Perlu cek")
      : !analysis
        ? "Tidak lengkap"
        : item.kelasSumber === "estimasi_struktur"
          ? (slotsOk ? "Perlu cek" : "Tidak lengkap")
          : !slotsOk ? "Tidak lengkap" : verified && !override ? "Akurat" : "Perlu cek";
    const priceDate = audit.map((row) => row.tanggalBerlaku).sort()[0] ?? "";

    const boq: BoqItem = {
      id: `boq-${item.id}`,
      workItemId: item.id,
      packageKey: item.paket,
      packageLabel: PACKAGE_LABELS[item.paket] ?? item.paket,
      uraian: override?.uraian ?? item.uraian,
      satuan: item.satuan,
      volume,
      unitPrice, directUnitPrice, directAmount,
      amount: lineAmount(volume, unitPrice),
      rumus,
      variables: pickVariables(rumus, vars),
      kelasSumber: item.kelasSumber,
      keyakinan,
      relasi: item.relasi,
      analisisId: isSmkkItem ? (analysis?.id ?? "SE47.LAMPIRAN.III") : analysis?.id,
      analisisSumber: isSmkkItem ? smkk.citation : (analysis ? formatSumber(analysis) : undefined),
      analisisKeyakinan: isSmkkItem ? "belum" : analysis?.keyakinan,
      komponen: audit,
      faktor,
      priceDate,
      verified,
      isStructure: item.kelasSumber === "estimasi_struktur",
      ...(isSmkkItem ? { excludedFromOverheadProfit: true } : {}),
    };
    const analysisVerified = analysis?.keyakinan === "terverifikasi";
    seenWorkItemIds.add(item.id);
    prepared.push({
      boq,
      byJenis,
      cvVolume: slotsOk ? CONFIG.uncertainty.volumeTerkonfirmasi : item.cvVolume,
      cvKoef: analysisVerified ? CONFIG.uncertainty.koefisienTerverifikasi : CONFIG.uncertainty.koefisienBelum,
      koefOk,
      slotsOk,
    });
  }

  for (const extra of input.extraItems ?? []) {
    if (seenWorkItemIds.has(extra.workItemId)) {
      warnings.push(`Item tambahan duplikat ${extra.workItemId} dilewati untuk mencegah hitung ganda.`);
      continue;
    }
    seenWorkItemIds.add(extra.workItemId);
    const directUnitPrice = Math.round(extra.directUnitPrice ?? extra.unitPrice);
    const volume = roundVolume(extra.volume);
    const directAmount = lineAmount(volume, directUnitPrice);
    const unitPrice = Math.round(directUnitPrice * uplift);
    prepared.push({ boq: { ...extra, volume, unitPrice, directUnitPrice, directAmount, amount: lineAmount(volume, unitPrice), custom: true, keyakinan: 'Perlu cek' },
      byJenis: { tenaga: 0, bahan: directAmount, alat: 0 }, cvVolume: 0.05, cvKoef: 0.05, koefOk: false, slotsOk: true });
  }

  // Ketidakpastian harga pasar per jenis, dibobot biaya.
  const priceCv: Record<KomponenJenis, number> = { tenaga: 0, bahan: 0, alat: 0 };
  const weight: Record<KomponenJenis, number> = { tenaga: 0, bahan: 0, alat: 0 };
  let freshCost = 0, totalCost = 0;
  const usedStale = new Set<string>();
  for (const p of prepared) {
    for (const row of p.boq.komponen) {
      const cost = row.directAmount ?? 0;
      const stale = checkStaleCached(row.tanggalBerlaku);
      const verifiedPrice = isSourcedCached(row);
      const isIkkScaled = verifiedPrice && row.sumberJenis === "riset_resmi" && /\bIKK\b/i.test(row.sumber);
      const baseCv = !verifiedPrice
        ? CONFIG.uncertainty.hargaBelum
        : isIkkScaled
          ? CONFIG.uncertainty.hargaIkkNasional
          : CONFIG.uncertainty.hargaTerverifikasi;
      const cv = baseCv + (stale ? CONFIG.uncertainty.hargaBasiTambahan : 0);
      priceCv[row.jenis] += cv * cost;
      weight[row.jenis] += cost;
      totalCost += cost;
      if (!stale && verifiedPrice) freshCost += cost;
      if (stale) usedStale.add(row.kode);
    }
  }
  (Object.keys(priceCv) as KomponenJenis[]).forEach((j) => (priceCv[j] = weight[j] > 0 ? priceCv[j] / weight[j] : CONFIG.uncertainty.hargaBelum));

  let itemDirectTotal = 0, koefCost = 0, volCost = 0, koefCount = 0, volCount = 0;
  for (const p of prepared) {
    const dc = p.boq.directAmount ?? 0;
    itemDirectTotal += dc;
    if (p.koefOk) { koefCost += dc; koefCount++; }
    if (p.slotsOk) { volCost += dc; volCount++; }
  }
  const indikator = {
    koefisien: itemDirectTotal > 0 ? Math.round((koefCost / itemDirectTotal) * 100) : (prepared.length ? Math.round((koefCount / prepared.length) * 100) : 0),
    hargaDasar: totalCost > 0 ? Math.round((freshCost / totalCost) * 100) : 0,
    volume: itemDirectTotal > 0 ? Math.round((volCost / itemDirectTotal) * 100) : (prepared.length ? Math.round((volCount / prepared.length) * 100) : 0),
  };

  return { prepared, priceCv, warnings, priceConfidence: totalCost > 0 ? freshCost / totalCost : 0, staleCount: usedStale.size, vars, indikator, smkk, structuralSummary };
}

function pickVariables(rumus: string, vars: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const name of rumus.match(/[a-zA-Z_]\w*/g) ?? []) if (name in vars) out[name] = vars[name];
  return out;
}

function formatSumber(a: Analisis) {
  return [a.sumber.regulasi, a.sumber.tahun, a.sumber.halaman ? `hlm. ${a.sumber.halaman}` : null].filter(Boolean).join(" · ");
}

/* ============ Monte Carlo ============ */

function normal(rand: () => number) {
  const u = Math.max(1e-12, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Monte Carlo deterministik (seed tetap) dengan model faktor bersama (common-factor):
 * - harga pasar per jenis memiliki komponen pasar/wilayah berkorelasi (`korelasiHarga`, `lokasiBelumKonfirmasi`)
 *   dan komponen spesifik jenis,
 * - volume per item didekomposisi menjadi faktor bersama takeoff proyek (`korelasiVolume`) + spesifik item,
 * - koefisien AHSP didekomposisi menjadi faktor produktivitas bersama (`korelasiKoefisien`) + spesifik item,
 * - pekerjaan struktur & tanah/pondasi memiliki faktor ketidakpastian bersama tambahan bila `!model.structureConfirmed`,
 * - luas global bervariasi bila slot `area` belum dikonfirmasi.
 */
export function monteCarloRange(prepared: PreparedItem[], priceCv: Record<KomponenJenis, number>, model: BuildingModel, policy: PricingPolicy, iterations: number, seed: number) {
  const rand = mulberry32(seed);
  const totals = new Float64Array(iterations);
  const u = CONFIG.uncertainty;
  const areaCv = isConfirmed(model, "area") ? 0 : u.luasBelumKonfirmasi;
  const locCv = isConfirmed(model, "location") ? 0 : u.lokasiBelumKonfirmasi;
  const structCv = model.structureConfirmed ? u.strukturTerkonfirmasi : u.strukturBelumKonfirmasi;
  const rhoP = u.korelasiHarga;
  const rhoV = u.korelasiVolume;
  const rhoK = u.korelasiKoefisien;
  const rhoPIdioSqrt = Math.sqrt(Math.max(0, 1 - rhoP));
  const rhoVSqrt = Math.sqrt(rhoV);
  const rhoVIdioSqrt = Math.sqrt(Math.max(0, 1 - rhoV));
  const rhoKSqrt = Math.sqrt(rhoK);
  const rhoKIdioSqrt = Math.sqrt(Math.max(0, 1 - rhoK));
  const mktCv = (base: number) => Math.sqrt(rhoP * base * base + locCv * locCv);
  const idioCv = (base: number) => rhoPIdioSqrt * base;
  const cTM = mktCv(priceCv.tenaga), cTI = idioCv(priceCv.tenaga);
  const cBM = mktCv(priceCv.bahan), cBI = idioCv(priceCv.bahan);
  const cAM = mktCv(priceCv.alat), cAI = idioCv(priceCv.alat);

  for (let i = 0; i < iterations; i++) {
    const zMkt = normal(rand);
    const zT = normal(rand);
    const zB = normal(rand);
    const zA = normal(rand);
    const zArea = normal(rand);
    const zVolCommon = normal(rand);
    const zKoefCommon = normal(rand);
    const zStruct = normal(rand);

    const fT = Math.max(0.3, 1 + zMkt * cTM + zT * cTI);
    const fB = Math.max(0.3, 1 + zMkt * cBM + zB * cBI);
    const fA = Math.max(0.3, 1 + zMkt * cAM + zA * cAI);
    const fArea = Math.max(0.3, 1 + zArea * areaCv);
    const fStruct = Math.max(0.3, 1 + zStruct * structCv);
    let sum = 0;
    let exemptSum = 0;
    for (const p of prepared) {
      const fV = Math.max(0.2, 1 + (zVolCommon * rhoVSqrt + normal(rand) * rhoVIdioSqrt) * p.cvVolume);
      const fK = Math.max(0.2, 1 + (zKoefCommon * rhoKSqrt + normal(rand) * rhoKIdioSqrt) * p.cvKoef);
      const isStructItem = Boolean(p.boq.isStructure || p.boq.packageKey === "tanah_pondasi");
      const scope = (p.boq.custom ? 1 : fArea) * (isStructItem && !p.boq.custom ? fStruct : 1);
      const val = (p.byJenis.tenaga * fT + p.byJenis.bahan * fB + p.byJenis.alat * fA) * fV * fK * scope;
      sum += val;
      if (p.boq.excludedFromOverheadProfit) exemptSum += val;
    }
    const mcDirect = Math.round(sum);
    const mcExempt = Math.min(mcDirect, Math.round(exemptSum));
    totals[i] = computePricing({ ...policy, directCost: mcDirect, exemptDirectCost: mcExempt }).total;
  }
  totals.sort();
  return { p10: Math.round(totals[Math.floor(iterations * 0.1)]), p90: Math.round(totals[Math.floor(iterations * 0.9)]) };
}

/* ============ computeRab ============ */

export function completenessOf(model: BuildingModel) {
  const detail = CONFIG.completenessKeys.map((k) => ({ ...k, confirmed: isConfirmed(model, k.key) }));
  const score = Math.round((detail.filter((d) => d.confirmed).length / detail.length) * 100);
  return { score, detail };
}

export function computeRab(input: EngineInput): RabResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const { model, settings } = input;
  const mepExtraItems = model.mepTakeoff ? buildMepBoqExtraItems(model.mepTakeoff) : [];
  const effectiveInput = mepExtraItems.length
    ? { ...input, extraItems: [...(input.extraItems ?? []), ...mepExtraItems] }
    : input;
  const { prepared, priceCv, warnings, priceConfidence, staleCount, vars, indikator, smkk, structuralSummary } = prepare(effectiveInput);
  const items = prepared.map((p) => p.boq);
  const pkgTotals = new Map<string, number>();
  let subtotal = 0;
  let directCost = 0;
  let exemptDirectCost = 0;
  for (const item of items) {
    subtotal += item.amount;
    const da = item.directAmount ?? 0;
    directCost += da;
    if (item.excludedFromOverheadProfit) exemptDirectCost += da;
    pkgTotals.set(item.packageKey, (pkgTotals.get(item.packageKey) ?? 0) + item.amount);
  }
  const policy: PricingPolicy = { settings, ppnEnabled: input.ppnEnabled ?? true, rap: input.rapConfig ?? settings.rapConfig };
  const pricing = computePricing({ ...policy, directCost, exemptDirectCost });
  const { total, overhead, profit, ppn } = pricing;
  const iterations = input.iterations ?? CONFIG.monteCarloIterations;
  const { p10, p90 } = monteCarloRange(prepared, priceCv, model, policy, iterations, CONFIG.monteCarloSeed);

  const packages: PackageBreakdown[] = [];
  for (const key of Object.keys(PACKAGE_LABELS)) {
    const amount = pkgTotals.get(key) ?? 0;
    if (amount > 0) {
      packages.push({
        key,
        label: PACKAGE_LABELS[key],
        amount,
        percent: subtotal ? Math.round((amount / subtotal) * 1000) / 10 : 0,
      });
    }
  }

  const { materials, labor, equipment } = rekapFromBoq(prepared);
  const completeness = completenessOf(model);
  const perM2 = Math.round(total / Math.max(1, vars.luas_lantai));
  const scope = scopeCheck(model);
  if (scope.level !== "ok" && scope.reason) warnings.push(scope.reason);
  const base = CONFIG.baseM2[model.finishing];
  if (perM2 < base * CONFIG.reasonableness.min || perM2 > base * CONFIG.reasonableness.max) {
    warnings.push(`Biaya ${perM2.toLocaleString("id-ID")}/m² di luar rentang baseline contoh (belum HSBGN) untuk finishing ${model.finishing}.`);
  }
  if (staleCount > 0) warnings.push(`${staleCount} harga komponen melewati batas ${settings.priceStaleMonths} bulan sejak tanggal berlaku.`);
  const missingList = prepared.filter((p) => !p.boq.custom && !p.boq.analisisId).map((p) => p.boq.uraian);
  for (const m of missingList) warnings.push(`"${m}" belum punya analisis — ditandai "tanpa AHSP", tidak dihitung diam-diam.`);
  const missingAnalysis = missingList.length > 0;
  const label = completeness.score === 100 && !missingAnalysis && scope.level === "ok" ? "RAB DETAIL" : "INDIKATIF";
  const nonStructure = items.filter((item) => !item.isStructure);
  const confidence: ConfidenceLabel = label === "RAB DETAIL" && nonStructure.every((item) => item.keyakinan === "Akurat")
    ? "Akurat"
    : completeness.score >= 50 ? "Perlu cek" : "Tidak lengkap";
  const verifiedPercent = items.length ? Math.round((items.filter((item) => item.verified).length / items.length) * 100) : 0;

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const result: RabResult = {
    label,
    subtotal,
    total, overhead, profit, ppn,
    p10,
    p90,
    perM2,
    completeness: completeness.score,
    completenessDetail: completeness.detail,
    confidence,
    packages,
    items,
    materials,
    labor,
    equipment,
    sCurve: buildSCurve(packages, model.area, input.actualProgress),
    terms: buildTerms(packages, total),
    verifiedPercent,
    priceConfidence: Math.round(priceConfidence * 100) / 100,
    indikator,
    stalePrices: staleCount,
    rap: pricing,
    missingAnalysis: missingList,
    overheadMode: settings.overheadMode,
    warnings,
    checks: [],
    calibrationId: input.calibrationId,
    computeMs: Math.round((t1 - t0) * 10) / 10,
    smkk,
    structuralSummary,
  };
  result.checks = runChecks(model, result, settings);
  return result;
}

/** Lebar rentang P10–P90 bila slot tertentu dianggap dikonfirmasi (dipakai bobot pertanyaan). */
export function rangeWidthIf(input: EngineInput, slots: string[], iterations = 600): number {
  const model: BuildingModel = { ...input.model, assumptions: { ...input.model.assumptions } };
  for (const slot of slots) model.assumptions[slot] = { source: "pengguna", confirmed: true, confidence: 0.9 };
  const { prepared, priceCv } = prepare({ ...input, model });
  const policy = { settings: input.settings, ppnEnabled: input.ppnEnabled ?? true, rap: input.rapConfig ?? input.settings.rapConfig };
  const r = monteCarloRange(prepared, priceCv, model, policy, iterations, CONFIG.monteCarloSeed);
  return r.p90 - r.p10;
}

/** Rekap komponen = Σ(volume × koefisien × (1+waste)) dari BOQ. Biaya = qty × harga × indeks × faktor. */
function rekapFromBoq(prepared: PreparedItem[]) {
  const map = new Map<string, RekapRow & { costRaw: number }>();
  for (const p of prepared) {
    for (const row of p.boq.komponen) {
      const qty = p.boq.volume * row.koefisien * (1 + row.waste);
      const cost = row.directAmount ?? 0;
      const prev = map.get(row.kode) ?? { kode: row.kode, uraian: row.uraian, jenis: row.jenis, satuan: row.satuan, qty: 0, cost: 0, costRaw: 0 };
      prev.qty += qty;
      prev.costRaw += cost;
      map.set(row.kode, prev);
    }
  }
  const rows = [...map.values()].map(({ costRaw, ...row }) => ({ ...row, qty: Math.round(row.qty * 100) / 100, cost: Math.round(costRaw) })).sort((a, b) => b.cost - a.cost);
  return { materials: rows.filter((r) => r.jenis === "bahan"), labor: rows.filter((r) => r.jenis === "tenaga"), equipment: rows.filter((r) => r.jenis === "alat") };
}

/** Kurva S rencana dari bobot paket & jadwal relatif. "actual" hanya dari data realisasi pengguna. */
export function buildSCurve(packages: PackageBreakdown[], area: number, actual?: number[]) {
  const weeks = Math.max(8, Math.round(6 + area / 12));
  const total = packages.reduce((s, p) => s + p.amount, 0) || 1;
  const rows: { week: number; planned: number; actual?: number }[] = [];
  for (let w = 1; w <= weeks; w++) {
    const t = w / weeks;
    let done = 0;
    for (const pkg of packages) {
      const s = PACKAGE_SCHEDULE[pkg.key] ?? { start: 0, end: 1 };
      const frac = Math.min(1, Math.max(0, (t - s.start) / Math.max(0.01, s.end - s.start)));
      done += pkg.amount * frac;
    }
    const row: { week: number; planned: number; actual?: number } = { week: w, planned: Math.round((done / total) * 1000) / 10 };
    if (actual && actual[w - 1] !== undefined && Number.isFinite(actual[w - 1])) row.actual = actual[w - 1];
    rows.push(row);
  }
  return rows;
}

/** Termin diturunkan dari bobot paket (bukan persen tetap) + retensi 5%. */
export function buildTerms(packages: PackageBreakdown[], total: number) {
  const sum = (keys: string[]) => packages.filter((p) => keys.includes(p.key)).reduce((s, p) => s + p.percent, 0);
  const groups = [
    { label: "Termin 1", keys: ["persiapan", "smkk", "tanah_pondasi"], note: "Persiapan, SMKK & pondasi selesai" },
    { label: "Termin 2", keys: ["struktur"], note: "Struktur beton & bekisting selesai" },
    { label: "Termin 3", keys: ["dinding", "atap", "kusen"], note: "Dinding, atap & kusen terpasang" },
    { label: "Termin 4", keys: ["plafon", "lantai", "cat", "sanitair", "listrik_air", "eksterior"], note: "Finishing, MEP & eksterior selesai" },
  ];
  const retensi = 5;
  const raw = groups.map((g) => ({ ...g, percent: sum(g.keys) }));
  const scale = (100 - retensi) / Math.max(1, raw.reduce((s, g) => s + g.percent, 0));
  const terms = raw.map((g) => ({ label: g.label, note: g.note, percent: Math.round(g.percent * scale * 10) / 10 }));
  const all = [...terms, { label: "Retensi", note: "Masa pemeliharaan", percent: retensi }];
  const amounts = all.map((t) => Math.round((total * t.percent) / 100));
  amounts[amounts.length - 2] += total - amounts.reduce((s, a) => s + a, 0);
  return all.map((t, i) => ({ ...t, amount: amounts[i] }));
}

export function scopeCheck(model: BuildingModel): { level: "ok" | "warning" | "out_of_scope"; reason?: string } {
  if (model.floors >= 4 || model.area > CONFIG.maxArea) return { level: "out_of_scope", reason: `Luas ${model.area} m² / ${model.floors} lantai di luar batas modul (${CONFIG.maxArea} m², maks 3 lantai dengan review).` };
  if (model.floors === 3) return { level: "warning", reason: "Rumah 3 lantai wajib review estimator manusia." };
  if (model.soil === "buruk") return { level: "warning", reason: "Tanah buruk — pondasi perlu dicek estimator." };
  return { level: "ok" };
}

export function compareScenario(a: ScenarioVersion, b: ScenarioVersion) {
  const start = typeof performance !== "undefined" ? performance.now() : Date.now();
  const diff = b.total - a.total;
  const changes: string[] = [];
  for (const field of ["area", "floors", "bedrooms", "bathrooms", "finishing"] as (keyof BuildingModel)[]) {
    if (String(a.modelSnapshot[field]) !== String(b.modelSnapshot[field])) changes.push(`${field}: ${String(a.modelSnapshot[field])} → ${String(b.modelSnapshot[field])}`);
  }
  if (a.modelSnapshot.roof.type !== b.modelSnapshot.roof.type) changes.push(`atap: ${a.modelSnapshot.roof.type} → ${b.modelSnapshot.roof.type}`);
  return {
    diff,
    percent: a.total ? Math.round((diff / a.total) * 1000) / 10 : 0,
    perM2A: Math.round(a.total / Math.max(1, a.modelSnapshot.area)),
    perM2B: Math.round(b.total / Math.max(1, b.modelSnapshot.area)),
    changes,
    elapsedMs: Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - start) * 100) / 100,
  };
}
