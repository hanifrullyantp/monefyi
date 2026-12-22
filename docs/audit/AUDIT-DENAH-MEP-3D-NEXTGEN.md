# Audit Forensik & Spesifikasi Teknis — Denah Cerdas Non-Kotak, MEP Auto-Takeoff & Kernel CAD/BIM 3D Next-Gen

Tanggal audit: 2026-12-20
Ruang lingkup: `modul-rab-arena/src/**` dan `apps/studio-3d/src/**`
Status bukti: pembacaan kode sumber aktual (bukan asumsi). Baris kode merujuk ke berkas di repositori.

### Status implementasi (2026-12-20)

- **Terverifikasi lokal (belum dideploy):**
  - RAB: `architecture/massingTypologies.ts`, `architecture/openingsAndBioclimatic.ts`, `mep/*` (lampu–saklar–stopkontak–MCB, plumbing/HVAC, takeoff & rekonsiliasi anti double-count) terhubung ke `engine/rab.ts` (`relasi: "mep"`, `jumlah_titik_listrik`, `jumlah_titik_air`). `npx tsc --noEmit` exit 0; `vitest` 10/10 lulus untuk `mepSynthesisAndTakeoff.test.ts` dan `nonRectMassingAndBioclimatic.test.ts`.
  - Studio 3D kernel (`apps/studio-3d/src/kernel/`): `mesh.ts` (transform, volume, manifold), `csg.ts` (BSP union/subtract/intersect), `profile.ts` (prism/ear-clip, box, cylinder, lathe, sweep), `scene.ts` (skema zod `FroyekSceneV2` + compiler modifier & boolean), `dsl.ts` (parser `FroyekDSL`/.f3d), `sketch.ts` (2D Sketch on Face + Push/Pull, VCB, inference snapping endpoint/midpoint/tepi fitur + axis lock), `section.ts` (section cut terbuka + irisan segmen 2D), `threeBridge.ts` (compiled scene → THREE.Group: MeshStandardMaterial, lampu, clipping plane section), `workingDrawing.ts` (gambar kerja 2D denah/tampak/potongan → SVG), `viewportTools.ts` (state machine murni sketch → close profile → VCB → push/pull, section_move, undo), `diff.ts` (`diffSceneV2` — diff kanonik dua `FroyekSceneV2` untuk pratinjau perubahan `.f3d`). Tiga MCP tool baru: `parse_froyek_dsl`, `compile_froyek_scene_v2`, `generate_working_drawing`. Dokumen bahasa: `docs/FROYEK-3D-AI-LANGUAGE.md`. `vitest` lulus untuk seluruh test kernel (`kernel.test.ts`, `kernel-sketch-section.test.ts`, `kernel-three-bridge.test.ts`, `kernel-working-drawing.test.ts`, `kernel-viewport-tools.test.ts`) dan `tests/phase5-mcp.test.ts`.
