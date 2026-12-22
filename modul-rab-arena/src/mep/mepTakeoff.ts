import { PACKAGE_LABELS } from "../data/config";
import type { BoqItem } from "../data/types";
import type { ElectricalResult, HvacResult, MepTakeoff, MepTakeoffLine, PlumbingResult } from "./types";

/* ============================================================================
 * Takeoff MEP → BOQ Engine RAB (transparan, anti double-count)
 *
 * Aturan rekonsiliasi:
 * 1. Item lama yang sudah ada (lump-sum) diperbarui volumenya via variabel:
 *    - listrik.titik  ← jumlah_titik_listrik (= electrical.pointCount)
 *    - sanitair.air   ← jumlah_titik_air     (= plumbing.fixturePointCount)
 *    Pipa/kabel cabang per titik SUDAH termasuk di A.SNT.AIR / A.LST.TITIK.
 * 2. Item baru ber-id "mep.*" hanya untuk lingkup DI LUAR lump-sum lama
 *    (grup MCB, sub-panel, pipa induk, grease trap, sumur resapan, talang
 *    tegak, floor drain tambahan KM, exhaust fan, unit AC, kabel feeder).
 * ========================================================================== */

export const MEP_INDICATIVE_UNIT_PRICES: Record<string, number> = {
  "mep.mcb_grup": 185_000,
  "mep.panel_tambahan": 1_250_000,
  "mep.pipa_induk_air": 95_000,
  "mep.pipa_air_kotor": 165_000,
  "mep.pipa_air_bekas": 135_000,
  "mep.talang_tegap": 110_000,
  "mep.floor_drain": 175_000,
  "mep.grease_trap": 1_500_000,
  "mep.sumur_resapan": 2_250_000,
  "mep.exhaust_fan": 450_000,
  "mep.ac_unit": 4_500_000,
  "mep.kabel_feeder": 55_000,
};

const PRICE_SOURCE_NOTE =
  "Estimasi indikatif perencanaan MEP (perlu verifikasi harga setempat / penawaran vendor)";

function line(
  code: string,
  name: string,
  unit: string,
  qty: number,
  category: MepTakeoffLine["category"],
  boqWorkItemId: string,
  includedInExistingItem: boolean,
  formula: string,
  variableKey?: string,
): MepTakeoffLine {
  return {
    code,
    name,
    unit,
    qty: Math.round(qty * 100) / 100,
    category,
    boqWorkItemId,
    includedInExistingItem,
    formula,
    ...(variableKey ? { variableKey } : {}),
    ...(includedInExistingItem ? {} : { indicativeUnitPrice: MEP_INDICATIVE_UNIT_PRICES[code] ?? 0 }),
  };
}

