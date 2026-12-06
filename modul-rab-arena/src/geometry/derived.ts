import type { BuildingModel, Opening, OpeningType, Room } from "../data/types";
import { generateLayout } from "./layout";
import { boundingBox, polygonArea, polygonPerimeter, round2, sharedEdgeLength, type Polygon } from "./polygon";
import { computeStructuralTakeoff } from "./structuralTakeoff";

export interface DerivedGeometry {
  footprintWidth: number;
  footprintDepth: number;
  /** Luas tapak lantai dasar, bukan jumlah seluruh lantai. */
  footprintArea: number;
  totalFloorArea: number;
  floorAreas: number[];
  groundArea: number;
  groundPerimeter: number;
  levels: number;
  outerWallLength: number;
  interiorWallLength: number;
  groundInteriorWallLength: number;
  wallOuterArea: number;
  wallInnerArea: number;
  /** Porsi dinding di atas ketinggian plafon hingga ring balok/plat (C-04). */
  wallAboveCeilingArea: number;
  openingArea: number;
  outerOpeningArea: number;
  innerOpeningArea: number;
  openingSource: "denah" | "asumsi_konstanta";
  netWallArea: number;
  /** Luas ruangan berplafon saja (carport, teras terbuka, & void tangga dikecualikan). */
  ceilingArea: number;
  /** Keliling ruang berplafon untuk list plafon & plint (C-04 / D-02). */
  ceilingPerimeter: number;
  /** Luas ruang carport di dalam denah (m²). */
  carportArea: number;
  /** Luas ruang carport pada lantai dasar saja (m²). */
  groundCarportArea: number;
  /** Luas ruang teras di dalam denah (m²). */
  terraceArea: number;
  /** Luas lantai ruang tertutup selain carport & teras (m²). */
  enclosedFloorArea: number;
  wetArea: number;
  wetPerimeter: number;
  /** Keliling khusus ruang kamar mandi/WC (tanpa dapur) untuk keramik dinding basah. */
  bathroomPerimeter: number;
  bathroomCount: number;
  kitchenBacksplashArea: number;
  hasKitchen: boolean;
  roofProjectedArea: number;
  roofArea: number;
  roofPerimeter: number;
  totalHeight: number;
  roomsByLevel: Room[][];
  roomCount: number;
  doorCount: number;
  windowCount: number;
  /** Panjang dinding luar per ruangan (untuk penempatan jendela). */
  exteriorByRoom: Record<string, number>;
  /** Total bidang dinding bersama antar ruangan (dihitung sekali). */
  sharedWallLength: number;
}

export const DOOR_AREA = 1.9;
export const WINDOW_AREA = 1.2;

const DEFAULT_OPENING_HEIGHT: Record<OpeningType, number> = {
  pintu: 2.0,
  pintu_geser: 2.0,
  jendela: 1.2,
  bouvenlight: 0.5,
};

function summarizeOpenings(openings: readonly Opening[]): {
  doorCount: number;
  windowCount: number;
  openingArea: number;
  outerOpeningArea: number;
  innerOpeningArea: number;
} {
  let doorCount = 0;
  let windowCount = 0;
  let outerOpeningArea = 0;
  let innerOpeningArea = 0;
  for (const op of openings) {
    const t: OpeningType =
      op.type ??
      (op.kind === "jendela" || op.kind === "window" || op.kind === "kaca_mati" ? "jendela" : "pintu");
    const isDoor = t === "pintu" || t === "pintu_geser";
    if (isDoor) doorCount++;
    else if (t === "jendela" || t === "bouvenlight") windowCount++;
    const w = Math.max(0, Number.isFinite(op.width) ? op.width : isDoor ? 0.9 : 1.0);
    const h = Math.max(0, Number.isFinite(op.height) ? op.height! : DEFAULT_OPENING_HEIGHT[t] ?? 1.2);
    const area = w * h;
    const isExterior =
      op.wall === "luar"
        ? true
        : op.wall === "dalam"
          ? false
          : op.toExterior !== undefined
            ? op.toExterior
            : !isDoor || (op.roomIds?.length ?? 0) <= 1;
    if (isExterior) outerOpeningArea += area;
    else innerOpeningArea += area;
  }
  return {
    doorCount,
    windowCount,
    openingArea: outerOpeningArea + innerOpeningArea,
    outerOpeningArea,
    innerOpeningArea,
  };
}

