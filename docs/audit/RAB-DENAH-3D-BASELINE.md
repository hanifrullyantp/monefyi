# Audit Baseline — Denah Arsitektur, Visualisasi 3D & Keterkaitan RAB

**Tanggal:** 2026-12-01  
**Cabang:** `feat/rab-denah-arsitek-3d--f0` (basis `8853964e`)  
**Acuan regulasi resmi:** [`data/standar-arsitektur/RINGKASAN-ACUAN.md`](../../data/standar-arsitektur/RINGKASAN-ACUAN.md)  
**Evaluator independen:** [`modul-rab-arena/src/architecture/evaluate.ts`](../../modul-rab-arena/src/architecture/evaluate.ts)

---

## 1. Cara Kerja `generateLayouts` Saat Ini (Legacy)

Fungsi [`generateLayouts(brief, count = 3, fixedLevels?)`](../../modul-rab-arena/src/geometry/solver.ts#L383-L492) di `modul-rab-arena/src/geometry/solver.ts` bekerja dengan pendekatan *BSP/Guillotine tiling* murni agar setiap kebutuhan ruang terpasang tanpa tumpang tindih atau celah:

1. **Inisialisasi tipologi & PRNG** (`solver.ts:387-395`): Melakukan iterasi hingga `count * 6` kali memakai `mulberry32(brief.seed + attempt * 7919)` untuk menghasilkan maksimal `count` alternatif dengan tipologi berbeda dari daftar `["linear", "L", "courtyard", "split", "U"]`.
2. **Pembuatan footprint** (`generateFootprint`, `solver.ts:93-177`): Menghitung luas per lantai `levelArea = brief.area / floors`, memilih rasio lebar:panjang acak `1.1 + rand() * 0.3`, lalu membangun poligon CCW persegi atau ber-takik (`L`, `U`, `courtyard`, `split`). `brief.landWidth`, `brief.landDepth`, `brief.landPolygon`, dan `brief.roadDirection` tidak dibaca.
3. **Dekomposisi poligon ke kotak konveks** (`convexPieces`, `solver.ts:180-201`): Memecah poligon footprint ortogonal menjadi potongan persegi horizontal (*scanline strips*).
4. **Penyusunan daftar ruang lantai 1 & lantai 2**:
   - `buildRequirements(brief)` (`solver.ts:14-59`) memakai `calculateBuildingDensityScale(brief)` (`rules.ts:226-245`) yang dapat menurunkan `minArea` hingga `0.65×`. Lantai 1 selalu memasukkan `teras`, `ruang_tamu`, `dapur`, ditambah `carport` (jika `levelArea >= 40`), `ruang_makan` (`>= 45`), dan `tangga` (`floors > 1`). Untuk 1 lantai ditambahkan `kamar_utama`, `kamar_tidur`, `kamar_mandi`, `ruang_keluarga` (`>= 60`), `cuci` (`>= 70`). Untuk 2 lantai hanya menambahkan 1 `kamar_mandi` dan (jika `bedrooms >= 3`) 1 `kamar_tidur`.
   - `buildUpperRequirements(brief)` (`solver.ts:61-89`) menambahkan `kamar_utama`, sisa `kamar_tidur`, `kamar_mandi` (jika `bathrooms >= 2`), `ruang_keluarga`, dan `cuci` (`levelArea >= 50`), **tanpa menambahkan `tangga`**.
5. **Pengurutan & partisi BSP** (`solver.ts:402-459`): Daftar kebutuhan diurutkan kasar memakai `zoneOrder(zone, rand)` (`depan=0`, `tengah=1`, `belakang=2` + jitter `0..0.25`), didistribusikan ke potongan `convexPieces` lewat `distributeReqsToPieces` (`solver.ts:273-305`), lalu setiap potongan dibelah rekursif secara biner oleh `partitionRect` (`solver.ts:217-266`) berdasarkan rasio `minArea` (diklem `[0.18, 0.82]`) dengan arah belah acak (`rect.w >= rect.h ? rand() < 0.78 : rand() < 0.22`).
6. **Penilaian & pengurutan** (`scoreLayout`, `solver.ts:312-362`, `476-491`): Hanya menilai ruangan level 0 (`rooms.filter(r => r.level === 0)`), tidak memeriksa graf pintu atau passthrough, dan mengurutkan hasil berdasar `score.total` tertinggi.

---

## 2. Temuan Audit Bernomor

### A. Kelemahan Denah & Generator (`D-xx`)

| ID | Temuan | Rujukan `file:baris` |
|----|--------|----------------------|
| **D-01** | **Tangga hilang di lantai 2:** `buildUpperRequirements` tidak pernah memasukkan ruang `tangga` pada lantai atas (berbeda dengan `buildRequirements` yang memasukkan `tangga` di lantai 1 saat `floors > 1`). Akibatnya 100% denah 2 lantai (1.260/1.260 brief) terputus konektivitas vertikalnya. | [`solver.ts:41`](../../modul-rab-arena/src/geometry/solver.ts#L41), [`solver.ts:61-89`](../../modul-rab-arena/src/geometry/solver.ts#L61-L89) |
| **D-02** | **Arah jalan (`roadDirection`) diabaikan:** `LayoutBrief.roadDirection` tidak pernah dibaca oleh `generateLayouts`, `generateFootprint`, maupun `buildRequirements`. Brief dengan `roadBearing` `0°`, `90°`, `180°`, dan `270°` menghasilkan denah identik per `seed`. | [`types.ts:123`](../../modul-rab-arena/src/data/types.ts#L123), [`solver.ts:383-492`](../../modul-rab-arena/src/geometry/solver.ts#L383-L492) |
| **D-03** | **Partisi BSP tidak menjaga `minSide`, koridor, dan posisi zona depan:** `partitionRect` hanya memakai rasio luas dengan arah belah probabilistik sehingga sering menghasilkan ruang sempit memanjang (rasio > 2,5 atau sisi < `minSide`), tidak pernah mensintesis `koridor`, dan tidak menjamin `carport` (`572` brief) atau `teras` (`404` brief) menempel di tepi depan `y = 0`. | [`solver.ts:217-266`](../../modul-rab-arena/src/geometry/solver.ts#L217-L266), [`solver.ts:307-310`](../../modul-rab-arena/src/geometry/solver.ts#L307-L310) |
| **D-04** | **`carport` dan `teras` dipaksa masuk ke dalam poligon footprint tertutup:** Untuk `levelArea >= 40`, `carport` (min 12,5 m²) ikut di-tile di dalam luas bangunan utama (mis. tipe 45 m²), menggerus luas kamar tidur/ruang tamu hingga di bawah standar (`below_min_size`: 2.408/2.520 brief). | [`solver.ts:36-38`](../../modul-rab-arena/src/geometry/solver.ts#L36-L38), [`solver.ts:409-427`](../../modul-rab-arena/src/geometry/solver.ts#L409-L427) |
| **D-05** | **Ambang kamar tidur di bawah standar regulasi & skala kepadatan ekstrem:** `BASE_ROOM_RULES` menetapkan `kamar_tidur.minArea = 6,75 m²` (`hardMinArea = 4,5 m²`) dan `kamar_utama.hardMinArea = 5,5 m²`, sedangkan `Permenkes 2/2023` & `Kepmen Kimpraswil 403/2002` mensyaratkan ruang tidur minimal **9,0 m²**. `calculateBuildingDensityScale` dapat menurunkan ukuran hingga `0,65×`. | [`rules.ts:27-52`](../../modul-rab-arena/src/geometry/rules.ts#L27-L52), [`rules.ts:226-268`](../../modul-rab-arena/src/geometry/rules.ts#L226-L268) |
| **D-06** | **Tidak ada model bukaan (`openings`) dan `scoreLayout` sangat optimistis:** `LayoutAlternative` belum menyimpan posisi pintu/jendela; `scoreLayout` hanya mengevaluasi level 0, menganggap ruang "terjangkau" jika menyentuh dinding luar footprint (`touchesFootprint`), serta mengabaikan `bedroom_passthrough` dan `km_via_bedroom`. Akibatnya rata-rata skor solver **97,87** meski tingkat kelulusan evaluator hanya **0,79%**. | [`solver.ts:312-362`](../../modul-rab-arena/src/geometry/solver.ts#L312-L362), [`solver.ts:476`](../../modul-rab-arena/src/geometry/solver.ts#L476), [`types.ts:138-147`](../../modul-rab-arena/src/data/types.ts#L138-L147) |
| **D-07** | **Parameter lahan tapak (`landWidth`, `landDepth`, `landPolygon`) diabaikan:** `generateFootprint` hanya menghitung kotak dari `levelArea` dan rasio acak `1.1..1.4` sehingga denah bisa melebihi lebar muka lahan atau mengabaikan batas tapak. | [`solver.ts:93-98`](../../modul-rab-arena/src/geometry/solver.ts#L93-L98), [`types.ts:120-122`](../../modul-rab-arena/src/data/types.ts#L120-L122) |
| **D-08** | **`fitRoomsToFootprint` pada `reflow.ts` hanya menjepit titik ke `fpBox`:** Pada bentuk non-persegi (`L`, `U`, `courtyard`), ruangan yang bergeser ke area takik hanya di-clamp terhadap bounding box kotak luar `fpBox`, bukan dipotong terhadap poligon cekung `footprint`. | [`reflow.ts:197-241`](../../modul-rab-arena/src/geometry/reflow.ts#L197-L241) |

### B. Kelemahan & Inkonsistensi 3D (`V-xx`)

| ID | Temuan | Rujukan `file:baris` |
|----|--------|----------------------|
| **V-01** | **Pintu & jendela 3D tidak membaca fungsi ruang maupun batas kavling:** `deriveWalls` menaruh pintu otomatis pada *semua* dinding bersama `> 1,2 m` (termasuk antar dua kamar tidur, atau KM ke dapur), menaruh pintu utama di `t = 0,28` tepi depan tanpa mengecek ruangnya, dan memasang jendela di seluruh segmen luar `>= 1,6 m` tanpa membedakan KM atau dinding batas pekarangan (`Permen PU 29/2006` melarang bukaan di dinding batas). | [`buildingMesh.ts:42-87`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L42-L87) |
| **V-02** | **Tangga 3D hardcoded dan pelat lantai 2 tidak memiliki void tangga:** Tangga selalu diletakkan di `x = box0.w * 0.24`, `z = box0.h * 0.1` dengan 12 anak tangga tetap tanpa membaca poligon `room.fungsi === "tangga"`, dan `slabGeo` lantai atas mengekstrusi penuh footprint tanpa lubang bukaan tangga. | [`buildingMesh.ts:200-204`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L200-L204), [`buildingMesh.ts:233-241`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L233-L241) |
| **V-03** | **Elemen tampak (`buildFacadeElements`) terpisah & ganda dengan denah 2D:** `carport` digambar terpisah di kiri luar bangunan (`cx = box.x - 1.6`) padahal `carport` sudah ada di dalam denah 2D; `canopy`, `frontStairs`, `balcony`, `secondarySkin`, dan `accentWall` memakai persentase `box.w` tetap dan tidak selaras dengan pintu masuk atau teras. | [`buildingMesh.ts:500-618`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L500-L618) |
| **V-04** | **Konstruksi atap `buildRoof` tidak menyambung jurai dan selalu memakai `fp0`:** Pada denah `L`/`U`/`courtyard`, setiap strip `decomposeToRects` membangun atap pelana/limasan & lisplang kotak sendiri yang saling bertabrakan; `strips.length > 6` jatuh ke atap datar; dan `buildRoof` selalu memakai `fp0` (lantai 1) alih-alih footprint lantai teratas. | [`buildingMesh.ts:245-246`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L245-L246), [`buildingMesh.ts:381-429`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L381-L429) |
| **V-05** | **Loop render `House3D` terus berjalan saat idle & geometri dinding belum di-merge:** Kondisi `controls.enableDamping && (controls as ...)._isUserInteracting !== false` selalu bernilai `true` karena `_isUserInteracting` tidak ada di `OrbitControls` Three.js r187 (`undefined !== false`). Akibatnya render WebGL berjalan tiap frame meskipun kamera diam. Selain itu `buildWall` membuat banyak `BoxGeometry` terpisah. | [`House3D.tsx:120-129`](../../modul-rab-arena/src/viz3d/House3D.tsx#L120-L129), [`buildingMesh.ts:275-339`](../../modul-rab-arena/src/viz3d/buildingMesh.ts#L275-L339) |
| **V-06** | **`previewStudio.ts` & `thumbnail.ts` menimpa palet tampak dan memindai vertex di CPU:** `previewStudio` menaruh tangga/pelat masuk hardcoded (`-w*0.19`, `w*0.35`) dan menimpa warna atap (`#8a7566`/`#566068`) alih-alih membaca `facade.palette`; `thumbnail.ts` men-traverse seluruh vertex mesh di CPU tiap render untuk menghitung `Box3`. | [`previewStudio.ts:26-28`](../../modul-rab-arena/src/viz3d/previewStudio.ts#L26-L28), [`previewStudio.ts:62-66`](../../modul-rab-arena/src/viz3d/previewStudio.ts#L62-L66), [`thumbnail.ts:69-74`](../../modul-rab-arena/src/viz3d/thumbnail.ts#L69-L74) |
| **V-07** | **`FloorPlanView.tsx` hanya menggambar poligon ruangan tanpa simbol arsitektural:** Tidak menampilkan bukaan pintu/jendela, ketebalan dinding luar vs dalam, furnitur skala, sisi jalan (`roadDirection`), ataupun rotasi kompas utara mengikuti orientasi tapak. | [`FloorPlanView.tsx:53-89`](../../modul-rab-arena/src/viz3d/FloorPlanView.tsx#L53-L89) |

### C. Kelemahan Editor & Keterkaitan RAB (`E-xx`)

| ID | Temuan | Rujukan `file:baris` |
|----|--------|----------------------|
| **E-01** | **Jumlah pintu & jendela di RAB terputus dari denah & 3D:** `applyLayout` menyimpan `rooms` dan `levels` serta memperbarui `area`, tetapi `model.doors` dan `model.windows` tetap memakai rumus statis `config.ts` (`bedrooms + bathrooms + 2`) atau pilihan manual chip `Project.tsx`, sehingga `kusen.pintu`, `kusen.jendela`, dan `luas_bukaan` di RAB tidak cocok dengan denah maupun 3D. | [`config.ts:174-175`](../../modul-rab-arena/src/data/config.ts#L174-L175), [`context.tsx:521-543`](../../modul-rab-arena/src/ui/context.tsx#L521-L543), [`derived.ts:90-91`](../../modul-rab-arena/src/geometry/derived.ts#L90-L91) |
| **E-02** | **Potensi hitung ganda / bias luas untuk `carport` & `teras`:** Di `derived.ts`, `totalFloorArea` dan `groundArea` dihitung dari luas penuh poligon footprint (termasuk `carport` & `teras` bila di dalam footprint), sementara `rab.ts` juga menambahkan item `tampak.carport` terpisah dari `facadeCostElements` jika `scope.carport !== false`. | [`derived.ts:86-105`](../../modul-rab-arena/src/geometry/derived.ts#L86-L105), [`rab.ts:141-149`](../../modul-rab-arena/src/engine/rab.ts#L141-L149) |
| **E-03** | **Mengubah asumsi di layar Proyek menimpa hasil edit manual `LayoutEditor`:** `applyPatch` langsung menjalankan `buildAutoRooms` ketika `area`, `floors`, `bedrooms`, `bathrooms`, atau `carport` diubah, menghapus kustomisasi denah pengguna tanpa konfirmasi. | [`context.tsx:191-198`](../../modul-rab-arena/src/ui/context.tsx#L191-L198) |
| **E-04** | **`dirty` state mengabaikan perubahan `levels`, `Putar 90°` merusak tiling, dan estimasi luas dialog keliru:** `LayoutEditor` hanya membandingkan `draft.rooms` terhadap `project.model.rooms` (mengabaikan perubahan `levels`); tombol `Putar 90°` memanggil `rotateRoom` tanpa reflow sehingga memicu overlap; dan preview luas di modal `Perluas Bangunan` memakai kotak `w*h` (keliru untuk bentuk L/U). | [`LayoutEditor.tsx:153-156`](../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx#L153-L156), [`LayoutEditor.tsx:1273`](../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx#L1273), [`LayoutEditor.tsx:1416`](../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx#L1416) |
| **E-05** | **Validasi editor terlalu lunak dan tidak ada simulasi dampak biaya RAB di editor:** `validateLayout` memberi status `saran` untuk kamar < 9 m² serta tidak memeriksa akses BFS / passthrough / posisi carport; `LayoutEditor` membatasi 3 isu terlihat (`slice(0, 3)`) dan hanya menampilkan `rab.total` proyek sebelum diterapkan, bukan estimasi delta biaya draf saat ini. | [`validate.ts:112-185`](../../modul-rab-arena/src/geometry/validate.ts#L112-L185), [`LayoutEditor.tsx:573`](../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx#L573), [`LayoutEditor.tsx:1335`](../../modul-rab-arena/src/ui/screens/LayoutEditor.tsx#L1335) |
| **E-06** | **`relatedFromBoq` di `Viewer.tsx` mengabaikan porsi dinding & bukaan ruangan:** Saat ruangan dipilih di tab Denah atau 3D, kalkulasi biaya terkait hanya membagi porsi `lantai`, `plafon`, dan `basah`, tanpa memperhitungkan dinding, plester, acian, cat, dan kusen ruang tersebut. | [`Viewer.tsx:188-213`](../../modul-rab-arena/src/viz3d/Viewer.tsx#L188-L213) |

---

## 3. Metrik Baseline Evaluator Denah (2.520 Brief)

Sumber data: [`docs/audit/layout-baseline/summary.json`](./layout-baseline/summary.json) (dihasilkan oleh [`modul-rab-arena/scripts/layout-baseline.ts`](../../modul-rab-arena/scripts/layout-baseline.ts)).

Matriks brief:
- Luas (`area`): `[36, 45, 54, 70, 90, 120, 150]` m² (7 nilai)
- Lantai (`floors`): `[1, 2]` (2 nilai)
- Kamar tidur (`bedrooms`): `[2, 3, 4]` (3 nilai)
- Kamar mandi (`bathrooms`): `[1, 2, 3]` (3 nilai)
- Arah jalan (`roadBearing`): `[0, 90, 180, 270]`° (4 nilai — *catatan: generator legacy belum membaca `roadDirection`*)
- `seed`: `[1, 2, 3, 4, 5]` (5 nilai)
- **Total:** `2.520` brief (evaluasi pada alternatif terbaik index `0` dari `generateLayouts(brief, 3)`).
- **Graf pintu:** Generator legacy belum menghasilkan `openings`, sehingga evaluator memakai inferensi optimistis (tepi bersama antar-ruang pada level sama `>= 0,90 m`).

### Ringkasan Keseluruhan

| Metrik | Nilai Baseline Legacy |
|--------|----------------------:|
| Total brief dievaluasi | **2.520** |
| Lolos seluruh hard constraints (`passedHard`) | **20** (**0,79%**) |
| Kepatuhan luas KM Permenkes 2/2023 (≥ 2,0 m²) | **75,71%** |
| Rata-rata skor internal solver (`scoreLayout`) | **97,87** / 100 |
| Rata-rata skor evaluator (`soft.total`) | **80,33** / 100 |
| — `zoning` | 96,23 |
| — `adjacency` | 49,09 |
| — `circulationLength` | 88,42 |
| — `proportion` | 85,06 |
| — `wetGrouping` | 89,97 |
| Rata-rata `circulationRatio` | **0,38** (38%) |
| Waktu eksekusi total (2.520 brief + 2.520 SVG) | 18.210 ms (~18,2 dtk) |

### Pelanggaran Hard Constraints per Jenis

| Kode Pelanggaran | Total Kejadian | Jumlah Brief Terdampak (dari 2.520) | Sumber Standar / Aturan |
|------------------|---------------:|------------------------------------:|------------------------|
| `below_min_size` | 14.424 | **2.408** (95,56%) | KT ≥ 9,0 m² resmi (`Permenkes 2/2023`, `Kepmen 403/2002`); KM ≥ 1,8 m² RIT-1 (`Kepmen 403/2002`); lainnya `"aturan praktis"` |
| `unreachable` | 2.048 | **1.324** (52,54%) | BFS dari entri depan / tangga sejajar L2 |
| `carport_not_front` | 572 | **572** (22,70%) | Menempel tepi depan `y ≈ 0` (`aturan praktis`) |
| `km_via_bedroom` | 560 | **460** (18,25%) | KM umum tidak boleh hanya terjangkau lewat kamar tidur |
| `no_exterior_wall` | 500 | **452** (17,94%) | Dinding luar ≥ 1,2 m (`aturan praktis`; bukaan wajib `Permen PU 29/2006` & `Permenkes 2/2023`) |
| `bedroom_passthrough` | 452 | **440** (17,46%) | Ruang non-tidur tidak boleh hanya terjangkau lewat kamar tidur |
| `teras_not_front` | 404 | **404** (16,03%) | Menempel tepi depan `y ≈ 0` (`aturan praktis`) |
| `overlap` | 0 | **0** (0,00%) | Invarian watertight BSP |
| `outside_footprint` | 0 | **0** (0,00%) | Invarian watertight BSP |

### Rincian per Jumlah Lantai & Luas Bangunan

| Segmen | Total Brief | Lolos Hard | Pass Rate | Avg `soft.total` | Avg `circulationRatio` |
|--------|------------:|-----------:|----------:|-----------------:|-----------------------:|
| **1 Lantai** | 1.260 | 20 | **1,59%** | 80,58 | 0,51 |
| **2 Lantai** | 1.260 | 0 | **0,00%** | 80,07 | 0,26 |
| Luas 36 m² | 360 | 0 | 0,00% | 88,02 | 0,37 |
| Luas 45 m² | 360 | 0 | 0,00% | 80,71 | 0,40 |
| Luas 54 m² | 360 | 0 | 0,00% | 80,62 | 0,39 |
| Luas 70 m² | 360 | 0 | 0,00% | 82,10 | 0,40 |
| Luas 90 m² | 360 | 0 | 0,00% | 77,19 | 0,36 |
| Luas 120 m² | 360 | 8 | 2,22% | 76,22 | 0,38 |
| Luas 150 m² | 360 | 12 | 3,33% | 77,42 | 0,37 |

- Sampel 126 SVG (arah `0°`, `seed 1`): [`docs/audit/layout-baseline/svg-sample/`](./layout-baseline/svg-sample/)
- Data lengkap per brief: [`docs/audit/layout-baseline/metrics.json`](./layout-baseline/metrics.json)

---

## 4. Performa 3D & Ukuran Bundle

Sumber data: [`docs/audit/3d-baseline.json`](./3d-baseline.json) (diukur via [`modul-rab-arena/scripts/measure-3d-baseline.mjs`](../../modul-rab-arena/scripts/measure-3d-baseline.mjs)) dan [`docs/audit/bundle-size.md`](./bundle-size.md).

### A. Waktu Render Thumbnail Offscreen (`renderThumbnail`, uncached)

*Catatan: `thumbnailKey` di-variasikan mikro (`pitch + i * 0.0001`) agar melewati `cache` Map memori dan mengukur waktu render WebGL aktual (1× warm-up + 10× run pada 840×400 px dengan shadow 1024×1024).*

- **WebGL Renderer:** `WebKit WebGL` / `ANGLE (Intel Inc., Intel(R) Iris(TM) Graphics 6100, OpenGL 4.1)` (`Google Inc. (Intel Inc.)`)

| Model Demo | Luas / Lantai | Warm-up (ms) | Median 10× (ms) | Min (ms) | Max (ms) |
|------------|---------------|-------------:|----------------:|---------:|---------:|
| Rumah Bapak Andi (`seed.ts`) | 45 m² · 1L | 461,40 | **476,65** | 452,50 | 757,30 |
| Rumah Keluarga Sari (`seed.ts`) | 70,2 m² · 2L | 439,70 | **527,15** | 447,20 | 887,30 |
| Rumah Demo 120 | 120,6 m² · 2L | 547,00 | **539,20** | 494,70 | 692,90 |

### B. FPS Orbit Interaktif 5 Detik (Tab 3D Proyek)

| Mode Pengukuran | Flag Chrome / CDP | `WEBGL_debug_renderer_info` (`UNMASKED_RENDERER_WEBGL`) | Frame (5 dtk) | FPS | Median Frame Time |
|-----------------|-------------------|---------------------------------------------------------|--------------:|----:|------------------:|
| **Mode (a)** Metal headless | `--no-sandbox --use-angle=metal` | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` | 36 / 5.200,5 ms | **6,92 FPS** | 133,40 ms |
| **Mode (b)** CPU Throttle 4× | `--no-sandbox --enable-unsafe-swiftshader` + `CPUThrottlingRate(4)` | `ANGLE (Intel Inc., Intel(R) Iris(TM) Graphics 6100, OpenGL 4.1)` | 72 / 5.084,1 ms | **14,16 FPS** | 50,00 ms |

*(Observasi: pada macOS 12 dengan Chrome 150 headless, flag `--use-angle=metal` jatuh ke driver CPU SwiftShader Vulkan di dalam ANGLE sehingga menghasilkan 6,92 FPS, sedangkan mode default `--enable-unsafe-swiftshader` memakai GPU Intel Iris 6100 dan mencapai 14,16 FPS dengan throttling CPU 4×).*

### C. Ukuran Bundle

| Target Build | Berkas | Raw (bytes) | `gzip -9` (bytes) | Vite gzip report |
|--------------|--------|------------:|------------------:|-----------------:|
| `apps/web` | `apps/web/dist/index.html` | **10.863.307** (10,36 MiB) | **3.383.478** (3,23 MiB) | 3.400,52 kB |
| `modul-rab-arena` | `modul-rab-arena/dist/index.html` | **1.555.041** (1.555,04 kB) | **436.925** | 440,28 kB |

---

## 5. Screenshot Baseline & Uji Piksel Non-Target

- **Screenshot penuh (8 berkas, 1366×900 desktop & 360×800 mobile):** [`docs/audit/screens/baseline/`](./screens/baseline/)
  - `workspace-desktop.png`, `workspace-mobile.png`
  - `project-3d-desktop.png`, `project-3d-mobile.png`
  - `project-denah-desktop.png`, `project-denah-mobile.png`
  - `layout-editor-desktop.png`, `layout-editor-mobile.png`
- **Baseline masked area non-target:** [`docs/audit/screens/baseline-nontarget/`](./screens/baseline-nontarget/)
- **Verifikasi `check-pixels-nontarget.mjs`** (`pixelmatch`, `threshold: 0.1`, `includeAA: false`): dijalankan **2 kali berturut-turut** dan menghasilkan **0 piksel berbeda** pada seluruh 8 tangkapan layar (hero hijau, header, panel RAB, kartu teks, dan tipografi di luar area denah/3D).
- **Catatan environment browser (`check-phase1-browser.mjs`):** Mesin uji menggunakan macOS 12 (`mac12`), di mana `npx playwright install chromium` menolak instalasi `chromium-1255` (`ERROR: Playwright does not support chromium on mac12`). Skrip baru Fase 0 ([`screen-helper.mjs`](../../modul-rab-arena/scripts/lib/screen-helper.mjs), [`measure-3d-baseline.mjs`](../../modul-rab-arena/scripts/measure-3d-baseline.mjs)) menyertakan fallback ke Google Chrome sistem (`150.0.7871.125`), sedangkan [`check-phase1-browser.mjs`](../../modul-rab-arena/scripts/check-phase1-browser.mjs) belum memiliki fallback tersebut sehingga belum dapat dijalankan tanpa `chromium-1255`.

---

## 6. Hasil Fase 1 (Sesudah vs Sebelum)

Sumber data sesudah Fase 1: [`docs/audit/layout-after-phase1/summary.json`](./layout-after-phase1/summary.json) & [`docs/audit/layout-after-phase1/metrics.json`](./layout-after-phase1/metrics.json) (dihasilkan oleh [`modul-rab-arena/scripts/layout-baseline.ts`](../../modul-rab-arena/scripts/layout-baseline.ts) `--gen new`).

### A. Perbandingan Ringkas Sebelum vs Sesudah (2.520 Brief)

| Metrik | Sebelum (Legacy BSP) | Sesudah (Fase 1) | Keterangan |
|--------|---------------------:|-----------------:|------------|
| Total brief dievaluasi | **2.520** | **2.520** | 7 luas × 2 lantai × 3 KT × 3 KM × 4 arah × 5 seed |
| Brief layak fisik (`assessFeasibility`) | 1.120 | **1.120** | 1.400 brief tak layak (defisit luas terhadap standar KT ≥ 9,0 m²) |
| Lolos hard constraints (seluruh 2.520 brief) | 20 (**0,79%**) | **1.120** (**44,44%**) | +43,65 poin persentase |
| Lolos hard constraints (khusus **1.120 brief layak**) | 20 (**1,79%**) | **1.120** (**100,00%**) | **0 pelanggaran keras** pada 100% brief layak |
| Brief tak layak tetap menghasilkan fallback berpenjelasan | — | **1.400** (100%) | Menyertakan `feasible: false` + `feasibilityReasons` |
| Kepatuhan luas KM Permenkes 2/2023 (≥ 2,0 m²) | **75,71%** | **74,60%** | Sebagian brief padat memakai modul minimum RIT-1 ≥ 1,8 m² |
| Rata-rata skor evaluator (`soft.total`) | **80,33** / 100 | **93,13** / 100 | +12,80 poin |
| — `zoning` | 96,23 | **99,30** | +3,07 |
| — `adjacency` | 49,09 | **91,74** | +42,65 |
| — `circulationLength` | 88,42 | **98,74** | +10,32 |
| — `proportion` | 85,06 | **91,39** | +6,33 |
| — `wetGrouping` | 89,97 | **81,66** | Pemisahan KM umum vs KM dalam pada lantai padat |
| Rata-rata `circulationRatio` | **0,38** (38%) | **0,42** (42%) | Termasuk koridor penghubung eksplisit & tangga L1–L2 |

### B. Pelanggaran Hard Constraints per Jenis (Sebelum vs Sesudah)

| Kode Pelanggaran | Kejadian (Sebelum → Sesudah) | Brief Terdampak (Sebelum → Sesudah) | Catatan |
|------------------|-----------------------------:|------------------------------------:|---------|
| `unreachable` | 2.048 → **0** | 1.324 → **0** (0,00%) | 100% ruang terjangkau (L1 via teras/tamu, L2 via tangga sejajar) |
| `carport_not_front` | 572 → **0** | 572 → **0** (0,00%) | Seluruh carport menempel sisi depan `y = 0` |
| `teras_not_front` | 404 → **0** | 404 → **0** (0,00%) | Seluruh teras menempel sisi depan `y = 0` |
| `overlap` | 0 → **0** | 0 → **0** (0,00%) | Invarian watertight terjaga |
| `outside_footprint` | 0 → **0** | 0 → **0** (0,00%) | Invarian poligon terjaga |
| `bedroom_passthrough` | 452 → **140** | 440 → **140** (5,56%) | Hanya terjadi pada brief tak layak yang defisit luas |
| `km_via_bedroom` | 560 → **1.380** | 460 → **680** (26,98%) | Hanya pada brief tak layak padat (graf pintu eksplisit lebih ketat daripada inferensi legacy) |
| `no_exterior_wall` | 500 → **1.160** | 452 → **560** (22,22%) | Hanya pada brief tak layak padat (`36–54 m²` / `70–90 m²` padat) |
| `below_min_size` | 14.424 → **12.020** | 2.408 → **1.400** (55,56%) | 100% hanya pada 1.400 brief tak layak; **0** pada 1.120 brief layak |

### C. Rincian per Luas & Jumlah Lantai (Sebelum vs Sesudah)

| Segmen | Total Brief | Layak Fisik | Lolos (Sebelum) | Lolos (Sesudah) | Pass Rate (Sesudah / Layak) | Avg `soft.total` (Sebelum → Sesudah) |
|--------|------------:|------------:|----------------:|----------------:|----------------------------:|-------------------------------------:|
| **1 Lantai** | 1.260 | 580 | 20 (1,59%) | **580 (46,03%)** | **100,00%** (580/580) | 80,58 → **91,82** |
| **2 Lantai** | 1.260 | 540 | 0 (0,00%) | **540 (42,86%)** | **100,00%** (540/540) | 80,07 → **94,44** |
| Luas 36 m² | 360 | 0 | 0 (0,00%) | 0 (0,00%) | — (0 layak) | 88,02 → **89,78** |
| Luas 45 m² | 360 | 0 | 0 (0,00%) | 0 (0,00%) | — (0 layak) | 80,71 → **94,11** |
| Luas 54 m² | 360 | 0 | 0 (0,00%) | 0 (0,00%) | — (0 layak) | 80,62 → **93,94** |
| Luas 70 m² | 360 | 160 | 0 (0,00%) | **160 (44,44%)** | **100,00%** (160/160) | 82,10 → **95,84** |
| Luas 90 m² | 360 | 240 | 0 (0,00%) | **240 (66,67%)** | **100,00%** (240/240) | 77,19 → **92,15** |
| Luas 120 m² | 360 | 360 | 8 (2,22%) | **360 (100,00%)** | **100,00%** (360/360) | 76,22 → **92,66** |
| Luas 150 m² | 360 | 360 | 12 (3,33%) | **360 (100,00%)** | **100,00%** (360/360) | 77,42 → **93,45** |

### D. Perbandingan 6 Pasang SVG Contoh (Sebelum vs Sesudah)

| Kasus Uji | Tipologi | Status (Sebelum → Sesudah) | Sebelum (Legacy) | Sesudah (Fase 1) |
|-----------|----------|----------------------------|------------------|------------------|
| `36 m² · 1L · 2KT/1KM` | `linear` (tak layak) | Gagal → Fallback + bukaan & furnitur | [`a36-f1-kt2-km1-r0-s1-before.svg`](./layout-after-phase1/compare/a36-f1-kt2-km1-r0-s1-before.svg) | [`a36-f1-kt2-km1-r0-s1-after.svg`](./layout-after-phase1/compare/a36-f1-kt2-km1-r0-s1-after.svg) |
| `45 m² · 1L · 2KT/1KM` | `linear` (tak layak) | Gagal → Fallback terzonasi + bukaan | [`a45-f1-kt2-km1-r0-s1-before.svg`](./layout-after-phase1/compare/a45-f1-kt2-km1-r0-s1-before.svg) | [`a45-f1-kt2-km1-r0-s1-after.svg`](./layout-after-phase1/compare/a45-f1-kt2-km1-r0-s1-after.svg) |
| `70 m² · 1L · 2KT/1KM` | `linear` (layak) | Gagal → **Lolos 0 pelanggaran** | [`a70-f1-kt2-km1-r0-s1-before.svg`](./layout-after-phase1/compare/a70-f1-kt2-km1-r0-s1-before.svg) | [`a70-f1-kt2-km1-r0-s1-after.svg`](./layout-after-phase1/compare/a70-f1-kt2-km1-r0-s1-after.svg) |
| `90 m² · 2L · 2KT/2KM` | `linear` (layak) | Gagal (tanpa tangga L2) → **Lolos 0 pelanggaran** | [`a90-f2-kt2-km2-r0-s1-before.svg`](./layout-after-phase1/compare/a90-f2-kt2-km2-r0-s1-before.svg) | [`a90-f2-kt2-km2-r0-s1-after.svg`](./layout-after-phase1/compare/a90-f2-kt2-km2-r0-s1-after.svg) |
| `120 m² · 2L · 2KT/1KM` | `L` (layak) | Gagal → **Lolos 0 pelanggaran (L-Shape)** | [`a120-f2-kt2-km1-r0-s1-before.svg`](./layout-after-phase1/compare/a120-f2-kt2-km1-r0-s1-before.svg) | [`a120-f2-kt2-km1-r0-s1-after.svg`](./layout-after-phase1/compare/a120-f2-kt2-km1-r0-s1-after.svg) |
| `150 m² · 1L · 4KT/1KM` | `courtyard` (layak) | Gagal → **Lolos 0 pelanggaran (Courtyard)** | [`a150-f1-kt4-km1-r0-s1-before.svg`](./layout-after-phase1/compare/a150-f1-kt4-km1-r0-s1-before.svg) | [`a150-f1-kt4-km1-r0-s1-after.svg`](./layout-after-phase1/compare/a150-f1-kt4-km1-r0-s1-after.svg) |