- **Terverifikasi lokal (lanjutan 2026-12-20) — integrasi kernel ke UI:** `components/kernel/KernelModelerModal.tsx` (portal `z-[800]`; kanvas Three.js: Sketch on Face, Push/Pull + VCB live, inference snapping, Section Cut clipping + slider/sumbu `section_axis`, gambar kerja 2D Denah/Tampak/Potongan + unduh SVG, tombol "Contoh"), `applyTriplanarPbr` di `threeBridge.ts`, pipeline GTAO `three/kernelGtao.ts` (EffectComposer + GTAOPass + OutputPass), `compiledFromMesh` di `workingDrawing.ts`; pintu masuk store `showKernelModeler`, toolbar arsitektur, command palette, pill mobile. `npx tsc --noEmit` exit 0; Vitest kernel+MCP 42/42 lulus; browser 390×844 & 1280×800 tanpa page error/overflow.
- **Terverifikasi lokal (lanjutan 2, 2026-12-20) — ekspor/impor `.f3d` & `FroyekSceneV2`:** `kernel/serialize.ts` (`serializeSceneV2`, `serializeFroyekDsl`, `sceneFromSketchSolid`), aksi reducer `load_mesh` di `viewportTools.ts`, tombol Impor / Ekspor `.f3d` / Ekspor JSON di `KernelModelerModal.tsx`; `tests/kernel-serialize.test.ts` 4 kasus + kasus `load_mesh`. `npx tsc --noEmit` exit 0; Vitest kernel+MCP 47/47 lulus; `npx vite build` sukses; browser 390×844 & 1280×800 tanpa page error/overflow (hanya Google Fonts diblokir jaringan).
- **Terverifikasi lokal (lanjutan 3, 2026-12-20) — kernel V2 di viewport utama:** store `kernelScene` + `kernelPast`/`kernelFuture` (`setKernelScene`/`undoKernelScene`/`redoKernelScene`), `ProjectData.kernelScene` + `preserved` ProjectDoc + autosave/pemulihan (`ensureStarterHouse` & dialog "Lanjutkan"), `SceneController.setKernelScene` + `sceneToRootGroup` (skala 1000) dirender dari `Viewport`, `KernelModelerModal` memuat & menyimpan adegan; `tests/kernel-scene-persist.test.ts`. `npx tsc --noEmit` exit 0; Vitest 31/31 (5 file) + 28/28 (4 file) lulus; `npx vite build` sukses; browser 390×844 preview `?embed=1`: buat sketsa → ekspor → muat ulang → "Dimuat dari proyek: Sketsa Bebas" (layout 0/0/0, `pageErrors: []`).
- **Terverifikasi lokal (lanjutan 4, 2026-12-20) — Editor DSL `.f3d` live di Modeler 3D:** `kernel/diff.ts` (`diffSceneV2`), tombol "Editor DSL (.f3d)" di `KernelModelerModal.tsx` (textarea FroyekDSL, status Sintaks OK / N galat, daftar galat per baris, pratinjau "Perubahan vs kanvas", "Muat Ulang dari Kanvas", "Terapkan ke Kanvas" → `compileSceneV2` + `load_mesh` + `setKernelScene`), `tests/kernel-dsl-editor.test.ts` (10 tes). `npx tsc --noEmit` exit 0; Vitest 33/33 (4 file) lulus; `npx vite build` sukses; browser 390×844 & 1280×800 layout 0/0/0, `pageErrors: []`.
- **Terverifikasi lokal (lanjutan 5, 2026-12-20) — Diagnosa spasial terstruktur & MCP tool `inspect_scene_diagnostics`:** `kernel/diagnostics.ts` (`diagnoseSceneV2`), tool MCP read-only `inspect_scene_diagnostics` (`dsl?`/`scene?`), bagian "Diagnosa spasial (N)" di panel DSL `KernelModelerModal.tsx`, `tests/spatial-diagnostics.test.ts` (11 tes), daftar tool di `tests/phase5-mcp.test.ts` & `scripts/check-mcp-e2e.mjs` diperbarui. `npx tsc --noEmit` exit 0; Vitest 50/50 (6 file) lulus; `npx vite build` sukses; browser 390×844 & 1280×800 layout 0/0/0, `pageErrors: []`.
- **Belum dikerjakan (masih di roadmap):** deploy produksi.

---

## 1. Peta Duplikasi Solver Denah (`solverV2.ts` vs `floorPlanSolver.ts`)

