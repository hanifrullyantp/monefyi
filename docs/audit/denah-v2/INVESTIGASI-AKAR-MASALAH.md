# Investigasi Akar Masalah Generator Denah & Baseline "Sebelum"

**Tanggal:** 9 Desember 2026  
**Cabang Kerja:** `feat/generator-denah-v2` (dari `main` `f869cdf9`)  
**Cakupan:** Langkah 0 (Tahap A — Investigasi, 12 Fixture, & Baseline Geometri "Sebelum")

---

## 1. Inventaris Kode Denah, Brief Wizard & Kontrak RAB Saat Ini

| Area | Berkas Terverifikasi | Peran Saat Ini |
|---|---|---|
| **Tipe & Model** | [`modul-rab-arena/src/data/types.ts`](../../../modul-rab-arena/src/data/types.ts#L190-L275) | Mendefinisikan `BuildingModel`, `LayoutBrief`, `Room`, `Level`, `Opening`, dan `FurnitureItem`. |
| **Program Ruang & Rules** | [`modul-rab-arena/src/geometry/solver.ts`](../../../modul-rab-arena/src/geometry/solver.ts#L15-L91), [`modul-rab-arena/src/geometry/rules.ts`](../../../modul-rab-arena/src/geometry/rules.ts#L26-L276) | `buildRequirements`, `buildUpperRequirements`, `BASE_ROOM_RULES`, `calculateBuildingDensityScale`, `getEffectiveRule`. |
| **Solver Arsitektur** | [`modul-rab-arena/src/architecture/search.ts`](../../../modul-rab-arena/src/architecture/search.ts#L106-L1990) | `searchArchitecturalLayouts`, `sliceRectBand`, `buildFootprintGeometry`, `buildCandidateRooms`, `buildArchitecturalOpenings`, `buildAndScoreCandidate`. |
| **Pengetahuan & Eval** | [`modul-rab-arena/src/architecture/standards.ts`](../../../modul-rab-arena/src/architecture/standards.ts), [`evaluate.ts`](../../../modul-rab-arena/src/architecture/evaluate.ts), [`feasibility.ts`](../../../modul-rab-arena/src/architecture/feasibility.ts), [`furniture.ts`](../../../modul-rab-arena/src/architecture/furniture.ts), `zoning.ts`, `adjacency.ts`, `circulation.ts`, `daylight.ts`, `site.ts` | Ambang aturan, evaluator terpisah (`evaluateLayout`), penilai kelayakan (`assessFeasibility`), penempat furnitur (`generateFurnitureForLayout`). |
| **Layout & Reflow** | [`modul-rab-arena/src/geometry/layout.ts`](../../../modul-rab-arena/src/geometry/layout.ts#L13-L66), `reflow.ts`, [`validate.ts`](../../../modul-rab-arena/src/geometry/validate.ts#L30-L150) | `buildAutoRooms` (hanya 1 kandidat cepat `roomsOnly: true`), operasi reflow/resize editor, dan `validateLayout` (mayoritas hanya severitas `"saran"`). |
| **Renderer Denah** | [`modul-rab-arena/src/viz3d/FloorPlanView.tsx`](../../../modul-rab-arena/src/viz3d/FloorPlanView.tsx#L109-L120), [`modul-rab-arena/src/viz3d/planSymbols.tsx`](../../../modul-rab-arena/src/viz3d/planSymbols.tsx#L202-L428), [`modul-rab-arena/src/geometry/svg.ts`](../../../modul-rab-arena/src/geometry/svg.ts#L8-L21) | Merender poligon ruang, simbol pintu/jendela/furnitur, dan label centroid ukuran tetap. |
| **Editor & Brief UI** | [`modul-rab-arena/src/ui/plan/PlanEditor.tsx`](../../../modul-rab-arena/src/ui/plan/PlanEditor.tsx#L533-L600,L1447-L1475), [`modul-rab-arena/src/ui/plan/usePlanEditor.ts`](../../../modul-rab-arena/src/ui/plan/usePlanEditor.ts#L609-L635), [`Home.tsx`](../../../modul-rab-arena/src/ui/screens/Home.tsx), [`Project.tsx`](../../../modul-rab-arena/src/ui/screens/Project.tsx), [`LayoutEditor.tsx`](../../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx), [`context.tsx`](../../../modul-rab-arena/src/ui/context.tsx) | Panel editor denah & generator 3 alternatif (`usePlanEditor.ts:615` hanya mengirim `area`, `floors`, `bedrooms`, `bathrooms`, `roadDirection`, `typologyHint: null`, `seed`). |
| **AI & Ekstraksi** | [`modul-rab-arena/src/ai/extractor.ts`](../../../modul-rab-arena/src/ai/extractor.ts#L16-L73), [`provider.ts`](../../../modul-rab-arena/src/ai/provider.ts#L18-L60) | Ekstraksi slot teks bebas & `HttpProvider`; belum ada lapisan persetujuan zoning atau penafsiran adjacency graph berbasis LLM + fallback zod. |
| **Kontrak RAB** | [`modul-rab-arena/src/geometry/derived.ts`](../../../modul-rab-arena/src/geometry/derived.ts#L6-L100), [`variables.ts`](../../../modul-rab-arena/src/geometry/variables.ts#L2-L21) | Menghitung variabel volume (`luas_lantai`, `luas_carport`, `luas_teras`, `luas_bangunan_tertutup`, `keliling_luar`, `panjang_dinding_dalam`, `luas_dinding_bersih`, `jumlah_pintu`, `jumlah_jendela`, dll.) untuk engine RAB. |
| **Host `apps/web` & `apps/studio-3d`** | [`apps/web/src/pages/rab/RabPage.tsx`](../../../apps/web/src/pages/rab/RabPage.tsx), `apps/web/src/components/rab/RabGuard.tsx`, [`apps/studio-3d/src/architecture/geometry.ts`](../../../apps/studio-3d/src/architecture/geometry.ts#L698-L800) | `apps/web` me-mount `@rab-module/EstimatorModule` di `/app/rab` (tidak punya generator denah terpisah). `apps/studio-3d` punya generator rumah 3D mandiri untuk workspace 3D (`3d.froyek.com`). |

---

## 2. Akar Masalah dari 6 Gejala Screenshot (9 Des 2026)

1. **Ruang terlalu sempit & komposisi tidak sehat (dapur kecil, kamar sempit, KM menempel ruang makan):** **`[TERBUKTI]`**
   - [`rules.ts:226-245`](../../../modul-rab-arena/src/geometry/rules.ts#L226-L245) (`calculateBuildingDensityScale`) dan [`solver.ts:15-32`](../../../modul-rab-arena/src/geometry/solver.ts#L15-L32) menyusutkan `minArea` hingga faktor `0,65×` ketika kebutuhan luas melebihi `levelArea`.
   - [`search.ts:133-160`](../../../modul-rab-arena/src/architecture/search.ts#L133-L160) (`sliceRectBand`) membelaikan pita hingga minimum absolut `0,4 m` jika total bentang tidak cukup, menghasilkan kamar/dapur berbentuk lorong sempit. Contoh nyata dari baseline: `f03-square-10x10-1l-3kt` menghasilkan kamar utama `4,86 m²` & kamar tidur `4,5 m²`; `f01-compact-6x15-1l-2kt` menghasilkan dapur `3,54 m²` & kamar utama `7,52 m²`; `f11-impossible-4kt-36m2` menghasilkan `dapur` sisi `0,60 m` dan `kamar_mandi` `1,74 m²`.
   - [`standards.ts:75-80`](../../../modul-rab-arena/src/architecture/standards.ts#L75-L80) mengizinkan `kamar_mandi` serendah `1,8 m²`, sedangkan target arsitektur menghendaki `≥ 3,0 m²` (dan `kamar_mandi` menempel/membuka ke `ruang_makan`/`dapur` tidak menjadi pelanggaran keras di `evaluate.ts`).
   - [`search.ts:1913-1957`](../../../modul-rab-arena/src/architecture/search.ts#L1913-L1957) hanya *mengurutkan* berdasarkan `evalResult.hard.length`, **tetapi tidak pernah membuang kandidat yang melanggar** — bahkan jika 3 kandidat semuanya gagal, UI tetap menampilkannya sebagai 3 alternatif pilihan.

2. **Tidak ada koridor; kamar utama & dapur diakses lewat ruang makan/dapur:** **`[TERBUKTI]`**
   - [`search.ts:77-85`](../../../modul-rab-arena/src/architecture/search.ts#L77-L85) (`isHubFunction`) memperlakukan `ruang_makan` sebagai ruang hub transit setara `koridor`, dan [`search.ts:1346-1347`](../../../modul-rab-arena/src/architecture/search.ts#L1346-L1347) (`canTransit`) bahkan mengizinkan `dapur` menjadi ruang transit menuju kamar tidur/ruang lain!
   - [`search.ts:708-755`](../../../modul-rab-arena/src/architecture/search.ts#L708-L755) menyusun mode 2-kolom tanpa koridor sama sekali (`hasCorridor = false` pada `11 / 12` fixture baseline).
   - [`evaluate.ts:17-26`](../../../modul-rab-arena/src/architecture/evaluate.ts#L17-L26) tidak memiliki aturan keras untuk `bedroom_via_kitchen` (`14` kejadian di baseline 12 fixture!) maupun `km_opens_to_dining_or_kitchen` (`2` kejadian pintu langsung & `2` kejadian dinding menempel di baseline).

3. **Ayunan pintu saling tabrak, menabrak perabot, & pintu jatuh di sambungan dinding:** **`[TERBUKTI]`**
   - [`search.ts:1349-1387`](../../../modul-rab-arena/src/architecture/search.ts#L1349-L1387) (`addDoor`) memakai `subSegmentOnEdge(edge, targetWidth, "corner")` ([`search.ts:1255-1280`](../../../modul-rab-arena/src/architecture/search.ts#L1255-L1280)) dengan offset tetap `0,15 m` dari sudut pertama *tanpa memeriksa apakah busur ayun 90° pintu tersebut memotong busur pintu lain atau kotak furnitur*. Di baseline, terjadi **`19` tabrakan antar-ayunan pintu** pada 12 kandidat utama (terjadi di **12/12** fixture!).
   - [`search.ts:1404`](../../../modul-rab-arena/src/architecture/search.ts#L1404) & [`1438`](../../../modul-rab-arena/src/architecture/search.ts#L1438) mengizinkan pembentukan pintu pada tepi bersama sepanjang `0,25–0,35 m`, dan `addDoor` (`1362-1368`) bahkan membuat segmen sintetis bila `edge` kosong; akibatnya pintu jatuh di sudut/sambungan tidak valid (**`10` temuan jarak sudut `< 0,15 m` / segmen tak cocok** di baseline, mis. `5` pada `f03-square-10x10-1l-3kt`).
   - [`furniture.ts:194-213`](../../../modul-rab-arena/src/architecture/furniture.ts#L194-L213) (`hasDoorClearanceViolation`) hanya mengukur jarak ke ruas garis pintu, bukan poligon sektor busur ayun 90°, dan penempatan `Openings` di `search.ts:1662` dilakukan *sebelum* furnitur pada `search.ts:1971`.
   - [`types.ts`](../../../modul-rab-arena/src/data/types.ts#L204) (`Opening`) tidak menyimpan ID segmen dinding (`wallId`) maupun offset terikat, sehingga saat ruangan digeser/di-resize, bukaan dapat terlepas atau jatuh di sambungan.

4. **Label ruangan tertimpa perabot/dinding & terpotong:** **`[TERBUKTI]`**
   - [`FloorPlanView.tsx:109-118`](../../../modul-rab-arena/src/viz3d/FloorPlanView.tsx#L109-L118) dan [`PlanEditor.tsx:565-586`](../../../modul-rab-arena/src/ui/plan/PlanEditor.tsx#L565-L586) selalu menaruh teks nama ruang & luas tepat di `centroid(room.polygon)` dengan `fontSize` tetap (`10.5 px` / `0.32 m`) tanpa pengecekan bounding box terhadap poligon ruangan atau kotak furnitur, dan tanpa leader line / wrapping.
   - Di [`PlanEditor.tsx:565-600`](../../../modul-rab-arena/src/ui/plan/PlanEditor.tsx#L565-L600), label ruangan digambar **di dalam loop ruang (sebelum `<PlanSymbolsLayer>`)** sehingga garis dinding & furnitur digambar menimpa teks.
   - Hasil uji geometri pada baseline 12 fixture membuktikan **`37` label terpotong/keluar batas ruangan** dan **`82` label menimpa perabot**.

5. **Carport 10 m² untuk 2 mobil (butuh ≥ 25 m²):** **`[TERBUKTI]`**
   - [`types.ts:211`](../../../modul-rab-arena/src/data/types.ts#L211) hanya memiliki `carport: boolean` dan [`LayoutBrief` (`types.ts:240-252`)](../../../modul-rab-arena/src/data/types.ts#L240-L252) tidak punya `carportCars` (`0 | 1 | 2`), dimensi parkir 2 mobil, `hasPool`, `isHook`, maupun parameter setback terpisah.
   - [`solver.ts:38`](../../../modul-rab-arena/src/geometry/solver.ts#L38) hanya meletakkan 1 `carport` (`minArea 12,5 m²`), yang saat padat disusutkan via `calculateBuildingDensityScale` menjadi serendah `9,15 m²` (`f01`), `10,27 m²` (`f02`), `11,46 m²` (`f05`), dan hanya `12,59 m²` untuk brief **2 mobil** (`f04-carport2-10x15-1l-3kt`)!

6. **Bentuk hanya kotak dibagi-bagi, 3 variasi sama-sama buruk, brief diabaikan:** **`[TERBUKTI]`**
   - [`usePlanEditor.ts:615-626`](../../../modul-rab-arena/src/ui/plan/usePlanEditor.ts#L615-L626) memanggil `engine.generateLayouts` dengan `typologyHint: null` dan **tanpa** `landWidth`, `landDepth`, jumlah mobil carport, kolam, atau mode hook.
   - [`layout.ts:13-30`](../../../modul-rab-arena/src/geometry/layout.ts#L13-L30) (`buildAutoRooms`) mengirim `model.levels` (default persegi 4 titik) sebagai `fixedLevels` sehingga bentuk luarnya terkunci kotak; sementara `search.ts:1888-1937` hanya mengevaluasi paling banyak `6` iterasi (`3 aspect × 2 mirror`) per tipologi dengan *early exit* di `iter >= 2`.
   - [`PlanEditor.tsx:1472`](../../../modul-rab-arena/src/ui/plan/PlanEditor.tsx#L1472) menyetel `showNotes={false}`, sehingga catatan arsitek dan peringatan `feasible === false` (`feasibilityReasons`) disembunyikan di panel utama generator.

---

## 3. Hasil Audit Baseline "Sebelum" pada 12 Fixture Uji

Skrip: [`modul-rab-arena/scripts/denah-v2-baseline.ts`](../../../modul-rab-arena/scripts/denah-v2-baseline.ts) · Data lengkap: [`before-metrics.json`](./before-metrics.json)  
Ringkasan keseluruhan: **`0 / 9` fixture feasible lolos aturan ketat** · **`12 / 12` fixture seluruh 3 kandidatnya gagal** · **`326` pelanggaran ketat** (`19` tabrakan ayunan pintu, `37` label terpotong, `82` label timpa perabot) · rata-rata waktu **`207,67 ms`**.

| ID Fixture | Kategori | Tipologi Alt #1 | Luas Carport | KT Utama / Anak / KM / Dapur min (m²) | Tabrak Ayun (Pintu/Prbt) | Label (Potong/Timpa) | Pelanggaran Ketat (#1) | 3/3 Gagal? | SVG "Sebelum" |
|---|---|---|---:|---|---:|---:|---:|---|---|
| `f01-compact-6x15-1l-2kt` | feasible | `linear` (4 pt) | 9,15 m² | 7,52 / 7,52 / 3,84 / 3,54 | 2 / 0 | 1 / 5 | **24** | Ya | [f01.svg](./before-svg/f01-compact-6x15-1l-2kt.svg) |
| `f02-medium-8x12-1l-3kt` | feasible | `linear` (4 pt) | 10,27 m² | 8,29 / 8,29 / 2,31 / 3,78 | 1 / 0 | 2 / 7 | **33** | Ya | [f02.svg](./before-svg/f02-medium-8x12-1l-3kt.svg) |
| `f03-square-10x10-1l-3kt` | feasible | `L` (6 pt) | 15,31 m² | 4,86 / 4,50 / 2,16 / 4,70 | 3 / 0 | 3 / 10 | **38** | Ya | [f03.svg](./before-svg/f03-square-10x10-1l-3kt.svg) |
| `f04-carport2-10x15-1l-3kt` | feasible | `linear` (4 pt) | **12,59 m²** | 11,82 / 10,81 / 2,70 / 6,97 | 2 / 0 | 3 / 9 | **20** | Ya | [f04.svg](./before-svg/f04-carport2-10x15-1l-3kt.svg) |
| `f05-screenshot-repro-8x12-2kt-2car` | infeasible | `linear` (4 pt) | **11,46 m²** | 8,05 / 8,05 / 4,20 / 4,54 | 2 / 0 | 1 / 6 | **24** | Ya | [f05.svg](./before-svg/f05-screenshot-repro-8x12-2kt-2car.svg) |
| `f06-twofloor-6x15-2l-3kt` | feasible | `linear` (4 pt) | 11,35 m² | 11,76 / 6,80 / 2,31 / 4,59 | 2 / 0 | 4 / 8 | **26** | Ya | [f06.svg](./before-svg/f06-twofloor-6x15-2l-3kt.svg) |
| `f07-twofloor-8x15-2l-4kt` | feasible | `split` (8 pt) | **12,19 m²** | 20,16 / 10,88 / 4,65 / 7,10 | 1 / 0 | 7 / 8 | **24** | Ya | [f07.svg](./before-svg/f07-twofloor-8x15-2l-4kt.svg) |
| `f08-hook-18x12-2l-4kt-pool` | feasible | `L` (6 pt) | **17,82 m²** | 18,31 / 16,38 / 6,28 / 7,50 | 1 / 0 | 2 / 7 | **21** | Ya | [f08.svg](./before-svg/f08-hook-18x12-2l-4kt-pool.svg) |
| `f09-nocarport-6x10-1l-2kt` | feasible | `linear` (4 pt) | 0,00 m² | 8,44 / 8,44 / 3,48 / 4,52 | 1 / 0 | 1 / 2 | **16** | Ya | [f09.svg](./before-svg/f09-nocarport-6x10-1l-2kt.svg) |
| `f10-courtyard-12x15-1l-3kt-pool` | feasible | `courtyard` (8 pt) | 13,32 m² | 10,21 / 9,05 / 6,08 / 9,74 | 1 / 0 | 0 / 9 | **18** | Ya | [f10.svg](./before-svg/f10-courtyard-12x15-1l-3kt-pool.svg) |
| `f11-impossible-4kt-36m2` | infeasible | `linear` (4 pt) | 0,00 m² | 5,97 / 5,97 / 1,74 / 3,48 | 2 / 0 | 7 / 6 | **45** | Ya | [f11.svg](./before-svg/f11-impossible-4kt-36m2.svg) |
| `f12-impossible-narrow-4x10-3kt-2car` | infeasible | `linear` (4 pt) | **7,56 m²** | 6,07 / 5,92 / 1,83 / 3,66 | 1 / 0 | 6 / 5 | **37** | Ya | [f12.svg](./before-svg/f12-impossible-narrow-4x10-3kt-2car.svg) |

---

## 4. Keputusan Arsitektur Target (Tahap B–F)

Prinsip inti: **AI memutuskan *"apa & mengapa"* (interpretasi brief, graf kedekatan, alasan zoning, peringkat); algoritma deterministik menghitung *"di mana"* (koordinat, dinding, bukaan, validasi keras, skor).** Kontrak volume menuju Engine RAB ([`derived.ts`](../../../modul-rab-arena/src/geometry/derived.ts) & [`variables.ts`](../../../modul-rab-arena/src/geometry/variables.ts)) tetap dipertahankan 100%.

1. **Tahap B — Model Dinding/Bukaan Terikat, Validator Terpadu, & Renderer Bebas Tabrakan:**
   - Tambahkan model `WallSegment` (ber-ID, ketebalan, batas eksterior/tetangga) dan kaitkan `Opening` (`wallId`, `offsetM`, `width`, `hingeEnd`, `swingDir`) agar bukaan *tidak pernah* keluar dari dinding atau jatuh di sambungan.
   - Ganti `addDoor` dengan pencari posisi bukaan berbasis **tabrakan poligon busur ayun 90°** (`arc vs arc`, `arc vs wall`, `arc vs furniture`, jarak sudut `≥ 0,15 m`), dan aktifkan penempatan jendela eksterior memenuhi rasio `≥ 10%` luas lantai + cek ventilasi silang.
   - Satukan validasi ke `validateFloorPlan` (berkode & berpesan tindakan Indonesia) yang dipakai bersama oleh solver dan editor manual (`PlanEditor`).
   - Tingkatkan renderer (`PlanSymbolsLayer`, `FloorPlanView`, `PlanEditor`) untuk penempatan label bebas tabrakan (pencarian posisi bebas di dalam poligon, pengecilan font bertahap / pembungkus baris, *leader line* jika ruang terlalu sempit, render di atas lapisan furnitur) + dimensi as & nomor ruang.
2. **Tahap C — `ProgramRuang`, Solver Multi-Kandidat (`30–200`), & Filter Keras:**
   - Definisikan `ProgramRuang` dari brief terstruktur (`carportCars: 0|1|2`, dimensi lahan & setback, `isHook`, `hasPool`, `desiredShape`). Tolak brief mustahil dengan penjelasan spesifik + opsi kompromi (bukan menyusutkan kamar jadi 4 m² diam-diam).
   - Bangun `30–200` kandidat lintas beberapa strategi/tipologi (persegi, L, T, courtyard, split, hook 2-sisi), buang seluruh kandidat yang melanggar *hard constraint*, hitung skor lunak terdokumentasi, lalu pilih 3 kandidat yang berbeda secara bermakna.
3. **Tahap D — Lapis AI & Persetujuan Zoning Wizard:**
   - Gunakan jalur server/edge yang ada (`planner-ai-proxy`) + validasi schema `zod` + fallback aturan deterministik 100% tanpa kunci AI. Kunci AI dilarang masuk ekspor/backup.
   - Tambahkan tahap **Pratinjau & Persetujuan Zoning** di wizard sebelum tata letak final dibuat.
4. **Tahap E — Editor Poligon, Tangga Nyata, Ekspor A3 PDF & DXF Berlayer, & Integrasi RAB:**
   - Dukung geser pintu sepanjang dinding, edit poligon non-kotak, tangga 2 lantai nyata (`2O+A = 60–65 cm`, headroom `≥ 2,0 m`, void terhitung di `derived.ts`), serta ekspor PDF A3 & DXF berlayer (`DINDING`, `PINTU`, `JENDELA`, `FURNITUR`, `DIMENSI`, `LABEL`).
5. **Tahap F — Review Independen & Laporan Akhir:**
   - Sub-agent arsitek independen mengaudit seluruh 12 gambar akhir dan menjalankan ulang seluruh tes properti (`≥ 200 seed/fixture`), editor, dan integrasi RAB.

