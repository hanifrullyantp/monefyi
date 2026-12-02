import type { AppSettings, CommercialProfile, CommercialProfileId, MarkupBasis, RapBreakdown } from "../data/types";

export interface RapConfig {
  /** Biaya tak langsung terpisah % dari biaya langsung (default 0 agar tidak tumpang tindih overhead SE 47). */
  indirectPercent: number;
  /** Kontingensi risiko eksplisit % dari (langsung + tak langsung); opsi di luar SE 47. */
  contingencyPercent: number;
}

/**
 * Default sesuai SE 47/SE/Dk/2026 Lampiran VI hlm. 5137 & VII hlm. 6441:
 * Biaya tak langsung sudah termasuk dalam Biaya Umum dan Keuntungan (10%–15% dari D),
 * sehingga tidak ditambah lapisan indirect 6% lagi.
 */
export const DEFAULT_RAP_CONFIG: RapConfig = { indirectPercent: 0, contingencyPercent: 0 };

export const SE47_PRICING_CITATION =
  "SE 47/SE/Dk/2026 Lampiran VI hlm. 5137 & Lampiran VII hlm. 6441 (Biaya Umum & Keuntungan 10%–15% × D; SMKK 0% per Lampiran III hlm. 234)";

export const COMMERCIAL_PROFILES: Record<Exclude<CommercialProfileId, "kustom">, CommercialProfile> = {
  hps_pemerintah: {
    id: "hps_pemerintah",
    label: "HPS / Pemerintah (SE 47)",
    description: "Biaya umum & keuntungan 10% atas biaya langsung + PPN 11%, tanpa biaya tak langsung ganda.",
    citation: SE47_PRICING_CITATION,
    indirectPercent: 0,
    contingencyPercent: 0,
    overheadPercent: 5,
    profitPercent: 5,
    ppnEnabled: true,
    ppnPercent: 11,
    markupBasis: "direct",
  },
  kontraktor_swasta: {
    id: "kontraktor_swasta",
    label: "Kontraktor Swasta / Turnkey",
    description: "Overhead 7% + profit 8% atas biaya langsung + cadangan kontingensi risiko 3% terpisah.",
    citation: "Praktik kontraktor rumah tinggal berdasar batas atas SE 47 (15% O&P) + 3% kontingensi",
    indirectPercent: 0,
    contingencyPercent: 3,
    overheadPercent: 7,
    profitPercent: 8,
    ppnEnabled: false,
    ppnPercent: 11,
    markupBasis: "direct",
  },
  borongan_tukang: {
    id: "borongan_tukang",
    label: "Borongan Jasa / Tukang Lokal",
    description: "Tanpa biaya umum perusahaan maupun PPN; hanya jasa pengawasan/margin 5%.",
    citation: "Model pembanding RAB kontraktor lokal / borongan sederhana tanpa PKP",
    indirectPercent: 0,
    contingencyPercent: 0,
    overheadPercent: 0,
    profitPercent: 5,
    ppnEnabled: false,
    ppnPercent: 11,
    markupBasis: "direct",
  },
};

export function applyCommercialProfile(
  settings: AppSettings,
  profileId: Exclude<CommercialProfileId, "kustom">,
): { settings: AppSettings; ppnEnabled: boolean; rapConfig: RapConfig } {
  const profile = COMMERCIAL_PROFILES[profileId];
  const rapConfig: RapConfig = {
    indirectPercent: profile.indirectPercent,
    contingencyPercent: profile.contingencyPercent,
  };
  return {
    settings: {
      ...settings,
      overheadPercent: profile.overheadPercent,
      profitPercent: profile.profitPercent,
      ppnPercent: profile.ppnPercent,
      markupBasis: profile.markupBasis,
      commercialProfile: profile.id,
      rapConfig,
    },
    ppnEnabled: profile.ppnEnabled,
    rapConfig,
  };
}