const OUTDOOR_OPEN_ROOMS = new Set<Room["fungsi"]>(["teras", "carport"]);
const INDOOR_OPEN_PLAN_ROOMS = new Set<Room["fungsi"]>([
  "ruang_tamu",
  "ruang_makan",
  "ruang_keluarga",
  "koridor",
  "tangga",
  "dapur",
]);

function roomCompactFactor(area: number, perim: number): number {
  if (area <= 0 || perim <= 0) return 1;
  // Normal rooms have perimeter <= 4.4 * sqrt(area); skinny BSP strips (> ~3:1) are scaled down.
  return Math.min(1, (4.4 * Math.sqrt(area)) / perim);
}

/**
 * Geometri murni dari BuildingModel berbasis poligon.
 * - dinding luar = keliling footprint tertutup (teras/carport terbuka dikecualikan dari batas luar dan dipindah ke bidang temu ruang terbuka ↔ ruang dalam)
 * - dinding dalam = Σ bidang bersama ruang bersekat (zona open-plan tamu/makan/keluarga/koridor/tangga/dapur tidak bersekat bata penuh) + sisa perimeter tak tertutup
 * - tinggi pasangan dinding netto = tinggi lantai dikurangi balok struktur/ring balok di atasnya
 * - luas bukaan = dari `model.openings` jika ada (pintu/pintu_geser/jendela/bouvenlight/kind), atau rumus lama `doors × 1,9 + windows × 1,2`
 */