export function buildMepTakeoff(input: {
  electrical: ElectricalResult;
  plumbing: PlumbingResult;
  hvac: HvacResult;
}): MepTakeoff {
  const { electrical, plumbing, hvac } = input;
  const circuitCount = electrical.circuits.length;
  const extraPanels = Math.max(0, electrical.panels.length - 1);
  const acCount = hvac.acUnits.length;
  const exhaustCount = hvac.exhaustFans.length;

  const lines: MepTakeoffLine[] = [
    line(
      "listrik.titik",
      "Titik listrik (lampu + saklar + stopkontak)",
      "titik",
      electrical.pointCount,
      "listrik",
      "listrik.titik",
      true,
      `titik lampu (${electrical.lighting.length}) + saklar (${electrical.switches.length}) + stopkontak (${electrical.outlets.length})`,
    ),
    line(
      "sanitair.air",
      "Titik air bersih & buangan",
      "titik",
      plumbing.fixturePointCount,
      "plumbing",
      "sanitair.air",
      true,
      "kloset + shower + wastafel + kitchen sink + keran + mesin cuci + floor drain",
    ),
    line(
      "mep.mcb_grup",
      "Grup MCB sirkuit seimbang (penerangan/umum/dapur/AC/khusus)",
      "unit",
      circuitCount,
      "listrik",
      "mep.mcb_grup",
      false,
      `jumlah grup sirkuit pada panel: ${electrical.circuits.map((c) => `${c.id}(${c.breakerA}A)`).join(", ")}`,
      "mep_mcb_grup",
    ),
    line(
      "mep.panel_tambahan",
      "Sub-panel MCB lantai atas",
      "unit",
      extraPanels,
      "listrik",
      "mep.panel_tambahan",
      false,
      `jumlah panel MEP (${electrical.panels.length}) − 1 panel utama yang sudah dihitung di listrik.panel`,
      "mep_panel_tambahan",
    ),
    line(
      "mep.kabel_feeder",
      'Kabel feeder NYM di konduit dari panel ke pusat grup sirkuit',
      "m'",
      electrical.feederM,
      "listrik",
      "mep.kabel_feeder",
      false,
      `Σ jarak panel→titik pusat sirkuit × 1,15 + 2 m per sirkuit (cabang per titik sudah termasuk listrik.titik)`,
      "mep_kabel_feeder_m",
    ),
    line(
      "mep.pipa_induk_air",
      'Pipa induk air bersih PVC AW 3/4" (meter → toren → header basah)',
      "m'",
      plumbing.cleanWaterTrunkM,
      "plumbing",
      "mep.pipa_induk_air",
      false,
      `rute meter→toren (naik ${plumbing.cleanWaterTrunkM > 0 ? "±" : ""}) + toren→header; pipa cabang 1/2" per titik sudah termasuk sanitair.air`,
      "mep_pipa_induk_air_m",
    ),
    line(
      "mep.pipa_air_kotor",
      'Pipa induk air kotor PVC 4" (wet stack → bio-septic tank, slope ≥ 2%)',
      "m'",
      plumbing.blackwaterTrunkM,
      "sanitasi",
      "mep.pipa_air_kotor",
      false,
      "rute ortogonal wet-stack → bio-septic; pipa 4\" per titik kloset sudah termasuk sanitair.air",
      "mep_pipa_air_kotor_m",
    ),
    line(
      "mep.pipa_air_bekas",
      'Pipa induk air bekas PVC 3" (grease trap/bak kontrol → resapan, slope ≥ 2%)',
      "m'",
      plumbing.greywaterTrunkM,
      "sanitasi",
      "mep.pipa_air_bekas",
      false,
      "grease trap → bak kontrol + bak kontrol → resapan/pembuangan kota",
      "mep_pipa_air_bekas_m",
    ),
    line(
      "mep.talang_tegap",
      "Talang tegak / rainwater downpipe PVC 3\" + saluran ke sumur resapan",
      "m'",
      plumbing.rainwaterM,
      "drainase",
      "mep.talang_tegap",
      false,
      `jumlah downpipe × (tinggi bangunan + rute horizontal ke sumur resapan)`,
      "mep_talang_tegap_m",
    ),
    line(
      "mep.floor_drain",
      "Floor drain stainless + perangkap bau",
      "unit",
      plumbing.floorDrainCount,
      "sanitasi",
      "mep.floor_drain",
      false,
      "1 unit per kamar mandi (+ ekstra bila luas > 5 m²), dapur, area cuci",
      "mep_floor_drain_unit",
    ),
    line(
      "mep.grease_trap",
      "Grease trap / penangkap lemak dapur",
      "unit",
      plumbing.greaseTrapCount,
      "sanitasi",
      "mep.grease_trap",
      false,
      "1 unit bila ada dapur (wajib sebelum air bekas dapur masuk bak kontrol)",
      "mep_grease_trap_unit",
    ),
    line(
      "mep.sumur_resapan",
      "Sumur resapan air hujan",
      "unit",
      plumbing.soakawayCount,
      "drainase",
      "mep.sumur_resapan",
      false,
      `ceil(luas atap / 40 m²), minimum 1 unit`,
      "mep_sumur_resapan_unit",
    ),
    line(
      "mep.exhaust_fan",
      "Exhaust fan + ducting plafon (KM/dapur landlocked)",
      "unit",
      exhaustCount,
      "hvac",
      "mep.exhaust_fan",
      false,
      "ruang basah tanpa bukaan luar/lightwell: " + (exhaustCount ? hvac.exhaustFans.map((e) => e.roomId).join(", ") : "tidak ada"),
      "mep_exhaust_fan_unit",
    ),
    line(
      "mep.ac_unit",
      "Unit AC split (indoor + outdoor) terpasang",
      "unit",
      acCount,
      "hvac",
      "mep.ac_unit",
      false,
      `${acCount} unit × (kamar 500 BTU/m², ruang keluarga 550 BTU/m², min 5000 BTU)`,
      "mep_ac_unit_unit",
    ),
  ];

  const variables: Record<string, number> = {};
  for (const l of lines) {
    if (l.variableKey) variables[l.variableKey] = l.qty;
  }
  variables.jumlah_titik_listrik = electrical.pointCount;
  variables.jumlah_titik_air = plumbing.fixturePointCount;
  variables.mep_total_va = electrical.totalVa;
  variables.mep_daya_disarankan_va = electrical.recommendedVa;
  variables.mep_konduit_m = electrical.conduitM;
  variables.mep_septic_m3 = plumbing.septicVolumeM3;
  variables.mep_air_bersih_cabang_m = plumbing.cleanWaterBranchM;
  variables.mep_air_kotor_cabang_m = plumbing.blackwaterBranchM;
  variables.mep_air_bekas_cabang_m = plumbing.greywaterBranchM;
  variables.mep_kondensat_ac_m = plumbing.condensateM;

  return {
    lines,
    electricalPointCount: electrical.pointCount,
    waterPointCount: plumbing.fixturePointCount,
    totalNewItems: lines.filter((l) => !l.includedInExistingItem && l.qty > 0).length,
    variables,
  };
}