export interface PricingInput {
  /** Sum of net BOQ line amounts, before commercial markup, in both modes. */
  directCost: number;
  /** Porsi biaya langsung yang dikecualikan dari biaya umum/overhead/profit (mis. SMKK SE 47 Lampiran III hlm. 234). */
  exemptDirectCost?: number;
  settings: Pick<AppSettings, "overheadMode" | "overheadPercent" | "profitPercent" | "ppnPercent" | "markupBasis" | "commercialProfile">;
  ppnEnabled: boolean;
  rap?: Partial<RapConfig>;
  /** Basis perhitungan overhead & profit ("direct" = biaya langsung, "rap" = termasuk indirect/kontingensi). */
  markupBasis?: MarkupBasis;
  /** Manual commercial margin is only used in a locked target simulation. */
  fixedMargin?: number;
}

export function computePricing(input: PricingInput): RapBreakdown {
  const cfg = { ...DEFAULT_RAP_CONFIG, ...(input.rap ?? {}) };
  const { settings, directCost: direct, ppnEnabled } = input;
  const exempt = input.exemptDirectCost ?? 0;
  if (!Number.isSafeInteger(direct) || direct < 0) throw new Error('Biaya langsung harus berupa rupiah bulat nonnegatif.');
  if (!Number.isSafeInteger(exempt) || exempt < 0 || exempt > direct) {
    throw new Error('Biaya pengecualian SMKK harus berupa rupiah bulat nonnegatif <= biaya langsung.');
  }
  const taxableDirect = direct - exempt;
  const basis: MarkupBasis = input.markupBasis ?? settings.markupBasis ?? "direct";
  for (const rate of [cfg.indirectPercent, cfg.contingencyPercent, settings.overheadPercent, settings.profitPercent, settings.ppnPercent]) {
    if (!Number.isFinite(rate) || rate < 0) throw new Error('Persentase biaya tidak valid.');
  }
  const indirect = Math.round(taxableDirect * cfg.indirectPercent / 100);
  const contingency = Math.round((taxableDirect + indirect) * cfg.contingencyPercent / 100);
  const rap = direct + indirect + contingency;
  const markupBase = basis === "rap" ? taxableDirect + indirect + contingency : taxableDirect;
  const overhead = Math.round(markupBase * settings.overheadPercent / 100);
  if (input.fixedMargin !== undefined && (!Number.isSafeInteger(input.fixedMargin) || input.fixedMargin < 0)) {
    throw new Error('Target margin harus berupa rupiah bulat nonnegatif.');
  }
  const profit = input.fixedMargin === undefined ? Math.round(markupBase * settings.profitPercent / 100) : input.fixedMargin - overhead;
  const sellingPrice = rap + overhead + profit;
  const ppn = ppnEnabled ? Math.round(sellingPrice * settings.ppnPercent / 100) : 0;
  const total = sellingPrice + ppn;
  if (!Number.isSafeInteger(total)) throw new Error('Jumlah melampaui batas rupiah yang dapat dihitung tepat.');
  const margin = sellingPrice - rap;
  return {
    direct,
    indirect,
    contingency,
    rap,
    sellingPrice,
    ppn,
    margin,
    marginPercent: sellingPrice > 0 ? Math.round((margin / sellingPrice) * 1000) / 10 : 0,
    overhead,
    profit,
    total,
    ppnEnabled,
    markupBasis: basis,
    commercialProfile: settings.commercialProfile ?? "kustom",
    markupCitation: SE47_PRICING_CITATION,
  };
}

export type PricingBasis = 'total' | 'sellingPrice' | 'rap' | 'margin';
export type PricingPolicy = Omit<PricingInput, 'directCost' | 'fixedMargin'>;
export interface TargetRequest {
  amount: number;
  basis: 'total' | 'rap' | 'margin';
  lock?: { basis: 'total' | 'rap' | 'margin'; amount: number };
}