| Aspek | `modul-rab-arena/src/architecture/solverV2.ts` | `apps/studio-3d/src/architecture/floorPlanSolver.ts` |
|---|---|---|
| Kontrak masukan | `LayoutBrief` (`src/data/types.ts:291`) — area, lantai, kamar, `landWidth/landDepth`, `roadDirection`, `typologyHint`, `seed`, `desiredShape`, `setbacks` | `WizardBriefV1` (`floorPlanConcept.ts:35`) — `landWidthM`, `landDepthM`, `lotShape`, `roadPosition`, `compassDirection`, `regulations`, `style`, `roofType` |
| Kontrak keluaran | `FloorPlanSolveResultV2` (`solverV2.ts:37`) berisi `candidates: LayoutAlternative[]` + `program`, `compromiseOptions`, `limitations` | `HouseSceneV1` (`contract.ts`) via `ArchLevel/ArchRoom/ArchWall/ArchOpening/ArchFurniture` |
| Tipologi | `linear`, `L`, `split`, `courtyard`, `U` (`LayoutTypology`, `types.ts:278`) | `linear_hemat`, `inner_courtyard`, `split_zonasi` (`CONCEPT_ARCHETYPES`, `floorPlanConcept.ts:24`) |
| Footprint | Poligon ortogonal via `orthogonalUnionBoundary(rects)` + `buildFootprintGeometry` lalu `orthogonalPieces()` | Komposit `ArchRoom`/`ArchWall` per lantai di `floorPlanSolver.ts` (1824 baris) |
| Validasi & skor | `validateFloorPlan` (validator.ts), `scoreCandidateV2` (scoreV2.ts), `buildProgramRuang`, `evaluateLayout` | Validator internal + `ensureHouseSceneV1` (hash geometri) |
| Bukaan | `placeArchitecturalOpenings` → `WallSegment[]` + `Opening[]` terikat dinding | `ArchOpening` per `ArchWall` |

### Temuan duplikasi
1. **Dua tabel program ruang** (`programRuang.ts` vs `floorPlanConcept.ts`) dengan satuan berbeda (meter vs campuran meter/desimeter internal scene) dan ambang KDB/GSB berbeda sumber.
2. **Dua mesin skor/validasi** yang tidak berbagi kosakata: temuan `validator.ts` (`code`, `roomIds`) tidak pernah dibaca Studio 3D, dan temuan Studio 3D tidak pernah muncul di RAB.
3. **Tiga penyebab drift**: (a) `LayoutTypology` tidak mengenal `H_SHAPE`, `STAGGERED`, `HOOK`; (b) Studio 3D memakai `compassDirection` sedangkan RAB memakai `roadDirection` derajat; (c) tidak ada skema pertukaran selain `HouseSceneV1` satu arah.
4. **Tidak ada kontrak kanonik bersama** untuk MEP, taman, atau massa non-kotak.

### Rencana penyatuan kontrak
- **Kanun tunggal**: `FroyekSceneV2` (Studio 3D `src/kernel/sceneV2.ts`) menjadi *superset* dari `HouseSceneV1`; seluruh field V1 dipertahankan lewat migrator deterministik `migrateHouseSceneV1ToV2()`.
- **Adapter RAB → V2**: keluaran `solveFloorPlanNextGen()` (`LayoutAlternative` diperluas opsional dengan `massing`, `gardens`, `bioclimatic`, `mep`) dipetakan ke `FroyekSceneV2` tanpa kehilangan `rooms/levels/openings/furniture`.
- **Satu sumber regulasi**: `site.ts` + `standards.ts` di RAB menjadi rujukan `SiteEnvelope`; Studio 3D memakainya saat kompilasi brief.
- **Satu taksonomi tipologi massa** (`MassingTypologyId`) dipakai lintas modul; `LayoutTypology` lama tetap dipetakan (kompatibilitas mundur).

---

## 2. Kelemahan Pembagian Ruang Kotak & Spesifikasi Poligon Massa Kreatif

