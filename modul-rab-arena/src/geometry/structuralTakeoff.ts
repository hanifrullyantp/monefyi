import type {
  BuildingModel,
  ElementTakeoff,
  StructuralCrossSections,
  StructuralTakeoffResult,
} from "../data/types";
import type { DerivedGeometry } from "./derived";
import { round2 } from "./polygon";

/**
 * Penampang struktur tipikal & rasio pembesian per elemen untuk rumah tinggal,
 * dikalibrasi terhadap median set kalibrasi korpus RAB nyata (`data/benchmark/rab-nyata/`):
 * - `rab-09a-poltekbang-36-pagaralam-batamerah/boq.json` (1 lt, 36 m²): beton sloof+kolom+balok = 4,42 m³ (0,123 m³/m²).
 * - `rab-18a-poltekbang-36-samarinda-batamerah/boq.json` (1 lt, 36 m²): sloof 1,245 + kolom 1,04 + balok 0,93 = 3,215 m³ (0,089 m³/m²).
 * - `rab-19-unsrat-60-greenhill-minut/boq.json` (1 lt, 60 m²): sloof 15/20 (2,88 m³), kolom 11/11 (4,20 m³) + 14/25 (0,71 m³), ring balok 11/14 (1,71 m³) (0,163 m³/m²).
 * - `rab-20-unsrat-70-purikelapagading-minut/boq.json` & `rab-04-umt-bogor-2lt` (2 lt, 67–70 m²): struktur 2 lantai bertingkat (kolom utama, balok induk, plat, tangga).
 */
export const KALIBRASI_STRUKTUR_SUMBER =
  "Median set kalibrasi korpus RAB nyata (data/benchmark/rab-nyata/: rab-09a, rab-18a, rab-19, rab-20)";

export const DEFAULT_STRUCTURAL_1LT: StructuralCrossSections = {
  sloofW: 0.15,
  sloofH: 0.2,
  sloofSteelKgM3: 110,
  kolomPraktisW: 0.11,
  kolomPraktisD: 0.11,
  kolomPraktisSteelKgM3: 120,
  kolomPraktisSpacingM: 3.0,
  kolomStrukturW: 0.15,
  kolomStrukturD: 0.2,
  kolomStrukturSteelKgM3: 140,
  ringBalokW: 0.12,
  ringBalokH: 0.18,
  ringBalokSteelKgM3: 110,
  balokW: 0.15,
  balokH: 0.25,
  balokSteelKgM3: 140,
  platTebal: 0.12,
  platSteelKgM3: 95,
  tanggaBetonPerLantai: 1.65,
  tanggaSteelKgM3: 125,
  tanggaBekistingPerLantai: 7.5,
};

export const DEFAULT_STRUCTURAL_2LT: StructuralCrossSections = {
  sloofW: 0.2,
  sloofH: 0.3,
  sloofSteelKgM3: 135,
  kolomPraktisW: 0.11,
  kolomPraktisD: 0.11,
  kolomPraktisSteelKgM3: 120,
  kolomPraktisSpacingM: 3.0,
  kolomStrukturW: 0.2,
  kolomStrukturD: 0.25,
  kolomStrukturSteelKgM3: 155,
  ringBalokW: 0.12,
  ringBalokH: 0.18,
  ringBalokSteelKgM3: 110,
  balokW: 0.15,
  balokH: 0.3,
  balokSteelKgM3: 145,
  platTebal: 0.12,
  platSteelKgM3: 95,
  tanggaBetonPerLantai: 1.65,
  tanggaSteelKgM3: 125,
  tanggaBekistingPerLantai: 7.5,
};

function mergeSections(model: BuildingModel): StructuralCrossSections {
  const base = model.floors > 1 ? DEFAULT_STRUCTURAL_2LT : DEFAULT_STRUCTURAL_1LT;
  return { ...base, ...(model.structuralSpec ?? {}) };
}

function zeroElement(): ElementTakeoff {
  return { count: 0, length: 0, area: 0, betonM3: 0, besiKg: 0, bekistingM2: 0 };
}

/**
 * Takeoff struktur per elemen berdasarkan geometri poligon & penampang terkalibrasi.
 * Semua hasil deterministik, terbulatkan 2 desimal, dan >= 0.
 */