/** Highest integral direct cost that fits the target, including each rounding step. */
export function invertPricing(target: number, basis: PricingBasis, policy: PricingPolicy): RapBreakdown {
  if (!Number.isSafeInteger(target) || target < 0) throw new Error('Target harus berupa rupiah bulat nonnegatif.');
  const at = (directCost: number) => computePricing({ ...policy, directCost });
  if (target === 0) return at(0);
  if (basis === 'margin' && policy.settings.overheadPercent + policy.settings.profitPercent === 0) {
    throw new Error('Margin positif tidak tersedia saat overhead dan profit nol.');
  }
  let lo = 0, hi = Math.max(1, target);
  while (at(hi)[basis] <= target) hi *= 2;
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (at(mid)[basis] <= target) lo = mid; else hi = mid - 1;
  }
  return at(lo);
}

export function resolvePricingTarget(request: TargetRequest, policy: PricingPolicy): RapBreakdown {
  const { amount, basis, lock } = request;
  if (!lock || lock.basis === basis) return invertPricing(amount, basis, policy);
  const pair = { [basis]: amount, [lock.basis]: lock.amount };
  const netSale = pair.total === undefined ? undefined : invertPricing(pair.total, 'total', {
    ...policy, settings: { ...policy.settings, overheadPercent: 0, profitPercent: 0 },
    rap: { indirectPercent: 0, contingencyPercent: 0 },
  }).sellingPrice;
  const requestedRap = pair.rap ?? (netSale! - pair.margin);
  if (requestedRap < 0) throw new Error('Target margin lebih besar daripada harga jual sebelum PPN.');
  const cost = invertPricing(requestedRap, 'rap', policy);
  const margin = pair.margin ?? (netSale! - cost.rap);
  if (margin < 0) throw new Error('Target total belum menutup modal yang dikunci.');
  return computePricing({ ...policy, directCost: cost.direct, fixedMargin: margin });
}

/** Legacy aggregate input can include markup; computeRab itself always supplies net lines. */
export function computeRap(input: PricingInput): RapBreakdown {
  const exempt = input.exemptDirectCost ?? 0;
  const uplift = input.settings.overheadMode === 'dalam_harga'
    ? 1 + (input.settings.overheadPercent + input.settings.profitPercent) / 100 : 1;
  const taxable = Math.max(0, input.directCost - exempt);
  return computePricing({ ...input, directCost: Math.round(taxable / uplift) + exempt, exemptDirectCost: exempt });
}

export const grandTotal = (price: RapBreakdown) => price.total;

export function summarizePortfolio(prices: RapBreakdown[]) {
  if (!prices.length) return null;
  const sum = (key: 'rap' | 'margin' | 'ppn' | 'total' | 'sellingPrice') => prices.reduce((s, p) => s + p[key], 0);
  return { count: prices.length, rap: sum('rap'), margin: sum('margin'), ppn: sum('ppn'), sellingPrice: sum('sellingPrice'), total: sum('total') };
}

/** Selesaikan tiga variabel terkait: isi yang null dari dua lainnya. */
export function solveTargets(params: {
  sellingPrice: number | null;
  margin: number | null;
  rap: number | null;
}): { sellingPrice: number; margin: number; rap: number } | null {
  const { sellingPrice, margin, rap } = params;
  if (sellingPrice !== null && rap !== null) return { sellingPrice, rap, margin: sellingPrice - rap };
  if (sellingPrice !== null && margin !== null) return { sellingPrice, margin, rap: sellingPrice - margin };
  if (rap !== null && margin !== null) return { rap, margin, sellingPrice: rap + margin };
  if (sellingPrice !== null) return { sellingPrice, rap: sellingPrice, margin: 0 };
  if (rap !== null) return { rap, sellingPrice: rap, margin: 0 };
  if (margin !== null) return { margin, sellingPrice: margin, rap: 0 };
  return null;
}