### Kelemahan nyata pada kode saat ini
- `solverV2.ts` membangun kamar dari irisan `Rect` (`RoomDraftRect.rects`) dan `orthogonalPieces()` lalu menggabungkan batas ortogonal. Hasilnya selalu ortogonal dan hanya 2–3 persilangan persegi (L/split/U). Tidak ada poligon miring (trapesium), stepping fasad, atau selasar pengapit taman (breezeway).
- `deriveGeometry()` menghitung `roofPerimeter = 2 * (roofW + roofD)` dan `panjangNok` dari bounding box (`derived.ts:335-373`) sehingga atap L/U/pelana bertingkat dihitung sebagai satu kotak — over/under-estimasi luas atap, nok, dan talang.
- `structuralTakeoff.ts` memakai `footprintWidth/footprintDepth` (bounding box) untuk grid kolom (`baysX/baysY`) sehingga kolom sudut cekung poligon L/U tidak mendapat kolom praktis/struktur di titik siku.

### Spesifikasi poligon ortogonal kreatif (Fase 1)
| Tipologi | Definisi geometris | Kebutuhan ruang |
|---|---|---|
| `L_SHAPE_GARDEN` | Envelope minus kuadran belakang-samping; 6 verteks ortogonal | Keluarga, makan, kamar utama menghadap taman samping/belakang |
| `U_COURTYARD` | Envelope minus takik tengah terbuka ke belakang (8 verteks) | Sayap kiri-kanan memeluk taman dalam |
| `INNER_COURTYARD` | Varian `U` dengan takik lebih dalam/sempit untuk kavling 5–7 m × 15–20 m | Ruang tengah tetap terang (dapur/KM ditepi courtyard) |
| `PAVILION_BREEZEWAY` / `H_SHAPE` | Dua bar massa terhubung jembatan/selasar lebih sempit (12 verteks ortogonal) | Zona publik & privat terpisah, selasar kaca pengapit taman |
| `STAGGERED_STEPPING` | Fasad depan maju-mundur 2–3 langkah (8 verteks) | Teras teduh, bay window, carport terintegrasi |
| `CORNER_HOOK_DUAL_FACADE` | L terotasi sesuai posisi hook (jalan depan + samping) | Akses tamu & servis terpisah; fasad ganda |
| `VOID_MEZZANINE_2F` | Massa L/U 2 lantai + `void` lantai 2 di atas ruang keluarga | Double-height, stack-effect ventilasi |

**Aturan validasi poligon**: `isSimplePolygon` (tidak self-intersect), luas tertutup ≤ `KDB × luas lahan`, garis sempadan (GSB) depan ≥ setback, seluruh verteks di dalam `SiteEnvelope`, KDH = (luas lahan − luas terbangun lantai dasar)/luas lahan ≥ target. Aturan sudut kolom: satu titik kolom per verteks poligon footing.

### Takeoff atap & struktur poligonal
- `computePolygonalRoofTakeoff(footprintPolygons, roofType, pitchDeg, overhangM)` menghitung luas proyeksi per sayap (lebar sayap × panjang sayap), luas atap = proyeksi × faktor kemiringan, keliling talang = `perimeter(polygon)` (bukan bounding box), panjang nok per sayap pelana, jumlah downpipe = `ceil(perimeter / 12 m)` min 2.
- `deriveGeometry()` dan `computeStructuralTakeoff()` harus mengutamakan hasil poligonal bila footprint > 4 verteks atau non-rect.

---

## 3. Celah Aturan Pintu, Privasi, Taman/KDH, Termal, Ventilasi & MEP

### Pintu & bukaan
- `placeArchitecturalOpenings` sudah memeriksa tabrakan ayunan 90°, jarak sudut 0,15 m, dan jendela eksterior, tetapi:
  1. tidak membedakan tipe pintu secara semantik: belum ada `waterproof_swing` berambang turun (−2 s.d. −3 cm) untuk KM, `sliding_glass`/`folding_glass` 1,8–3,6 m ke teras/taman, atau `double_swing`/`pivot` untuk pintu utama;
  2. tidak ada verifikasi eksplisit **latch-side clearance**: saklar harus berada 15–25 cm di sisi gagang, di luar busur ayunan;
  3. tidak ada **sightline privacy guard** (garis pandang lurus pintu utama → pintu KM/kloset atau kepala tempat tidur).