/** Buat BoqItem custom untuk item `mep.*` (extraItems computeRab). Item terkait item lama dilewati. */
export function buildMepBoqExtraItems(takeoff: MepTakeoff): BoqItem[] {
  const items: BoqItem[] = [];
  for (const l of takeoff.lines) {
    if (l.includedInExistingItem || l.qty <= 0) continue;
    const packageKey = l.category === "listrik" ? "listrik_air" : "sanitair";
    const packageLabel = PACKAGE_LABELS[packageKey as keyof typeof PACKAGE_LABELS] ?? packageKey;
    const unitPrice = l.indicativeUnitPrice ?? MEP_INDICATIVE_UNIT_PRICES[l.code] ?? 0;
    const amount = Math.round(l.qty * unitPrice);
    items.push({
      id: `boq-${l.boqWorkItemId}`,
      workItemId: l.boqWorkItemId,
      packageKey,
      packageLabel,
      uraian: l.name,
      satuan: l.unit,
      volume: l.qty,
      unitPrice,
      amount,
      directUnitPrice: unitPrice,
      directAmount: amount,
      rumus: l.formula,
      variables: l.variableKey ? { [l.variableKey]: l.qty } : { qty: l.qty },
      kelasSumber: "terukur",
      keyakinan: "Perlu cek",
      relasi: "mep",
      komponen: [],
      faktor: [{ nama: "Sumber harga", nilai: 1, sumber: PRICE_SOURCE_NOTE }],
      priceDate: "2026-12-20",
      verified: false,
      custom: true,
    });
  }
  return items;
}

export interface MepReconciliation {
  /** Volume presisi untuk item lama (pengganti angka lump-sum), tanpa item baru. */
  existingItemQuantities: { workItemId: string; volume: number; source: string }[];
  /** Item baru yang aman ditambahkan (tidak bentrok dengan workItemId yang sudah ada). */
  newItems: MepTakeoffLine[];
  /** Item baru yang dilewati karena workItemId sudah ada di katalog (anti double-count). */
  skippedDuplicates: string[];
  /** Total porsi kuantitas yang sudah tercakup item lama (tidak ditagih dua kali). */
  includedLines: string[];
}

/** Rekonsiliasi 100% baris takeoff terhadap daftar workItem yang sudah ada. */
export function reconcileMepWithExistingItems(
  takeoff: MepTakeoff,
  existingWorkItemIds: readonly string[],
): MepReconciliation {
  const existing = new Set(existingWorkItemIds);
  const newItems: MepTakeoffLine[] = [];
  const skippedDuplicates: string[] = [];
  for (const l of takeoff.lines) {
    if (l.includedInExistingItem) continue;
    if (existing.has(l.boqWorkItemId)) {
      skippedDuplicates.push(l.boqWorkItemId);
      continue;
    }
    if (l.qty > 0) newItems.push(l);
  }
  return {
    existingItemQuantities: [
      {
        workItemId: "listrik.titik",
        volume: takeoff.electricalPointCount,
        source: "MEP: jumlah titik lampu + saklar + stopkontak (variabel jumlah_titik_listrik)",
      },
      {
        workItemId: "sanitair.air",
        volume: takeoff.waterPointCount,
        source: "MEP: jumlah titik air bersih & buangan (variabel jumlah_titik_air)",
      },
    ],
    newItems,
    skippedDuplicates,
    includedLines: takeoff.lines.filter((l) => l.includedInExistingItem).map((l) => l.code),
  };
}