export function computeStructuralTakeoff(
  model: BuildingModel,
  g: Pick<
    DerivedGeometry,
    | "groundArea"
    | "groundPerimeter"
    | "groundInteriorWallLength"
    | "outerWallLength"
    | "interiorWallLength"
    | "totalFloorArea"
    | "footprintArea"
    | "footprintWidth"
    | "footprintDepth"
    | "totalHeight"
  > & { groundCarportArea?: number },
): StructuralTakeoffResult {
  const sec = mergeSections(model);
  const floors = Math.max(1, model.floors);

  // C-02: panjang pondasi tetap (outer + ground interior) dipertahankan untuk uji kontrak struktur.
  const panjangPondasi = round2(Math.max(0, g.groundPerimeter + g.groundInteriorWallLength));
  // Panjang pondasi menerus batu kali nyata:
  // - footplat (2 lt): pondasi utama ada di tapak kolom; pasangan batu kali hanya rollag/keliling ringan.
  // - batu_kali: keliling luar penuh + 65% dinding dalam bersekat (partisi ringan KM/WC bertumpu pada sloof/rabat).
  const isFootplat = model.foundation === "footplat";
  const panjangPondasiMenerus = round2(
    Math.max(0, isFootplat ? g.groundPerimeter * 0.55 + g.groundInteriorWallLength * 0.15 : g.groundPerimeter + g.groundInteriorWallLength * 0.65),
  );

  // 1. Sloof (di atas seluruh jalur pondasi lantai dasar)
  const sloofBeton = round2(panjangPondasi * sec.sloofW * sec.sloofH);
  const sloof: ElementTakeoff = {
    length: panjangPondasi,
    betonM3: sloofBeton,
    besiKg: round2(sloofBeton * sec.sloofSteelKgM3),
    bekistingM2: round2(panjangPondasi * 2 * sec.sloofH),
  };

  // 2. Kolom Struktur (grid portal utama) + Kolom Praktis (perkuatan dinding per jarak 3 m)
  const baysX = Math.max(2, Math.ceil(g.footprintWidth / 3.5) + 1);
  const baysY = Math.max(2, Math.ceil(g.footprintDepth / 3.5) + 1);
  const kolomStrukturCount = Math.max(6, Math.min(24, baysX * baysY));
  const totalWallLength = round2(Math.max(0, g.outerWallLength + g.interiorWallLength));
  const spacing = Math.max(2, sec.kolomPraktisSpacingM);
  const totalKolomSites = Math.max(kolomStrukturCount, Math.ceil(totalWallLength / spacing));
  const kolomPraktisCount = Math.max(0, totalKolomSites - kolomStrukturCount * floors);

  const levelAvgHeight = floors > 0 ? g.totalHeight / floors : 3.2;
  // Rumah 1 lantai sederhana: kolom struktur & kolom praktis dicor di antara pasangan bata -> bekisting 2 sisi terbuka.
  // Rumah >= 2 lantai: kolom struktur portal dicor bebas (4 sisi), kolom praktis tetap jepit dinding (2 sisi).
  const ksBekistingSidesFactor = floors === 1 ? 1 : 2;
  const kolomStrukturLength = round2(kolomStrukturCount * g.totalHeight);
  const ksBeton = round2(kolomStrukturLength * sec.kolomStrukturW * sec.kolomStrukturD);
  const kolomStruktur: ElementTakeoff = {
    count: kolomStrukturCount,
    length: kolomStrukturLength,
    betonM3: ksBeton,
    besiKg: round2(ksBeton * sec.kolomStrukturSteelKgM3),
    bekistingM2: round2(kolomStrukturLength * ksBekistingSidesFactor * (sec.kolomStrukturW + sec.kolomStrukturD)),
  };

  const kolomPraktisLength = round2(kolomPraktisCount * levelAvgHeight);
  const kpBeton = round2(kolomPraktisLength * sec.kolomPraktisW * sec.kolomPraktisD);
  const kolomPraktis: ElementTakeoff = {
    count: kolomPraktisCount,
    length: kolomPraktisLength,
    betonM3: kpBeton,
    besiKg: round2(kpBeton * sec.kolomPraktisSteelKgM3),
    bekistingM2: round2(kolomPraktisLength * (sec.kolomPraktisW + sec.kolomPraktisD)),
  };

  const kolom: ElementTakeoff = {
    count: kolomStrukturCount + kolomPraktisCount,
    length: round2(kolomStrukturLength + kolomPraktisLength),
    betonM3: round2(ksBeton + kpBeton),
    besiKg: round2(kolomStruktur.besiKg + kolomPraktis.besiKg),
    bekistingM2: round2(kolomStruktur.bekistingM2 + kolomPraktis.bekistingM2),
  };

  // 3. Ring Balok (lantai paling atas) + Balok Induk (lantai penopang plat saat floors > 1)
  const topWallLength =
    floors === 1 ? totalWallLength : round2(totalWallLength / floors);
  const rbBeton = round2(topWallLength * sec.ringBalokW * sec.ringBalokH);
  const ringBalok: ElementTakeoff = {
    length: topWallLength,
    betonM3: rbBeton,
    besiKg: round2(rbBeton * sec.ringBalokSteelKgM3),
    bekistingM2: round2(topWallLength * 2 * sec.ringBalokH),
  };

  const upperLevels = Math.max(0, floors - 1);
  const balokLength = upperLevels > 0 ? round2(topWallLength * upperLevels) : 0;
  const biBeton = round2(balokLength * sec.balokW * sec.balokH);
  const balokInduk: ElementTakeoff =
    upperLevels > 0
      ? {
          length: balokLength,
          betonM3: biBeton,
          besiKg: round2(biBeton * sec.balokSteelKgM3),
          bekistingM2: round2(balokLength * (2 * sec.balokH + sec.balokW)),
        }
      : zeroElement();

  const balok: ElementTakeoff = {
    length: round2(ringBalok.length! + balokInduk.length!),
    betonM3: round2(ringBalok.betonM3 + balokInduk.betonM3),
    besiKg: round2(ringBalok.besiKg + balokInduk.besiKg),
    bekistingM2: round2(ringBalok.bekistingM2 + balokInduk.bekistingM2),
  };

  // 4. Plat Lantai Beton (untuk floors > 1, dikurangi bukaan void tangga ~4,5 m²)
  const upperFloorArea = Math.max(0, g.totalFloorArea - g.footprintArea);
  const stairVoidArea = upperLevels > 0 && upperFloorArea > 8 ? 4.5 * upperLevels : 0;
  const luasPlat = round2(Math.max(0, upperFloorArea - stairVoidArea));
  const platBeton = round2(luasPlat * sec.platTebal);
  const plat: ElementTakeoff =
    upperLevels > 0 && luasPlat > 0
      ? {
          area: luasPlat,
          betonM3: platBeton,
          besiKg: round2(platBeton * sec.platSteelKgM3),
          bekistingM2: luasPlat,
        }
      : zeroElement();

  // 5. Tangga Beton Bertulang (floors > 1)
  const tanggaBeton = round2(upperLevels * sec.tanggaBetonPerLantai);
  const tangga: ElementTakeoff =
    upperLevels > 0
      ? {
          count: upperLevels,
          betonM3: tanggaBeton,
          besiKg: round2(tanggaBeton * sec.tanggaSteelKgM3),
          bekistingM2: round2(upperLevels * sec.tanggaBekistingPerLantai),
        }
      : zeroElement();

  // 6. Footplat (jika model.foundation === 'footplat') & Item Bawah Pondasi / Lantai Kerja (D-02)
  const footplatPadBeton = 0.8 * 0.8 * 0.22; // ~0,141 m³ per telapak kolom rumah tinggal 2 lt
  const footplatBeton = isFootplat ? round2(kolomStrukturCount * footplatPadBeton) : 0;
  const footplat: ElementTakeoff = isFootplat
    ? {
        count: kolomStrukturCount,
        betonM3: footplatBeton,
        besiKg: round2(footplatBeton * 125),
        bekistingM2: round2(kolomStrukturCount * 4 * 0.8 * 0.25),
      }
    : zeroElement();

  const pondasiTambahan = {
    aanstampingM3: round2(panjangPondasiMenerus * 0.75 * 0.15),
    urugPasirPondasiM3: round2(panjangPondasiMenerus * 0.65 * 0.06),
    lantaiKerjaM3: round2(Math.max(0, g.groundArea - (g.groundCarportArea ?? 0)) * 0.05),
  };

  return {
    status: model.structureConfirmed ? "terkonfirmasi" : "asumsi_struktur",
    kalibrasiSumber: KALIBRASI_STRUKTUR_SUMBER,
    panjangPondasi,
    panjangPondasiMenerus,
    sloof,
    kolomStruktur,
    kolomPraktis,
    kolom,
    ringBalok,
    balokInduk,
    balok,
    plat,
    tangga,
    footplat,
    pondasiTambahan,
    totalBetonM3: round2(sloof.betonM3 + kolom.betonM3 + balok.betonM3 + plat.betonM3 + tangga.betonM3 + footplat.betonM3),
    totalBesiKg: round2(sloof.besiKg + kolom.besiKg + balok.besiKg + plat.besiKg + tangga.besiKg + footplat.besiKg),
    totalBekistingM2: round2(
      sloof.bekistingM2 + kolom.bekistingM2 + balok.bekistingM2 + plat.bekistingM2 + tangga.bekistingM2 + footplat.bekistingM2,
    ),
  };
}