- Belum ada penanda `doorType`, `thresholdDropCm`, `latchSide`, `shadeRequired` pada `Opening`; semua bisa ditambahkan sebagai field opsional tanpa merusak kompatibilitas.

### Taman & KDH
- `OutdoorFeature` (`types.ts:248`) hanya `kolam_renang | taman | void_courtyard`; tidak ada tipologi taman fungsional (`front_setback`, `inner_courtyard`, `side_lightwell`, `pocket_dry_garden`, `rear_service_yard`) maupun validasi KDH per persentase lahan.
- `buildOutdoorFeaturesFromDrafts` mengikat taman ke draf ruang, bukan ke **sisa lahan** (site minus footprint), sehingga taman sudut/samping tidak sistematis.

### Orientasi termal & terang alami
- `scoreCandidateV2.openingOrientation` hanya memeriksa orientasi bukaan secara umum; tidak ada aturan: kaca besar dilarang menghadap Barat tanpa overhang/kanopi/secondary skin, prioritas bukaan ke Utara–Selatan/taman.
- `daylight.ts` sudah ada, tetapi belum ada rasio terang alami per ruang utama (≥ 10–15% luas lantai) yang dilaporkan bersama rekomendasi.

### Ventilasi silang
- `validator.ts` menghitung `crossVentilationOk`, tetapi belum berbentuk **graf aliran udara** ruangan: belum ada pemeriksaan dua bukaan pada dinding berbeda per ruang hunian, jalur *stack-effect* lantai 2 via void/tangga + clerestory, dan deteksi KM/dapur *landlocked* yang wajib `exhaust_fan + ducting`.

### Ketidakhadiran graf MEP
- `BuildingModel` hanya menyimpan agregat `electricalPoints` dan `waterPoints` (`derived.ts` → `jumlah_titik_listrik`, `jumlah_titik_air`). Tidak ada:
  - koordinat & tipe titik lampu, lumen/lux per ruang, saklar per pintu, saklar hotel (2-arah);
  - stopkontak ergonomis (TV/data, dapur, AC, water heater, pompa, IP44), panel MCB & sub-panel lantai 2, sirkuit seimbang, panjang kabel NYM/konduit;
  - graf pipa air bersih (PDAM/sumur → toren → fixture), pemisahan blackwater (PVC 4" → bio-septic) vs greywater (PVC 3" + grease trap dapur → bak kontrol → resapan/kota);
  - downpipe air hujan → sumur resapan, unit AC indoor/outdoor + jalur kondensat.
- Katalog RAB hanya punya item lump-sum `listrik.titik`, `listrik.panel`, `sanitair.air`, `sanitair.septictank`, `sanitair.set` (`src/data/catalog.ts`). Angka detail MEP baru harus masuk lewat variabel model (`jumlah_titik_listrik`, `jumlah_titik_air`) dan item tambahan ber-id `mep.*` yang **tidak tumpang tindih** dengan lingkup item lama (anti double-count).

---

## 4. Batas Kernel Kotak Studio 3D & Spesifikasi `FroyekSceneV2` + Grammar `.f3d`

### Batas kode saat ini
- `meshes.ts` membangun dinding/plafon/atap dari prisma kotak dan `ExtrudeGeometry` poligon 2D sederhana; tidak ada CSG boolean, sweep Follow-Me, lathe, fillet/chamfer profil, modifier stack non-destruktif, maupun sistem `ComponentDefinition/Instance` di luar pengelompokan furnitur prosedural.
- `floorPlanSolver.ts` & `contract.ts` hanya mengenal ruang ortogonal (`ArchRoom` dengan `x/z/w/d`), tanpa poligon ruang bebas, taman, void, atau layer MEP.
- DSL teks `FroyekDSL` (`.f3d`) + kompiler tersedia di `apps/studio-3d/src/kernel/dsl.ts` (lihat §4 dan `docs/FROYEK-3D-AI-LANGUAGE.md`); `HouseSceneV1` masih dipakai untuk denah RAB 2D di `apps/web`.
- UI editor punya input JSON (`ImportJsonModal.tsx`) dan editor FroyekDSL `.f3d` live di `KernelModelerModal.tsx`: cek sintaks per baris, pratinjau perubahan `diffSceneV2`, dan diagnosa spasial `diagnoseSceneV2`.
- MCP server (`mcp/mcpServer.ts`, `createFroyek3dMcpServer`) punya `parse_froyek_dsl`, `compile_froyek_scene_v2`, `inspect_scene_diagnostics`, dan `generate_working_drawing`; belum ada tool denah+MEP gabungan, CAD patch, atau inspeksi khusus `HouseSceneV1`.

