import { supabase } from '../lib/supabase';
import { config } from '../lib/config';
import type { EstimationBillingConfig, EstimationItem, EstimationItemDraft, EstimationFormDraft } from '../types/estimator';

const EDGE_BASE = config.supabaseUrl.replace(/\/$/, '') + '/functions/v1/rab-api';

async function bearerToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

async function rabRequest(path: string, init: RequestInit = {}): Promise<{ data: unknown; error?: string | null }> {
  const token = await bearerToken();
  const res = await fetch(`${EDGE_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // ignore parse errors
  }
  if (!res.ok) {
    return {
      data,
      error: (data as { error?: string } | null)?.error ?? `HTTP ${res.status}`,
    };
  }
  return { data, error: null };
}

export interface RabRecord {
  id?: string;
  [key: string]: unknown;
}

export const rabService = {
  list: (table: string) => rabRequest(`/rab/${table}`),
  get: (table: string, id: string) => rabRequest(`/rab/${table}/${id}`),
  create: (table: string, body: unknown) =>
    rabRequest(`/rab/${table}`, { method: 'POST', body: JSON.stringify(body) }),
  update: (table: string, id: string, body: unknown) =>
    rabRequest(`/rab/${table}/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  remove: (table: string, id: string) =>
    rabRequest(`/rab/${table}/${id}`, { method: 'DELETE' }),
};

/* ---------- Adaptor Supabase langsung (tabel rab_app_state) via rabService ---------- */

export interface RabAppState {
  schemaVersion?: number;
  [key: string]: unknown;
}

let lastSavedRabStateJson = "";
let lastSavedRabStateAtMs = 0;

export const rabAppState = {
  load: async (): Promise<RabAppState | null> => {
    try {
      const { data, error } = await supabase
        .from("rab_app_state")
        .select("state")
        .eq("app_key", "app-state")
        .maybeSingle();
      if (error || !data) return null;
      const loaded = (data.state as RabAppState) ?? null;
      if (loaded) {
        try {
          lastSavedRabStateJson = JSON.stringify(loaded);
        } catch {
          /* ignore */
        }
      }
      return loaded;
    } catch {
      return null;
    }
  },
  save: async (state: RabAppState): Promise<void> => {
    try {
      const serialized = JSON.stringify(state);
      // Cegah tulis ulang blob ~2MB ke Supabase bila isi state identik (hemat Disk IO & temp_blks)
      if (serialized === lastSavedRabStateJson && Date.now() - lastSavedRabStateAtMs < 300_000) {
        return;
      }
      const { error } = await supabase
        .from("rab_app_state")
        .upsert(
          { app_key: "app-state", state, updated_at: new Date().toISOString() },
          { onConflict: "app_key" },
        );
      if (error) {
        console.warn("[RAB] rab_app_state belum siap:", error.message);
      } else {
        lastSavedRabStateJson = serialized;
        lastSavedRabStateAtMs = Date.now();
      }
    } catch (e) {
      console.warn("[RAB] gagal simpan host state:", e);
    }
  },
};

/* ---------- B5: 'Buat penawaran' <-> 'Buka sebagai RAB' ---------- */

export interface RabCatalogItem {
  kode: string;
  uraian: string;
  jenis: "tenaga" | "bahan" | "alat";
  satuan: string;
  harga: number;
  wilayah?: string;
  volume?: number;
  paket?: string;
}

export interface RabPackageItem {
  workItemId: string;
  paket: string;
  uraian: string;
  satuan: string;
  volume: number;
  unitPrice: number;
  amount: number;
}

export interface RabProjectSummary {
  id: string;
  name: string;
  customerName?: string | null;
  location?: string | null;
}

export interface RabQuotationMeta {
  label: "INDIKATIF" | "RAB DETAIL";
  confidence: string;
  indikator: { koefisien: number; hargaDasar: number; volume: number };
  overheadPercent: number;
  profitPercent: number;
  ppnPercent: number;
  ppnEnabled: boolean;
  commercialProfile?: string;
  markupBasis?: "direct" | "rap";
  structureConfirmed: boolean;
  isUncalibrated: boolean;
  p10?: number;
  p90?: number;
}

const DEFAULT_MARGIN_PCT = 0.1;

function money(v: number): number {
  return Math.round(v * 100) / 100;
}

export const INDICATIVE_WARNING_TAG = "[PERINGATAN INDIKATIF RAB]";

/**
 * Dari proyek RAB -> estimasi lama (planner_estimations host).
 * Item dari paket RAB dijadikan EstimationItemDraft. Pelanggan, logo, nomor dokumen,
 * template PDF = milik host (pdfmake), hanya disiapkan sebagai draft di sini.
 */
export function rabProjectToEstimationDraft(
  project: RabProjectSummary,
  items: RabCatalogItem[],
  meta?: RabQuotationMeta,
): EstimationFormDraft {
  const marginPct = meta ? money(Math.max(0, meta.profitPercent) / 100) : DEFAULT_MARGIN_PCT;
  const overheadPct = meta ? money(Math.max(0, meta.overheadPercent) / 100) : 0;
  const taxPct = meta ? (meta.ppnEnabled ? money(Math.max(0, meta.ppnPercent) / 100) : 0) : 0;
  const estimationItems = rabCatalogItemsToEstimationDrafts(items, marginPct);
  const needsIndicativeWarning = Boolean(
    meta && (meta.isUncalibrated || meta.indikator.hargaDasar < 100 || !meta.structureConfirmed),
  );
  const hasP10P90 = Boolean(
    meta &&
      typeof meta.p10 === "number" &&
      typeof meta.p90 === "number" &&
      Number.isFinite(meta.p10) &&
      Number.isFinite(meta.p90) &&
      meta.p90 >= meta.p10 &&
      meta.p90 > 0,
  );
  const p10P90Phrase = hasP10P90 && meta
    ? `Kisaran P10–P90: ${formatRupiahPlain(meta.p10!)} – ${formatRupiahPlain(meta.p90!)}`
    : "";
  const profileNote = meta
    ? ` Profil komersial: ${meta.commercialProfile ?? "hps_pemerintah"} (basis ${meta.markupBasis === "rap" ? "RAP" : "biaya langsung SE 47"}).`
    : "";
  const warningNote = needsIndicativeWarning && meta
    ? `${INDICATIVE_WARNING_TAG} Status ${meta.label} (${meta.confidence}): harga dasar bersumber ${meta.indikator.hargaDasar}%, koefisien ${meta.indikator.koefisien}%, volume ${meta.indikator.volume}%, struktur ${meta.structureConfirmed ? "terkonfirmasi" : "estimasi"}${p10P90Phrase ? ` (${p10P90Phrase})` : ""}. Wajib review estimator & sesuaikan harga lokal sebelum penawaran mengikat.`
    : "";
  const baseNotes = `Dibuat dari proyek RAB ${project.name} (${project.id}).${profileNote}${!needsIndicativeWarning && p10P90Phrase ? `\n${p10P90Phrase}` : ""}`;
  return {
    code: `RAB-${project.id.slice(0, 8)}`,
    title: project.name,
    customer_name: project.customerName ?? "",
    customer_phone: "",
    customer_address: "",
    project_id: null,
    overhead_pct: overheadPct,
    margin_pct: marginPct,
    discount_pct: 0,
    discount_amount: 0,
    adjustments: [],
    tax_pct: taxPct,
    notes: warningNote ? `${warningNote}\n${baseNotes}` : baseNotes,
    terms_conditions: needsIndicativeWarning
      ? "Estimasi disusun dari draf RAB yang belum terkalibrasi penuh terhadap harga lokal/gambar struktur final. Harga final menyesuaikan survei lapangan & kontrak."
      : "",
    validity_days: 30,
    status: "penawaran",
    pdf_template: "modern",
    pdf_invoice_template: "modern",
    pdf_primary_color: "#0F2744",
    pdf_secondary_color: "#F5A623",
    pdf_show_images: false,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: false,
    pdf_show_footer: true,
    images: [],
    items: estimationItems,
    billing_config: { milestones: [], billing_discount_amount: 0, billing_bonus_note: "", payments: [] } as EstimationBillingConfig,
  };
}

export function rabCatalogItemsToEstimationDrafts(items: RabCatalogItem[], marginPct = DEFAULT_MARGIN_PCT): EstimationItemDraft[] {
  return items.map((it, i) => {
    const hpp = money(it.harga);
    const qty = it.volume !== undefined && Number.isFinite(it.volume) && it.volume > 0 ? money(it.volume) : 1;
    const selling = money(hpp * (1 + marginPct));
    const totalHpp = money(hpp * qty);
    const totalSelling = money(selling * qty);
    return {
      name: it.uraian,
      category: it.paket || it.jenis,
      unit: it.satuan,
      qty,
      hpp_per_unit: hpp,
      margin_pct: marginPct,
      selling_price_per_unit: selling,
      item_discount_pct: 0,
      item_discount_amount: 0,
      is_bonus: false,
      included: true,
      total_hpp: totalHpp,
      total_selling: totalSelling,
      total_profit: money(totalSelling - totalHpp),
      sort_order: i,
      notes: `RAB paket: ${it.kode}` + (it.wilayah ? ` (${it.wilayah})` : ""),
    };
  });
}

/**
 * Sebaliknya: estimasi lama dapat "Dibuka sebagai RAB" jika memungkinkan.
 * Mengembalikan ringkasan paket RAB dari item estimasi (data siap dikirim ke edge function).
 */
export function estimationItemsToRabPackageItems(items: EstimationItem[]): RabPackageItem[] {
  return items
    .filter((it) => it.included !== false)
    .map((it) => ({
      workItemId: it.pricelist_item_id ?? it.id,
      paket: it.category ?? "umum",
      uraian: it.name,
      satuan: it.unit,
      volume: it.qty,
      unitPrice: it.hpp_per_unit,
      amount: it.total_hpp,
    }));
}

/** Payload siap kirim ke edge function /api/rab/* untuk menyimpan katalog RAB dari estimasi lama. */
export function rabProjectPayload(projectId: string, name: string, packageItems: RabPackageItem[]) {
  return {
    project_id: projectId,
    name,
    items: packageItems,
    created_at: new Date().toISOString(),
  };
}

export interface RabShareSummaryInput {
  code?: string | null;
  title: string;
  customerName?: string | null;
  location?: string | null;
  totalSelling: number;
  p10?: number | null;
  p90?: number | null;
  validityDays?: number;
  notes?: string | null;
  isIndicative?: boolean;
  topCategories?: Array<{ name: string; amount: number }>;
}

function formatRupiahPlain(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export function extractRabNoteHighlights(notes?: string | null): {
  indicativeLine?: string;
  p10P90Label?: string;
} {
  if (!notes) return {};
  const indicativeLine = notes
    .split("\n")
    .find((line) => line.includes(INDICATIVE_WARNING_TAG))
    ?.trim();
  const rangeMatch = notes.match(/Kisaran P10–P90:\s*(Rp[\s\u00a0]*[\d.,]+\s*[–-]\s*Rp[\s\u00a0]*[\d.,]+|[^\n;)]+)/i);
  return {
    indicativeLine,
    p10P90Label: rangeMatch ? `Kisaran P10–P90: ${rangeMatch[1].trim()}` : undefined,
  };
}

/**
 * Membangun teks ringkasan persetujuan penawaran RAB siap kirim ke WhatsApp / clipboard klien.
 * Selalu mempertahankan `[PERINGATAN INDIKATIF RAB]` & kisaran P10–P90 bila berasal dari RAB.
 */
export function buildRabShareSummary(input: RabShareSummaryInput): string {
  const { indicativeLine, p10P90Label: noteRange } = extractRabNoteHighlights(input.notes);
  const isIndicative = Boolean(input.isIndicative || indicativeLine);
  const hasExplicitRange =
    typeof input.p10 === "number" &&
    typeof input.p90 === "number" &&
    Number.isFinite(input.p10) &&
    Number.isFinite(input.p90) &&
    input.p90 >= input.p10 &&
    input.p90 > 0;
  const p10P90Line = hasExplicitRange
    ? `Kisaran P10–P90: ${formatRupiahPlain(input.p10!)} – ${formatRupiahPlain(input.p90!)}`
    : noteRange;
  const lines: string[] = [];

  lines.push(`*Ringkasan Penawaran RAB — ${input.title}*`);
  if (input.code) lines.push(`Kode: ${input.code}`);
  if (input.customerName) lines.push(`Klien: ${input.customerName}`);
  if (input.location) lines.push(`Lokasi: ${input.location}`);
  lines.push(`Total Penawaran: *${formatRupiahPlain(input.totalSelling)}*`);
  if (p10P90Line) lines.push(p10P90Line);
  lines.push(`Masa Berlaku: ${Math.max(1, input.validityDays ?? 30)} hari`);

  if (input.topCategories && input.topCategories.length > 0) {
    lines.push("");
    lines.push("Ringkasan Paket Utama:");
    for (const cat of input.topCategories.slice(0, 6)) {
      lines.push(`• ${cat.name}: ${formatRupiahPlain(cat.amount)}`);
    }
  }

  if (isIndicative) {
    lines.push("");
    lines.push(
      indicativeLine ??
        `${INDICATIVE_WARNING_TAG} Estimasi awal masih menggunakan sebagian asumsi dasar dan wajib verifikasi survei/harga lokal sebelum kontrak mengikat.`,
    );
  }

  lines.push("");
  lines.push("Mohon konfirmasi persetujuan Bapak/Ibu dengan membalas pesan ini: *SETUJU*.");
  return lines.join("\n");
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const digits = String(phone ?? "").replace(/[^\d]/g, "");
  const normalized = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