export function deriveGeometry(model: BuildingModel): DerivedGeometry {
  const rooms = generateLayout(model);
  const level0 = model.levels[0]?.footprint;
  const fp0: Polygon = level0?.points?.length ? level0.points : [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 7.5 }, { x: 0, y: 7.5 }];
  const box0 = boundingBox(fp0);

  let outer = 0, inner = 0, groundInner = 0, wallOuterArea = 0, wallInnerArea = 0, wallAboveCeilingArea = 0;
  let area = 0, wetArea = 0, wetPerimeter = 0, totalHeight = 0, shared = 0;
  let ceilingArea = 0, ceilingPerimeter = 0, carportArea = 0, groundCarportArea = 0, terraceArea = 0, enclosedRoomsArea = 0;
  let bathroomPerimeter = 0, bathroomCount = 0, kitchenBacksplashArea = 0, hasKitchen = false;
  const ceilingHeight = Math.max(2.2, model.ceilingHeight ?? 3.0);
  const exteriorByRoom: Record<string, number> = {};

  model.levels.forEach((level) => {
    const fp: Polygon = level.footprint.points?.length ? level.footprint.points : fp0;
    const perimeter = polygonPerimeter(fp);
    const levelRooms = rooms.filter((room) => room.level === level.index);

    let levelSharedRaw = 0;
    let openToOpen = 0;
    let openOuterOnFp = 0;
    let openToIndoor = 0;
    let enclosedShared = 0;

    const roomStats = new Map<Room, { area: number; perim: number; compact: number }>();
    for (const room of levelRooms) {
      const rArea = polygonArea(room.polygon);
      const rPerim = polygonPerimeter(room.polygon);
      const compact = roomCompactFactor(rArea, rPerim);
      roomStats.set(room, { area: rArea, perim: rPerim, compact });
    }

    for (let i = 0; i < levelRooms.length; i++) {
      const ra = levelRooms[i];
      const aOut = OUTDOOR_OPEN_ROOMS.has(ra.fungsi);
      const aPlan = INDOOR_OPEN_PLAN_ROOMS.has(ra.fungsi);
      for (let j = i + 1; j < levelRooms.length; j++) {
        const rb = levelRooms[j];
        const s = sharedEdgeLength(ra.polygon, rb.polygon);
        if (s <= 0) continue;
        levelSharedRaw += s;
        const bOut = OUTDOOR_OPEN_ROOMS.has(rb.fungsi);
        const bPlan = INDOOR_OPEN_PLAN_ROOMS.has(rb.fungsi);
        if (aOut && bOut) {
          openToOpen += s;
          continue;
        }
        if (aOut !== bOut) {
          openToIndoor += s;
          continue;
        }
        if (aPlan && bPlan) continue;
        const isServiceWet =
          ra.fungsi === "kamar_mandi" ||
          rb.fungsi === "kamar_mandi" ||
          ra.fungsi === "cuci" ||
          rb.fungsi === "cuci";
        const scale = isServiceWet
          ? Math.min(roomStats.get(ra)!.compact, roomStats.get(rb)!.compact)
          : 1;
        enclosedShared += s * scale;
      }
    }

    for (const room of levelRooms) {
      const ext = sharedEdgeLength(room.polygon, fp);
      exteriorByRoom[room.id] = round2(ext);
      if (OUTDOOR_OPEN_ROOMS.has(room.fungsi)) openOuterOnFp += ext;
      const { area: rArea, perim: rPerim, compact } = roomStats.get(room)!;
      if (room.fungsi === "carport") {
        carportArea += rArea;
        if (level.index === 0) groundCarportArea += rArea;
      }
      else if (room.fungsi === "teras") terraceArea += rArea;
      else enclosedRoomsArea += rArea;
      if (room.fungsi !== "carport" && room.fungsi !== "teras") {
        ceilingArea += rArea;
        ceilingPerimeter += rPerim;
      }
      if (room.wet) {
        wetArea += rArea;
        wetPerimeter += rPerim;
      }
      if (room.fungsi === "kamar_mandi") {
        bathroomPerimeter += rPerim * compact;
        bathroomCount += 1;
      } else if (room.fungsi === "dapur") {
        hasKitchen = true;
        // Backsplash meja dapur realistis (~1/4 keliling ruang maks 3 m × tinggi 0,6 m)
        kitchenBacksplashArea += Math.min(rPerim * 0.25, 3.0) * 0.6;
      }
    }

    const roomPerimeterSum = levelRooms.reduce((s, r) => s + roomStats.get(r)!.perim, 0);
    const extraUncovered = Math.max(0, (roomPerimeterSum - perimeter) / 2 - levelSharedRaw);
    // Dinding pasangan bata netto mengecualikan sisi terbuka teras/carport & sekat open-plan
    const masonryOuter = levelRooms.length > 0 ? Math.max(0, perimeter - openOuterOnFp + openToIndoor) : perimeter;
    const masonryInner = Math.max(0, enclosedShared + extraUncovered);
    // Panjang grid struktur: bangunan bertingkat menjaga kontinuitas portal (balok/sloof) di zona open-plan;
    // rumah 1 lantai mengikuti dinding pemikul/bersekat nyata.
    const structuralInner =
      model.floors > 1
        ? Math.max(0, Math.max(levelSharedRaw, (roomPerimeterSum - perimeter) / 2) - openToOpen)
        : masonryInner;

    // Tinggi bersih pasangan dinding (dikurangi ring balok / balok induk di puncak lantai)
    const beamDeduct = level.index === model.levels.length - 1 ? 0.20 : 0.28;
    const wallHeightOuter = Math.max(2.0, level.height - beamDeduct);
    const wallHeightInner = Math.min(wallHeightOuter, ceilingHeight);

    outer += perimeter;
    inner += structuralInner;
    shared += levelSharedRaw;
    if (level.index === 0) groundInner = structuralInner;
    wallOuterArea += masonryOuter * wallHeightOuter;
    wallInnerArea += masonryInner * wallHeightInner;
    wallAboveCeilingArea += (masonryOuter + masonryInner) * Math.max(0, level.height - ceilingHeight);
    area += polygonArea(fp);
    totalHeight += level.height;
  });

  // Bila belum ada poligon ruang berplafon atau rumah bertingkat tanpa ruang tangga eksplisit
  if (ceilingArea <= 0) {
    ceilingArea = Math.max(0, area - Math.max(0, model.floors - 1) * 4.5);
    ceilingPerimeter = outer + inner * 2;
  } else if (model.floors > 1 && !rooms.some((r) => r.fungsi === "tangga")) {
    ceilingArea = Math.max(0, ceilingArea - (model.floors - 1) * 4.5);
  }
  if (carportArea <= 0 && rooms.length === 0 && model.carport) {
    carportArea = Math.min(Math.max(0, model.landArea - polygonArea(fp0)), 18);
    groundCarportArea = carportArea;
  }

  const hasOpenings = Array.isArray(model.openings) && model.openings.length > 0;
  const openingSource = hasOpenings ? "denah" : "asumsi_konstanta";
  const totalWallGross = wallOuterArea + wallInnerArea;
  const openingSummary = hasOpenings
    ? summarizeOpenings(model.openings!)
    : (() => {
        const openingAreaFallback = model.doors * DOOR_AREA + model.windows * WINDOW_AREA;
        const outerOpen = totalWallGross > 0 ? openingAreaFallback * (wallOuterArea / totalWallGross) : 0;
        const innerOpen = Math.max(0, openingAreaFallback - outerOpen);
        return {
          doorCount: model.doors,
          windowCount: model.windows,
          openingArea: openingAreaFallback,
          outerOpeningArea: outerOpen,
          innerOpeningArea: innerOpen,
        };
      })();
  const { doorCount, windowCount, openingArea, outerOpeningArea, innerOpeningArea } = openingSummary;

  const overhang = model.roof.overhang;
  const slopeFactor = model.roof.type === "datar" ? 1 : 1 / Math.cos((model.roof.pitch * Math.PI) / 180);
  const groundArea = polygonArea(fp0);
  // Carport terbuka lantai dasar (1 lantai) umumnya memakai kanopi terpisah, bukan atap rangka utama.
  const roofBaseArea =
    model.floors === 1 && groundArea > groundCarportArea ? groundArea - groundCarportArea : groundArea;
  const roofBaseScale = groundArea > 0 ? Math.sqrt(roofBaseArea / groundArea) : 1;
  const roofBasePerim = polygonPerimeter(fp0) * roofBaseScale;
  // Pada atap pelana, overhang sisi sopi-sopi (gable end) lazim lebih pendek (~50% tritisan sisi miring) -> rata-rata ~75% overhang.
  const effectiveOverhang = model.roof.type === "pelana" ? overhang * 0.75 : overhang;
  const roofW = box0.w * roofBaseScale + effectiveOverhang * 2;
  const roofD = box0.h * roofBaseScale + overhang * 2;
  // Atap mengikuti luas proyeksi footprint bangunan utama + overhang efektif pada keliling
  const roofProjected = roofBaseArea + roofBasePerim * effectiveOverhang + Math.PI * effectiveOverhang * effectiveOverhang;
  const enclosedFloorArea = rooms.length > 0
    ? round2(enclosedRoomsArea)
    : round2(Math.max(0, area - carportArea - terraceArea));

  return {
    footprintWidth: round2(box0.w),
    footprintDepth: round2(box0.h),
    footprintArea: round2(groundArea),
    totalFloorArea: round2(area),
    floorAreas: model.levels.map(l => round2(polygonArea(l.footprint.points))),
    groundArea: round2(groundArea),
    groundPerimeter: round2(polygonPerimeter(fp0)),
    levels: model.levels.length,
    outerWallLength: round2(outer),
    interiorWallLength: round2(inner),
    groundInteriorWallLength: round2(groundInner),
    wallOuterArea: round2(wallOuterArea),
    wallInnerArea: round2(wallInnerArea),
    wallAboveCeilingArea: round2(wallAboveCeilingArea),
    openingArea: round2(openingArea),
    outerOpeningArea: round2(outerOpeningArea),
    innerOpeningArea: round2(innerOpeningArea),
    openingSource,
    netWallArea: round2(Math.max(0, wallOuterArea + wallInnerArea - openingArea)),
    ceilingArea: round2(Math.max(0, ceilingArea)),
    ceilingPerimeter: round2(Math.max(0, ceilingPerimeter)),
    carportArea: round2(Math.max(0, carportArea)),
    groundCarportArea: round2(Math.max(0, groundCarportArea)),
    terraceArea: round2(Math.max(0, terraceArea)),
    enclosedFloorArea,
    wetArea: round2(wetArea),
    wetPerimeter: round2(wetPerimeter),
    bathroomPerimeter: round2(bathroomPerimeter),
    bathroomCount,
    kitchenBacksplashArea: round2(kitchenBacksplashArea),
    hasKitchen,
    roofProjectedArea: round2(roofProjected),
    roofArea: round2(roofProjected * slopeFactor),
    roofPerimeter: round2(2 * (roofW + roofD)),
    totalHeight: round2(totalHeight),
    roomsByLevel: model.levels.map((level) => rooms.filter((room) => room.level === level.index)),
    roomCount: rooms.length,
    doorCount,
    windowCount,
    exteriorByRoom,
    sharedWallLength: round2(shared),
  };
}