### Spesifikasi formal `FroyekSceneV2` (ringkas)
- `schemaVersion: "FroyekSceneV2"`, `units: "m"` (kanonik internal), `meta`.
- `site`: dimensi lahan, `roadSide`, `setbacks`, `gardens[]` (poligon + fungsi + KDH).
- `levels[]`: `index`, `height`, `footprint` (poligon bebas, bukan `w×d` saja), `voids[]`.
- `rooms[]`: id, fungsi, `polygon` (bebas), level, luas, `daylightRatio`, `ventilation`.
- `walls[]`, `openings[]` (tipe semantik: `double_swing`, `single_swing`, `sliding_glass`, `folding_glass`, `waterproof_swing`; `hingeEnd`, `latchSide`, `thresholdDropCm`), `columns[]`, `stairs[]`.
- `mep`: `lighting[]`, `switches[]`, `outlets[]`, `panels[]`, `circuits[]`, `pipes[]`, `equipment[]`, `fixtures[]` (setiap titik koordinat + level + roomId + circuitId/sourceId).
- `materials[]`, `lights[]` (rig pencahayaan 3D dari titik lampu MEP).
- `definitions[]` (`ComponentDefinition` berparameter) + `nodes[]` (pohon `Site → Building → Level → Room/Garden → Assembly → ComponentInstance | SolidNode`; `SolidNode` opsional membawa `geometry` prosedural: profile/extrude/sweep/lathe/csg/modifier stack).
- `dslSource?` (opsional) & `diagnostics?` disimpan di luar kanonik.

Kompatibilitas mundur: `HouseSceneV1`, `FroyekFurnitureV1`, `Studio3dDesignRow` (Supabase `public.studio_3d_designs`), Dexie `houseScenes`, `postMessage`, dan `BroadcastChannel('froyek-3d-sync')` dimigrasikan deterministik ke V2 lewat `upgradeSceneToV2()` tanpa mengubah berkas lama; pengiriman balik tetap menyertakan representasi V1.

### Grammar EBNF `FroyekDSL` (`.f3d`)