/** Variabel rumus untuk mapping pekerjaan. Semua nama terdokumentasi di DATA_SPEC.md. */
export function formulaVariables(
  model: BuildingModel,
  precomputedGeometry?: DerivedGeometry,
  precomputedStructure?: ReturnType<typeof computeStructuralTakeoff>,
): Record<string, number> {
  const g = precomputedGeometry ?? deriveGeometry(model);
  const st = precomputedStructure ?? computeStructuralTakeoff(model, g);
  const luasCarport = g.carportArea;
  const luasLuar = Math.max(0, model.landArea - g.groundArea - luasCarport);
  const luasDindingLuar = round2(Math.max(0, g.wallOuterArea - g.outerOpeningArea));
  const luasDindingDalamCat = round2(Math.max(0, round2(g.netWallArea * 2) - luasDindingLuar));
  const panjangNok =
    model.roof.type === "datar"
      ? 0
      : model.roof.type === "pelana"
        ? round2(Math.max(g.footprintWidth, g.footprintDepth) + model.roof.overhang * 2)
        : round2(Math.max(g.footprintWidth, g.footprintDepth) + Math.min(g.footprintWidth, g.footprintDepth) * 1.4);
  const panjangTalang =
    model.floors === 1 && model.roof.type === "pelana"
      ? 0
      : model.roof.type === "pelana"
        ? round2((Math.max(g.footprintWidth, g.footprintDepth) + model.roof.overhang * 2) * 2)
        : g.roofPerimeter;
  const panjangRailing = model.floors > 1 ? round2((model.floors - 1) * 6.0) : 0;
  const atapDatar = model.roof.type === "datar" ? 1 : 0;
  const panjangRailingBalkon =
    model.siteScope?.railingBalkon === false
      ? 0
      : model.siteScope?.railingBalkon === true || (model.floors > 1 && model.finishing !== "standar")
        ? round2(
            Math.max(
              0,
              model.siteScope?.panjangRailingBalkon ?? Math.max(3.0, Math.min(8.0, g.footprintWidth * 0.75)),
            ),
          )
        : 0;
  const panjangPagar = model.siteScope?.pagar
    ? round2(Math.max(0, model.siteScope.panjangPagar ?? Math.sqrt(Math.max(0, model.landArea)) * 3))
    : 0;
  const drainaseAktif =
    model.siteScope?.drainase === false
      ? 0
      : model.siteScope?.drainase === true ||
          (model.finishing !== "standar" && model.landArea > g.groundArea + 25)
        ? 1
        : 0;
  const panjangDrainase =
    drainaseAktif > 0
      ? round2(Math.max(0, model.siteScope?.panjangDrainase ?? g.groundPerimeter * 0.65))
      : 0;
  const jumlahPilarFasad =
    model.siteScope?.pilarFasad === false
      ? 0
      : model.siteScope?.pilarFasad === true || (g.terraceArea >= 3 && model.finishing !== "standar")
        ? 2
        : 0;
  const luasKanopiAktif =
    model.siteScope?.kanopi === false
      ? 0
      : model.siteScope?.kanopi === true ||
          (model.finishing !== "standar" && ((model.carport && luasCarport > 0) || g.terraceArea >= 3))
        ? round2(
            Math.max(
              0,
              model.siteScope?.luasKanopi ??
                (model.carport && luasCarport > 0 ? Math.min(luasCarport, 15) : Math.max(4.5, g.terraceArea)),
            ),
          )
        : 0;
  const volPlatTipis =
    model.siteScope?.platTipis === false
      ? 0
      : model.siteScope?.platTipis === true
        ? round2(Math.max(0, model.siteScope.volPlatTipis ?? Math.max(0.35, g.terraceArea * 0.07)))
        : model.floors === 1 && g.terraceArea >= 3 && atapDatar === 1
          ? round2(g.terraceArea * 0.07)
          : 0;
  const durasiProyekBulan = Math.max(1.5, round2(g.totalFloorArea / 30));
  const isFootplat = model.foundation === "footplat";
  const panjangPondasiMenerus = round2(st.panjangPondasiMenerus ?? st.panjangPondasi);
  const footplatCount = st.footplat?.count ?? 0;
  const kelilingDindingKm = round2(
    Math.max(0, g.bathroomPerimeter - Math.max(0, g.bathroomCount) * 0.7),
  );
  const electricalConfirmed = model.assumptions?.electrical?.confirmed === true;
  const jumlahTitikListrik = electricalConfirmed
    ? model.electricalPoints
    : Math.max(
        model.electricalPoints,
        Math.round(g.roomCount * 1.25 + model.bedrooms * 0.6 + (model.floors > 1 ? 3.5 : 0)),
      );

  return {
    luas_lantai: g.totalFloorArea,
    luas_lantai_atas: round2(Math.max(0, g.totalFloorArea - g.footprintArea)),
    luas_dasar: g.groundArea,
    luas_carport: round2(luasCarport),
    luas_teras: g.terraceArea,
    luas_bangunan_tertutup: g.enclosedFloorArea,
    keliling_dasar: g.groundPerimeter,
    keliling_luar: g.outerWallLength,
    panjang_dinding_dalam: g.interiorWallLength,
    luas_dinding_bersih: g.netWallArea,
    luas_dinding_luar: luasDindingLuar,
    luas_dinding_dalam_cat: luasDindingDalamCat,
    luas_bukaan: g.openingArea,
    luas_basah: g.wetArea,
    keliling_basah: g.wetPerimeter,
    keliling_dinding_km: kelilingDindingKm,
    luas_backsplash_dapur: g.kitchenBacksplashArea,
    dapur_aktif: g.hasKitchen ? 1 : 0,
    luas_plafon: g.ceilingArea,
    keliling_plafon: g.ceilingPerimeter,
    luas_atap: g.roofArea,
    keliling_atap: g.roofPerimeter,
    panjang_nok: panjangNok,
    panjang_talang: panjangTalang,
    panjang_railing: panjangRailing,
    panjang_railing_balkon: panjangRailingBalkon,
    atap_datar: atapDatar,
    luas_tanah: model.landArea,
    luas_luar: round2(luasLuar),
    panjang_pagar: panjangPagar,
    panjang_drainase: panjangDrainase,
    luas_drainase_aktif: drainaseAktif,
    jumlah_pilar_fasad: jumlahPilarFasad,
    luas_kanopi_aktif: luasKanopiAktif,
    vol_plat_tipis: volPlatTipis,
    tampak_kanopi: 0,
    tampak_balkon: 0,
    tampak_kolom: 0,
    durasi_proyek_bulan: durasiProyekBulan,
    panjang_pondasi: st.panjangPondasi,
    panjang_pondasi_menerus: panjangPondasiMenerus,
    lebar_galian_pondasi: isFootplat ? 0.6 : 0.85,
    dalam_galian: isFootplat ? 0.55 : model.floors > 1 ? 0.95 : 0.9,
    penampang_pondasi: isFootplat ? 0.14 : model.floors > 1 ? 0.3 : 0.24,
    footplat_aktif: isFootplat ? 1 : 0,
    vol_footplat_beton: st.footplat?.betonM3 ?? 0,
    vol_footplat_besi: st.footplat?.besiKg ?? 0,
    luas_bekisting_footplat: st.footplat?.bekistingM2 ?? 0,
    vol_galian_footplat: isFootplat ? round2(footplatCount * 0.9 * 0.9 * 0.9) : 0,
    finishing_standar: model.finishing === "standar" ? 1 : 0,
    kitchen_set_aktif: model.finishing !== "standar" && g.totalFloorArea >= 60 ? 1 : 0,
    toren_pompa_proyek:
      model.siteScope?.torenPompa !== undefined
        ? model.siteScope.torenPompa ? 1 : 0
        : model.floors > 1 || g.totalFloorArea >= 60 ? 1 : 0,
    jumlah_kolom: st.kolomStruktur.count ?? Math.max(6, Math.ceil(g.groundArea / 9)),
    tinggi_total: g.totalHeight,
    lantai: model.floors,
    jumlah_km: model.bathrooms,
    jumlah_pintu: g.doorCount,
    jumlah_jendela: g.windowCount,
    jumlah_titik_listrik: jumlahTitikListrik,
    jumlah_titik_air: model.waterPoints,
    sambungan_utilitas: model.siteScope?.sambunganUtilitas ? 1 : 0,
    toren_pompa_aktif: model.siteScope?.torenPompa === false ? 0 : 1,
    vol_sloof_beton: st.sloof.betonM3,
    vol_sloof_besi: st.sloof.besiKg,
    luas_bekisting_sloof: st.sloof.bekistingM2,
    vol_kolom_beton: st.kolom.betonM3,
    vol_kolom_besi: st.kolom.besiKg,
    luas_bekisting_kolom: st.kolom.bekistingM2,
    vol_balok_beton: st.balok.betonM3,
    vol_balok_besi: st.balok.besiKg,
    luas_bekisting_balok: st.balok.bekistingM2,
    vol_plat_beton: st.plat.betonM3,
    vol_plat_besi: st.plat.besiKg,
    luas_bekisting_plat: st.plat.bekistingM2,
    vol_tangga_beton: st.tangga.betonM3,
    vol_tangga_besi: st.tangga.besiKg,
    luas_bekisting_tangga: st.tangga.bekistingM2,
    vol_aanstamping: st.pondasiTambahan.aanstampingM3,
    vol_urug_pasir_pondasi: st.pondasiTambahan.urugPasirPondasiM3,
    vol_lantai_kerja: st.pondasiTambahan.lantaiKerjaM3,
  };
}