```ebnf
program        ::= { statement } ;
statement      ::= letStmt | siteStmt | massingStmt | roomStmt | gardenStmt
                 | openingStmt | mepStmt | profileStmt | extrudeStmt
                 | sweepStmt | cutStmt | componentStmt | arrayStmt
                 | materialStmt | lightStmt ;
letStmt        ::= "let" IDENT "=" expr ;
siteStmt       ::= "site" IDENT? "{" { property } "}" ;
massingStmt    ::= "massing" "{" { property } "}" ;
roomStmt       ::= "room" STRING? "{" { property } "}" ;
gardenStmt     ::= "garden" STRING? "{" { property } "}" ;
openingStmt    ::= "opening" "{" { property } "}" ;
mepStmt        ::= "mep_auto" "{" { property } "}" ;
profileStmt    ::= "profile" IDENT "{" { profileOp } "}" ;
profileOp      ::= "polygon" "[" pointList "]" | "line" point "->" point
                 | "arc" "(" expr "," expr "," expr "," expr ")"
                 | "bezier" "(" pointList ")" | "fillet" "(" expr ")"
                 | "chamfer" "(" expr ")" | "holes" "[" [ polygonList ] "]" ;
extrudeStmt    ::= "extrude" IDENT? anchor? "{" { property } "}" ;
sweepStmt      ::= "sweep" IDENT? anchor? "{" { property } "}" ;
cutStmt        ::= "cut" IDENT? "{" { property } "}" ;
componentStmt  ::= "component" IDENT "{" { property } "}" ;
arrayStmt      ::= "array" IDENT? "{" { property } "}" ;
materialStmt   ::= "material" IDENT "{" { property } "}" ;
lightStmt      ::= "light" IDENT? anchor? "{" { property } "}" ;
anchor         ::= "at" expr "," expr [ "," expr ] | "where" anchorExpr ;
anchorExpr     ::= "in_room" "(" STRING ")" | "against" "(" wallSide ")"
                 | "on_top_of" "(" IDENT ")" | "under" "(" IDENT ")"
                 | "align" "(" IDENT "," axis ")"
                 | "stack_x" "(" IDENT "," expr? ")" ;
wallSide       ::= "north" | "south" | "east" | "west" ;
property       ::= IDENT ":" value | IDENT "=" expr ;
value          ::= expr | STRING | bool | "[" [ valueList ] "]" | "{" { property } "}" ;
expr           ::= term { ("+" | "-") term } ;
term           ::= unary { ("*" | "/") unary } ;
unary          ::= ("-" | "+")? primary ;
primary        ::= NUMBER UNIT? | STRING | IDENT | "(" expr ")" | IDENT "(" [ args ] ")" ;
UNIT           ::= "mm" | "cm" | "m" | "deg" ;
```

**Keamanan parser**: tanpa `eval`/`new Function`; tokenizer + recursive-descent AST; batas keras: panjang sumber ≤ 200.000 karakter, jumlah token ≤ 20.000, kedalaman ekspresi ≤ 32, jumlah node scene ≤ 2.000, total verteks ≤ 150.000, iterasi array ≤ 500.

### Pemeriksaan anti-double-count MEP
- MEP menghasilkan `MepTakeoff` dengan dua jalur rekonsiliasi:
  1. **Menggantikan variabel agregat lama**: `jumlah_titik_listrik` = total titik listrik MEP, `jumlah_titik_air` = total titik sanitair MEP (volume item `listrik.titik`/`sanitair.air` menjadi presisi, bukan tambahan).
  2. **Item baru ber-prefix `mep.`** hanya untuk lingkup di luar lump-sum lama: `mep.mcb_grup`, `mep.panel_tambahan` (≥ 1 sub-panel), `mep.grease_trap`, `mep.sumur_resapan`, `mep.talang_tegap`, `mep.floor_drain`, `mep.exhaust_fan`, `mep.pipa_induk_air`, `mep.kabel_feeder`.
- Setiap baris BOQ MEP membawa `rumusTransparan` dan `termasukDiItemLama` agar dapat diaudit.

---

## 5. Rencana Verifikasi (Fase 6)
- `modul-rab-arena`: `nonRectMassingAndBioclimatic.test.ts`, `mepSynthesisAndTakeoff.test.ts` + seluruh suite; `typecheck` & `build`.
- `apps/studio-3d`: `tests/kernel-csg-extrude-sweep.test.ts`, `froyek-dsl-compiler.test.ts`, `spatial-diagnostics.test.ts`, `backward-compat-v1.test.ts` + suite lama; `typecheck` & `build`.
- `apps/web`: `src/services/froyek3dBridge.test.ts`, `src/services/intero3dService.test.ts` (kompatibilitas jembatan tetap hijau).
- E2E: `node apps/studio-3d/scripts/check-mcp-e2e.mjs`, `node apps/studio-3d/scripts/check-3d-canvas-e2e.mjs`.
- Readiness: `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check && node scripts/readiness-drift-gate.mjs` (tanpa menggelembungkan skor, tanpa deploy).
