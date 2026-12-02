# Rancangan Arsitektur Fase 4 & Implementasi Fase 5: Jembatan Froyek RAB ↔ Froyek 3D Studio (`HouseSceneV1`)

> **Status:** Terimplementasi di Fase 5 (`feat/rab-denah-arsitek-3d--f5b` — Round-Trip `HouseSceneV1` + Bridge Live `3d.froyek.com`)  
> **Lingkup:** Integrasi `modul-rab-arena` + `apps/web` (`monefyi`) dengan Froyek 3D Studio (`apps/studio-3d` / `3d.froyek.com`) dan opsi 1 arah `3d.intero.id`  
> **Tanggal:** 2026-12-02

---

## 1. Temuan Analisis Kode Eksisting

Analisis kode pada kedua repositori (`intero` dan `monefyi`) mengungkap beberapa temuan arsitektural penting yang mengubah asumsi awal integrasi.

### 1.1 Repo `intero`: Dua Aplikasi 3D Berbeda dalam Satu Repo

Di dalam `/Users/user/Documents/GitHub/intero`, terdapat **dua** aplikasi editor 3D terpisah dengan kapabilitas yang bertolak belakang:

1. **`intero/3d-intero-app/` (Target produksi aktif `build:3d`)**
   - Dibangun oleh skrip utama `npm run build` → `npm run build:3d` (`package.json:10-11`) ke `dist/3d/index.html`, lalu di-rewrite oleh Vercel untuk host `3d.intero.id` (`vercel.json:28-86`).
   - Sudah mendukung **dua domain desain** di store Zustand (`3d-intero-app/src/store.ts:20,79-93,227-241`):
     - `designDomain: 'interior'` (editor kabinet/kitchen set, satuan internal `mm` di `src/types.ts:1`).
     - `designDomain: 'architecture'` (editor rumah utuh multi-lantai, satuan `meter` di `src/architecture/contract.ts`).
   - **Temuan kunci:** `3d-intero-app/src/architecture/` **sudah memiliki fondasi kontrak & renderer `HouseSceneV1`** (`contract.ts:1-307`, `geometry.ts:1-856`, `meshes.ts:1-702`, `commands.ts:1-409`, `sectionAndExport.ts:1-164`, `bridgeRuntime.ts:1-138`, `RabLiveHud.tsx:1-225`, `ArchInspectorPanel.tsx:1-496`).
   - Pembacaan parameter URL/hash di `3d-intero-app/src/App.tsx:40-88`:
     - Query `?embed=1` mengaktifkan `embedMode: true` (`App.tsx:41-43`).
     - Hash `#arch=<lz>` didekompresi oleh `parseArchFromHash()` memakai `lz-string` (`bridgeRuntime.ts:8-18`) dan langsung memanggil `loadHouseScene(archScene)` (`App.tsx:44-54`).
     - Path `/s/:id` atau `/v/:id` atau `?s=` mengambil proyek dari `/api/instant3d/shares/:id` (`share-link.ts:13-41,116-143`).
     - Hash legacy `#s=edit.<lz>` atau `#s=view.<lz>` didekompresi oleh `wizardFromLegacyHash()` / `projectFromLegacyHash()` (`share-link.ts:145-174`, `App.tsx:69-88`) untuk wizard kitchen (`estimator-launch.ts:35-98`).
     - Listener `FROYEK_3D_INIT` pada `window.addEventListener('message', ...)` dan `BroadcastChannel('froyek-3d-sync')` (`App.tsx:96-129`, `bridgeRuntime.ts:67-137`).
   - Format file di `3d-intero-app`:
     - `.intero` (`src/lib/persistence.ts:74-78`): `JSON.stringify(ProjectData, null, 2)` untuk proyek kitchen/interior (satuan `mm`). Fungsi `normalizeProjectData()` (`persistence.ts:80-216`) menangani unwrap `{ project }` / `{ payload }`, `ProjectDoc` v1 (`src/projectdoc/schema.ts:198-232`, satuan `cm`), dan `ProjectData` (`mm`), namun **belum mengenali `HouseSceneV1`**.
     - `.froyek3d.json` (`src/architecture/bridgeRuntime.ts:52-62`, `src/components/editor/TopToolbar.tsx:81-97,117`): JSON polos `HouseSceneV1` (diunduh & dibuka lewat menu File dan `RabLiveHud`).

2. **`intero/3D Intero/` (Varian cloud kitchen-only `build:3d-cloud`)**
   - Dibangun hanya oleh `npm run build:3d-cloud` (`package.json:12`).
   - Khusus kitchen/interior (`src/models/types.ts:1-2`, semua dimensi dalam **sentimeter / 0.1 cm**).
   - Format file `.intero` memakai envelope berversi (`3D Intero/src/core/interoFile.ts:4-23`):
     ```json
     { "format": "intero", "formatVersion": 1, "app": "3D Intero", "exportedAt": "...", "project": { ... } }
     ```
   - **Peringatan krusial:** `3D Intero/` **tidak memiliki** `lz-string` (`3D Intero/package.json:11-25`), **tidak membaca** `#s=edit.<lz>` ataupun `#arch=<lz>` (`3D Intero/src/RootApp.tsx:15-36` hanya mengenal `/p/:id`, `/s/:id`, `/v/:id`, `/projects`, `/login`, `/enter`, `?local=1`), dan **tidak memiliki** modul arsitektur rumah (`HouseSceneV1`). Jika deployment memakai `build:3d-cloud`, seluruh link peluncuran dari Froyek tidak akan terbaca.

### 1.2 Repo `monefyi` (Host Froyek + `modul-rab-arena`)

1. **Jembatan saat ini (`apps/web/src/services/intero3dService.ts` & `Intero3DLaunchModal.tsx`)**
   - Masih terbatas pada **Estimator Kitchen Set** (`InteroWizardLaunch` di `intero3dService.ts:210-286`), bukan rumah arsitektural `BuildingModel`.
   - Mengompres payload wizard dengan `compressToEncodedURIComponent` (`lz-string`) ke `#s=edit.<lz>` (`intero3dService.ts:3,289-299`) atau mengunduh `.intero` berisi JSON `InteroWizardLaunch` (`intero3dService.ts:302-313`).
   - Membuka URL ke `https://3d.intero.id`, `https://3d.froyek.com`, atau `http://localhost:5173` melalui `window.open(..., '_blank', 'noopener,noreferrer')` (`Intero3DLaunchModal.tsx:25-30,62-68`). Perlu dicatat: atribut `'noopener'` pada `Intero3DLaunchModal.tsx:66` memutus `window.opener`, sehingga skema `postMessage` balik ke parent tab **tidak akan berfungsi** jika diluncurkan dengan `'noopener'`.
   - Pada spike Fase 4 ini, disediakan adapter murni `modul-rab-arena/src/integration/houseScene.ts` (`exportHouseScene`) dan tombol tergerbang `VITE_RAB_3D_BRIDGE === "true"` di `modul-rab-arena/src/ui/screens/RabDetail.tsx` (default mati). Listener `FROYEK_3D_*` di `apps/web/` dijadwalkan untuk M3.

2. **Model Data Fase 1 (`modul-rab-arena/src/data/types.ts`)**
   - `BuildingModel` (`types.ts:65-102`) sudah menyimpan `levels` (dengan `footprint.points: Pt[]` CCW dalam meter), `rooms` (`polygon: Pt[]`, `fungsi`, `wet`, `zone`), `roof`, `finishing`, `foundation`, `soil`, `openings?: Opening[]` (`types.ts:144-161`), dan `furniture?: FurnitureItem[]` (`types.ts:163-173`).
   - `Project` (`types.ts:406-437`) menyimpan `spec?: SpecState`, `facade?: FacadeSpec`, `scope`, `ratesLocked`, `priceSnapshot`, dan `boqOverrides`.
   - `deriveGeometry()` (`modul-rab-arena/src/geometry/derived.ts:76-165`) dan `formulaVariables()` (`derived.ts:168-198`) menghitung volume RAB secara deterministik dari poligon `levels`, `rooms`, `openings`, dan `roof` — dan secara eksplisit **mengabaikan `furniture`** (`types.ts:100`).

3. **Gap & Risiko pada Kode Eksisting `3d-intero-app` untuk Integrasi Rumah:**
   - **Versi & Hash:** `contract.ts:226-242` memakai `app: 'froyek-3d'`, `kind: 'house_scene'`, `version: 1`, tanpa field wajib `schemaVersion: 'HouseSceneV1'`, `modelVersion`, dan `geometryHash` (saat ini ditangani secara aditif dan backward-compatible oleh `houseScene.ts`).
   - **Keamanan `postMessage`:** `bridgeRuntime.ts:24,27,97` dan `App.tsx:113` memakai `targetOrigin: '*'` dan tidak memvalidasi `event.origin` pengirim.
   - **Share API incompatible:** `api/instant3d/shares/index.ts` memanggil `validProject()` (`3d-intero-app/src/lib/share-doc.ts:46-53`) yang mewajibkan `cabinets`/`items` dan `walls` gaya kitchen, sehingga menolak payload `HouseSceneV1`.
   - **Perbedaan konvensi koordinat furnitur:** `FurnitureItem` di `modul-rab-arena/src/architecture/furniture.ts:346-356` menyimpan `(x, y)` sebagai **pojok kiri-atas** kotak, sedangkan `ArchFurniture` di `3d-intero-app/src/architecture/meshes.ts:578` menggunakan `(xM, zM)` sebagai **titik pusat** objek.
   - **Cakupan render fasad:** `archFacadeSchema` (`contract.ts:167-186`) mendefinisikan 18 properti, tetapi `buildFacadeAccents()` (`meshes.ts:473-527`) baru merender 5 elemen (`canopy`, `columns`, `balcony`, `secondarySkin`, `fence`).
   - **Sistem Auth terpisah:** `3d-intero-app` memakai `kitchen_users` + HS256 JWT lokal (`api/_lib/kitchenAuth.ts:48-79`), sedangkan `monefyi` memakai Supabase Auth + `profiles.role === 'admin'` (`apps/web/src/services/adminService.ts:58-72`) dan gerbang UI `isSuperAdminHanif` (`apps/web/src/lib/estimatorLaunchPromo.ts:16-31`).

---

## 2. Kontrak Data `HouseSceneV1`

Kontrak ini menstandarkan komunikasi dua arah antara Froyek (`monefyi`) dan Editor 3D (`3d-intero-app`), dengan menyelaraskan skema eksisting `3d-intero-app/src/architecture/contract.ts:226-267` agar **100% backward-compatible** sekaligus memenuhi seluruh syarat Fase 4.

### 2.1 Satuan & Sistem Koordinat

| Aspek | Konvensi Baku `HouseSceneV1` | Penjelasan & Konversi |
| :--- | :--- | :--- |
| **Satuan** | **Meter (`m`)** untuk semua panjang, tinggi, tebal, elevasi, dan luas (`m²`) | `modul-rab-arena` sudah memakai meter. Di `3d-intero-app/src/architecture/meshes.ts:14`, layer render mengalikan meter × `1000` ke ruang internal `SceneController` (`S = 0.001` pada `SceneController.ts:28,127`). |
| **Sistem Sumbu 3D** | **Right-handed Three.js Y-up:** `+X` = kanan (timur lokal), `+Y` = vertikal ke atas (elevasi lantai), `+Z` = kedalaman masuk menjauhi jalan (utara/belakang lokal) | `Pt` Fase 1 `{ x, y }` dipetakan langsung ke `Pt2D { x, z }` (`z = y`). |
| **Asal (`0, 0, 0`)** | Pojok depan-kiri bounding box tapak bangunan lantai dasar (`Lantai 1`), elevasi permukaan tanah `Y = 0.0` | Garis jalan default berada di sisi `Z <= 0` (`roadDirection: 0`). |
| **Orientasi Poligon** | Counter-Clockwise (CCW) di bidang `(X, Z)` | Sesuai `Footprint.points` dan `Room.polygon` (`modul-rab-arena/src/data/types.ts:23,36`). |
| **Titik Referensi Furnitur** | `(xM, yM, zM)` adalah **pusat alas (center-bottom)** objek | Saat ekspor dari `FurnitureItem` (pojok min), wajib konversi: `xM = item.x + item.w / 2`, `zM = item.y + item.d / 2`, dan sebaliknya saat impor balik. |
| **Referensi Bukaan (`Opening`)** | Posisi relatif pada segmen dinding: `wallId` + rasio `t ∈ [0.02, 0.98]` sepanjang vektor `start → end` | Saat ekspor dari `Opening.wallSegment` (`types.ts:147`), diproyeksikan ke dinding terdekat untuk memperoleh `wallId` dan `t`. |

### 2.2 Struktur JSON Kanonik `HouseSceneV1`

```jsonc
{
  "schemaVersion": "HouseSceneV1",
  "app": "froyek-3d",
  "kind": "house_scene",
  "version": 1,
  "meta": {
    "projectId": "proj-sampel-70",
    "rabProjectId": "proj-sampel-70",
    "plannerProjectId": "org-proj-uuid-opsional",
    "estimationId": "est-uuid-opsional",
    "projectName": "Rumah Keluarga Sari",
    "clientName": "Ibu Sari",
    "location": "Bandung",
    "createdAt": "2026-11-22T09:00:00.000Z",
    "updatedAt": "2026-12-01T16:00:00.000Z",
    "revision": 3,
    "modelVersion": 2,
    "geometryHash": "e8cebc3af41fac6c",
    "budgetTargetRp": 450000000
  },
  "site": {
    "landWidthM": 8,
    "landDepthM": 12,
    "landAreaM2": 96,
    "roadDirection": 0,
    "setbackFrontM": 3,
    "kdbLimit": 0.6
  },
  "levels": [
    {
      "index": 0,
      "name": "Lantai 1",
      "elevationM": 0,
      "heightM": 3.2,
      "slabThicknessM": 0.14,
      "footprint": [{ "x": 0, "z": 0 }, { "x": 6.5, "z": 0 }, { "x": 6.5, "z": 5.4 }, { "x": 0, "z": 5.4 }]
    }
  ],
  "rooms": [
    {
      "id": "r-0-tamu",
      "name": "Ruang Tamu",
      "fungsi": "ruang_tamu",
      "level": 0,
      "polygon": [{ "x": 0, "z": 1.2 }, { "x": 3.2, "z": 1.2 }, { "x": 3.2, "z": 4.2 }, { "x": 0, "z": 4.2 }],
      "wet": false,
      "zone": "depan",
      "floorMaterial": "granit",
      "wallColor": "#F5F2EB",
      "locked": false
    }
  ],
  "archWalls": [
    {
      "id": "w-ext-0-1",
      "level": 0,
      "start": { "x": 0, "z": 0 },
      "end": { "x": 6.5, "z": 0 },
      "thicknessM": 0.15,
      "heightM": 3.2,
      "interior": false,
      "color": "#F4F1EA",
      "material": "plester_cat",
      "custom": false
    }
  ],
  "openings": [
    {
      "id": "op-0-1",
      "level": 0,
      "wallId": "w-ext-0-1",
      "kind": "pintu",
      "t": 0.35,
      "widthM": 0.9,
      "heightM": 2.1,
      "sillM": 0,
      "swing": "left",
      "frameColor": "#3A2E26",
      "roomIds": ["r-0-teras"],
      "toExterior": true,
      "isEntry": true
    }
  ],
  "stairs": [
    {
      "id": "stair-1",
      "fromLevel": 0,
      "toLevel": 1,
      "shape": "L",
      "xM": 4.8,
      "zM": 3.2,
      "widthM": 1.0,
      "lengthM": 2.8,
      "rotationDeg": 0
    }
  ],
  "columns": [],
  "roof": {
    "type": "perisai",
    "pitchDeg": 30,
    "overhangM": 0.6,
    "material": "genteng_beton",
    "color": "#5A463C"
  },
  "materials": {
    "paletteId": "putih-kayu",
    "exteriorWall": "plester_cat",
    "exteriorWallColor": "#F5F1E8",
    "interiorWallColor": "#FAF8F5",
    "defaultFloor": "granit",
    "wetFloor": "keramik",
    "roofMaterial": "genteng_beton",
    "roofColor": "#4A4E4B",
    "frameColor": "#3A2E26",
    "accentColor": "#A9754F"
  },
  "facade": {
    "style": "minimalis",
    "cantilever": 0.8,
    "splitLevel": false,
    "roofType": "perisai",
    "roofPitch": 30,
    "overhang": 0.6,
    "canopy": true,
    "windows": "standar",
    "louvre": false,
    "columns": 0,
    "secondarySkin": false,
    "balcony": true,
    "carport": "terbuka",
    "fence": true,
    "accentWall": false,
    "planter": false,
    "frontStairs": true,
    "palette": "putih-kayu"
  },
  "furniture": [
    {
      "id": "furn-r-0-tamu-1",
      "level": 0,
      "roomId": "r-0-tamu",
      "kind": "sofa_3",
      "label": "Sofa 3 Dudukan",
      "xM": 1.6,
      "yM": 0,
      "zM": 2.1,
      "wM": 1.8,
      "hM": 0.82,
      "dM": 0.85,
      "rotationDeg": 0,
      "color": "#62736D"
    }
  ],
  "spec": {
    "finishing": "standar",
    "foundation": "batu_kali",
    "soil": "sedang",
    "ceilingHeightM": 3.0,
    "electricalPoints": 10,
    "waterPoints": 5,
    "carport": true,
    "specGroups": { "struktur": "menengah", "dinding": "standar" }
  },
  "rabSnapshot": {
    "totalRp": 325000000,
    "rapRp": 270000000,
    "directRp": 240000000,
    "perM2Rp": 4629630,
    "marginRp": 55000000,
    "packages": { "struktur": 90000000, "dinding": 48000000 },
    "keyVolumes": { "wallM2": 182.4, "floorM2": 70.2, "roofM2": 68.5, "doors": 7, "windows": 9 },
    "warnings": [],
    "computedAt": "2026-12-01T16:00:00.000Z"
  }
}
```

> **Catatan kompatibilitas skema:** Di `3d-intero-app/src/architecture/contract.ts:226-267`, saat ini dipakai `version: 1` dan `archWalls` (bukan `walls`, agar tidak bentrok dengan `ProjectData.walls` milik mode kitchen). Pada spike Fase 4 (`modul-rab-arena/src/integration/houseScene.ts`), `schemaVersion: 'HouseSceneV1'`, `materials` top-level, serta `meta.modelVersion` & `meta.geometryHash` ditambahkan secara aditif sementara seluruh properti wajib `contract.ts` (`app`, `kind`, `version`, `archWalls`, `levels`, `rooms`, `openings`, `stairs`, `columns`, `roof`, `facade`, `furniture`, `spec`) dipertahankan 100% kompatibel.

### 2.3 Tabel Pemetaan Field (`BuildingModel` → `HouseSceneV1` → Dukungan Editor Intero)

| Sumber (`modul-rab-arena/src/data/types.ts`) | Target `HouseSceneV1` (`contract.ts`) | Status di Editor Intero (`3d-intero-app`) | Catatan Teknis |
| :--- | :--- | :--- | :--- |
| `Project.id`, `BuildingModel.id`, `name`, `location`, `created`, `updated` | `meta.projectId`, `meta.rabProjectId`, `meta.projectName`, `meta.location`, `createdAt`, `updatedAt` | **Sudah Didukung** | Tambahan aditif `schemaVersion: "HouseSceneV1"`, `meta.modelVersion`, `meta.geometryHash`. |
| `BuildingModel.landArea`, `roadDirection` | `site.landWidthM`, `site.landDepthM`, `site.landAreaM2`, `site.roadDirection` | **Sebagian** | `site` dirender sebagai rumput + jalan depan (`meshes.ts:595-611`), namun `roadDirection` (90/180/270) & `landAreaM2` belum memutar orientasi jalan di 3D. |
| `BuildingModel.levels[]` (`index`, `height`, `footprint.points`) | `levels[]` (`index`, `name`, `elevationM`, `heightM`, `slabThicknessM`, `footprint` `{x,z}`) | **Sudah Didukung** | `elevationM` diturunkan dari kumulatif `height` level sebelumnya; `slabThicknessM` default `0.14`. |
| `BuildingModel.rooms[]` (`id`, `name`, `fungsi`, `level`, `polygon`, `wet`, `zone`, `locked`) | `rooms[]` (`polygon` `{x,z}`, `floorMaterial`, `wallColor`) | **Sudah Didukung** | Seluruh 14 enum `RoomFunction` identik di `types.ts:27-29` dan `contract.ts:5-20`. |
| *Diturunkan dari `levels` + `rooms`* (`derived.ts:76-117`) | `archWalls[]` (`start`, `end`, `thicknessM`, `heightM`, `interior`, `material`, `color`, `custom`) | **Sudah Didukung** | `deriveWallsFromRooms()` (`geometry.ts:104-227`) sudah ada; tebal default luar `0.15m`, dalam `0.12m`. |
| `BuildingModel.openings[]` (`type`, `wallSegment`, `width`, `height`, `swing`, `roomIds`, `toExterior`, `isEntry`) | `openings[]` (`wallId`, `kind`, `t`, `widthM`, `heightM`, `sillM`, `swing`, `roomIds`) | **Sebagian** | Pemetaan `wallSegment` → `(wallId, t)` dilakukan di `houseScene.ts`; `toExterior` & `isEntry` disarankan masuk ke `archOpeningSchema` Intero di M2. |
| `BuildingModel.doors`, `windows` (proyek lama tanpa `openings[]`) | Fallback ke `openings[]` hasil sintesis per dinding | **Sebagian** | Jika `model.openings` kosong, `exportHouseScene` membangkitkan `openings` otomatis agar jumlah pintu/jendela konsisten. |
| `BuildingModel.furniture[]` (`kind`, `x`, `y`, `w`, `d`, `rotation`, `roomId`) | `furniture[]` (`kind`, `xM`, `yM`, `zM`, `wM`, `hM`, `dM`, `rotationDeg`) | **Sebagian** | Konversi origin pojok → pusat + tabel alias `kind` (`sofa`→`sofa_3`, `lemari`→`lemari_pakaian`, `meja_makan`→`meja_makan_4`, `kulkas`→`kulkas_2p`, `wastafel`→`wastafel_km`, `shower`→`shower_screen`, `mobil`→`mobil_mpv`, `pohon`→`pohon_tropis`, `tanaman`→`tanaman_pot`, `kasur_king`→`kasur_queen`, `bak_mandi`→`shower_screen`, `kursi`→`meja_kerja`). `kasur_king`, `bak_mandi`, `kursi` belum ada sebagai enum mandiri di `ARCH_FURNITURE_KINDS`. |
| `Room` ber-`fungsi: "tangga"` (multi-lantai) | `stairs[]` (`fromLevel`, `toLevel`, `shape`, `xM`, `zM`, `widthM`, `lengthM`, `rotationDeg`) | **Sebagian** | `meshes.ts:360-391,620-631` butuh `stairs[]` untuk melubangi slab & merender tangga. `houseScene.ts` mengekstrak posisi dari `Room` tangga. |
| `BuildingModel.roof` (`type`, `pitch`, `overhang`) | `roof` (`type`, `pitchDeg`, `overhangM`, `material`, `color`) | **Sudah Didukung** | Keempat tipe (`pelana`, `perisai`, `limasan`, `datar`) dirender di `meshes.ts:393-471` (catatan: atap menggunakan bbox footprint, belum poligon L/U sejati). |
| `Project.facade` (`FacadeSpec`, 18 properti) | `facade` (`archFacadeSchema`, 18 properti) | **Sebagian** | Skema 100% cocok (`contract.ts:167-186`), namun `meshes.ts:473-527` baru merender 5 elemen (`canopy`, `columns`, `balcony`, `secondarySkin`, `fence`). `cantilever`, `splitLevel`, `louvre`, `planter`, `accentWall`, `frontStairs`, `carport` struktur, `palette` wall/trim **Belum Didukung** visualnya. |
| `BuildingModel.finishing`, `foundation`, `soil`, `ceilingHeight`, `electricalPoints`, `waterPoints`, `Project.spec` | `spec` (`finishing`, `foundation`, `soil`, `ceilingHeightM`, `electricalPoints`, `waterPoints`, `specGroups`) | **Sebagian** | `finishing`, `foundation`, `soil`, `specGroups` ada di `contract.ts:259-264`, tetapi editor 3D baru memakai `finishing` di Inspector (`ArchInspectorPanel.tsx:445-463`). |
| *Belum ada objek terpusat di Fase 1* | `materials` (`paletteId`, `exteriorWall`, `defaultFloor`, `roofMaterial`, warna) | **Tambahan Aditif** | Dikirim dari `houseScene.ts` untuk konsistensi palet fasad ↔ material ruang/dinding. |
| `Project.boqOverrides`, `priceSnapshot`, `ratesLocked`, `Catalog` | **Tidak dikirim** ke `HouseSceneV1` (hanya `rabSnapshot` opsional read-only) | **Sudah Didukung** | Editor 3D tidak boleh memegang/mengubah harga AHSP; hanya menerima ringkasan `rabSnapshot` bila tersedia (`RabLiveHud.tsx:12-224`). |

---

## 3. Evaluasi & Keputusan Transport

### 3.1 Pengukuran Nyata Ukuran Payload (3 Proyek RAB)

Pengukuran dilakukan langsung menggunakan `lz-string` (`compressToEncodedURIComponent`, library yang sama pada `intero3dService.ts:3` dan `3d-intero-app/src/architecture/bridgeRuntime.ts:2`) terhadap 3 model `BuildingModel` yang dikonversi ke JSON `HouseSceneV1` lengkap (termasuk `levels`, `rooms`, `archWalls`, `openings`, `stairs`, `roof`, `facade`, `furniture`, `spec`, dan `rabSnapshot`):

| Proyek Sampel | Spesifikasi | Elemen (`L/R/W/O/F`)* | JSON Compact (chars) | JSON Pretty (chars) | `lz-string` Full (chars) | Panjang URL `#arch=...` | `lz-string` Tanpa Furnitur | `lz-string` Minimal (tanpa `archWalls` & `furniture`) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`proj-sampel-45`** | 45 m², 1 Lt, Yogyakarta | 1 / 8 / 16 / 11 / 8 | **9.917** | 17.271 | **5.748** | **5.775** | 4.967 | 3.823 |
| **`proj-sampel-70`** | 70.2 m², 2 Lt, Bandung | 2 / 11 / 22 / 18 / 17 | **14.951** | 26.068 | **7.745** | **7.772** | 6.338 | 4.938 |
| **`proj-120-2lt`** | 120.6 m², 2 Lt, Jakarta | 2 / 16 / 35 / 24 / 22 | **20.346** | 35.799 | **9.570** | **9.597** | 7.710 | 5.761 |

*\*Keterangan kolom Elemen: Levels / Rooms / ArchWalls / Openings / Furniture.*

**Perbandingan dengan batas URL Browser & Server:**
- **Batas URL / Hash Browser:** Chrome ~2 MB, Firefox ~65.536 char, Safari ~80.000 char, tetapi batas aman lintas browser/WebView/share-sheet/CDN/Edge adalah **~2.048 – 8.192 karakter** (dan batas header HTTP query string Nginx/Vercel/Cloudflare umumnya **8 KB – 16 KB**).
- Proyek **`proj-sampel-70` (7.772 char)** sudah mendekati batas 8 KB, dan **`proj-120-2lt` (9.597 char)** **sudah melampaui batas aman 8 KB**! Untuk rumah 200–300 m² 3 lantai + banyak bukaan/furnitur/interior kitchen (`interiorData`), payload `lz-string` dapat menembus **18.000–35.000+ karakter**, sehingga rawan terpotong atau gagal dibuka di mobile WebView / aplikasi perpesanan.

### 3.2 Perbandingan 4 Opsi Transport

| Kriteria | 1. URL `#arch=<lz-string>` | 2. Unduh/Unggah `<slug>.froyek3d.json` | 3. `postMessage` Antar-Jendela | 4. Supabase Storage Signed URL (atau Share API DB) |
| :--- | :--- | :--- | :--- | :--- |
| **Kapasitas Payload** | Terbatas (~8 KB aman; `120m²` sudah **9.597 char**) | Tak terbatas (MB) | Praktis tak terbatas (MB via structured clone) | Tak terbatas (MB) |
| **Sinkronisasi Real-Time / Round-Trip** | Tidak bisa (satu arah saat buka saja) | Manual (ekspor → impor ulang file) | **Ya, latensi < 50 ms** (live RAB HUD & Save) | Semi real-time (upload versi baru + webhook/polling) |
| **Persistensi Lintas Refresh Tab** | Ya (di URL fragment) | Lokal di disk pengguna | **Tidak** (hilang jika tab di-refresh tanpa storage) | **Ya** (berlaku selama TTL / tersimpan di bucket/DB) |
| **Keamanan & Privasi** | Rendah (denah & nama klien masuk browser history) | Tinggi (file lokal) | Tinggi (jika `origin` allowlist + `sessionNonce` divalidasi) | Tinggi (private bucket + Signed URL berumur pendek / RLS) |
| **Kompleksitas Implementasi** | Sangat rendah (sudah ada di `App.tsx:44`) | Sangat rendah (**sudah didukung langsung `3d-intero-app` lewat menu File / `bridgeRuntime.ts:52-62` & `TopToolbar.tsx:81-97,117`**) | Sedang (sudah ada kerangkanya di `bridgeRuntime.ts`) | Sedang (perlu bucket `3d-scenes` + Edge Function sign) |

### 3.3 Keputusan Transport Final (M1 dan Hibrid M2–M3)

1. **Keputusan Transport M1 (FINAL): Unduh file `<slug>.froyek3d.json`**
   - **Alasan:** Format `<slug>.froyek3d.json` **sudah didukung langsung** oleh `3d-intero-app` lewat menu File (`src/architecture/bridgeRuntime.ts:52-62` & `src/components/editor/TopToolbar.tsx:81-97,117`), tidak memerlukan perubahan lintas repo pada M1, aman untuk proyek besar tanpa batas ukuran URL, dan menjaga privasi data klien.
   - **Opsi URL `#arch=<lz>` DITOLAK untuk M1** karena proyek `120 m²` 2 lantai menghasilkan **9.597 karakter** (`> batas aman 8 KB`), sehingga tidak skalabel untuk rumah tipe menengah–besar.
2. **Transport Primer M3 untuk Live Studio & Round-Trip:** **`postMessage` antar-jendela** (popup tanpa `'noopener'` atau iframe tersemat `?embed=1`, **wajib** dengan validasi `event.origin` allowlist dan `sessionNonce`). Dipakai untuk mengirim `FROYEK_3D_INIT`, pembaruan live `FROYEK_3D_SCENE_PATCH` (debounced 180–300 ms → `FROYEK_3D_RAB_SNAPSHOT`), dan commit `FROYEK_3D_SAVE`.
3. **Transport Handoff & Pemulihan Refresh (Skala Besar, M2–M3):** **Supabase Storage Signed URL (atau Short-Lived Scene Artifact ID)** sebagai parameter ringan di URL (mis. `?handoff=<one_time_code>` yang ditukar ke Signed URL via backend). Menjamin proyek 120–300 m² 3 lantai tetap bisa dibuka di tab baru meski `window.opener` hilang atau pengguna menekan Refresh.

---

## 4. Arsitektur Round-Trip (Editor 3D → RAB)

Prinsip utama: **Editor 3D mengelola geometri & tampilan arsitektur; Mesin RAB `modul-rab-arena` tetap menjadi satu-satunya sumber kebenaran hitungan volume & harga AHSP.**

### 4.1 Klasifikasi Perubahan: Struktural (Ubah Volume RAB) vs Visual/Dekoratif

| Kategori | Perubahan di Editor 3D (`HouseSceneV1`) | Dampak ke `BuildingModel` / RAB | Alasan Teknis |
| :--- | :--- | :--- | :--- |
| **Struktural (Ubah Volume RAB)** | Perubahan `levels[]` (tambah/hapus lantai, ubah `heightM`, ubah poligon `footprint`) | **Hitung ulang RAB penuh.** Memperbarui `floors`, `levels`, `area`, `ceilingHeight` | Mengubah `luas_lantai`, `keliling_luar`, `luas_atap`, `panjang_pondasi`, `dalam_galian`, serta aturan struktur minimum (`STRUCTURE_RULES` di `spec.ts:69-89`). |
| **Struktural (Ubah Volume RAB)** | Tambah/hapus/geser/resize `rooms[]` dan `archWalls[]` | **Hitung ulang RAB penuh.** Memperbarui `rooms[]`, `area`, `bedrooms`, `bathrooms` | Mengubah `panjang_dinding_dalam`, `luas_dinding_bersih`, `luas_basah`, `keliling_basah`, `luas_dasar`. |
| **Struktural (Ubah Volume RAB)** | Tambah/hapus/ubah dimensi `openings[]` (`kind`, `widthM`, `heightM`) | **Hitung ulang RAB penuh.** Memperbarui `openings[]`, `doors`, `windows` | Mengubah `luas_bukaan` (`netWallArea = wallOuterArea + wallInnerArea - openingArea`), `jumlah_pintu`, dan `jumlah_jendela` (`derived.ts:120-127,151`). |
| **Struktural (Ubah Volume RAB)** | Perubahan `roof` (`type`, `pitchDeg`, `overhangM`) | **Hitung ulang RAB.** Memperbarui `model.roof` | Mengubah `luas_atap`, `keliling_atap`, `slopeFactor`, dan aturan struktur atap berat (`derived.ts:128-134,155`). |
| **Struktural (Ubah Volume RAB)** | Perubahan elemen biaya pada `facade` (`canopy`, `balcony`, `secondarySkin`, `columns`, `fence`, `carport`, `louvre`, `accentWall`, `planter`, `frontStairs`) atau `spec.finishing` / `foundation` / `soil` | **Hitung ulang RAB.** Memperbarui `Project.facade` / `BuildingModel.finishing` / `spec` | Elemen fasad masuk langsung ke `facadeCostElements()` (`spec.ts:214-227`) dan item pekerjaan paket `tampak` (`rab.ts:141-149`). |
| **Visual / Dekoratif (TIDAK Ubah Volume RAB)** | Perubahan `furniture[]` (posisi, rotasi, tambah/hapus furnitur, mobil, tanaman, pohon) | **Simpan ke `model.furniture` saja; RAB tidak dihitung ulang.** | `BuildingModel.furniture` didefinisikan murni untuk visualisasi (`types.ts:100`) dan tidak pernah dibaca `deriveGeometry()`. |
| **Visual / Dekoratif (TIDAK Ubah Volume RAB)** | Perubahan warna cat/aksen (`wallColor`, `archWalls[].color`, `frameColor`, `roof.color`, `facade.palette`, `floorMaterial` bila tidak mengubah `SpecLevel`) | **Simpan preferensi visual di metadata 3D; RAB tetap.** | Warna/tekstur tidak mengubah koefisien AHSP maupun harga material di `engine/rab.ts`. |
| **Visual / Dekoratif (TIDAK Ubah Volume RAB)** | State kamera, `roofMode` (`solid`/`xray`/`hidden`), `sectionCut`, `activeLevel`, `openArchIds` | **Tidak dikirim / diabaikan pada patch RAB.** | Murni state tampilan viewport (`UIState`). |

### 4.2 Deteksi Versi, `geometryHash`, Validasi, & Hitung Ulang Deterministik

1. **Komputasi `geometryHash` Kanonik (`modul-rab-arena/src/integration/houseScene.ts`):**
   - Dihitung secara deterministik atas serialisasi JSON terurut kunci (*canonical key-sorted JSON*) dari elemen geometri struktural (`levels`, `rooms`, `openings`), tanpa menyertakan `furniture` maupun atribut warna/material dekoratif (`wallColor`, `floorMaterial`, `frameColor`).
   - Jika `incoming.meta.geometryHash === currentModel.geometryHash`, mesin RAB **melewati `computeRab()`** dan hanya memperbarui `model.furniture` + warna/metadata visual!
2. **Optimistic Concurrency (`modelVersion`):**
   - `BuildingModel` di Froyek menyimpan `modelVersion` (integer monotonik) dan `baseModelVersion` dikirim dalam `HouseSceneV1.meta.modelVersion`.
   - Saat `FROYEK_3D_SAVE` tiba, host memeriksa apakah `project.modelVersion === incoming.meta.modelVersion`. Jika sudah berubah di tab lain, tampilkan dialog resolusi konflik (Terapkan versi 3D / Muat ulang versi RAB terbaru / Simpan sebagai skenario baru via `ScenarioVersion`).
3. **Validasi Sebelum Commit ke RAB:**
   - Parse ketat via `houseSceneV1Schema.safeParse()`.
   - Validasi integritas geometri memakai `validateLayout()` (`modul-rab-arena/src/geometry/validate.ts`): cek luas tiap ruang >= `minArea`, poligon tidak self-intersect, `floors <= 3`, dan aturan struktur minimum `resolveSpec(model, spec)` (`spec.ts:110-130`) tetap ditegakkan (mis. rumah berubah dari 1 lantai → 2 lantai otomatis menaikkan `spec.struktur` ke minimal `menengah`).
4. **Hitung Ulang Deterministik Tanpa Merusak Data Harga / AHSP:**
   - Adapter mengonversi `HouseSceneV1 → Partial<BuildingModel>` (**hanya** menimpa field geometri, `roof`, `finishing`, `openings`, `furniture`, `facade`).
   - Seluruh data komersial dan AHSP proyek dipertahankan utuh dari state `Project` (`types.ts:415-429`): `ratesLocked`, `priceSnapshot`, `boqOverrides` (volume/harga manual per `boq-${workItemId}`), `extraItems`, `spec` (kecuali dinaikkan oleh `resolveSpec`), `calibration`, `ppnEnabled`, serta `Catalog` AHSP terverifikasi.
   - `computeRab()` dipanggil dengan `iterations: 200` untuk preview `FROYEK_3D_RAB_SNAPSHOT` saat `FROYEK_3D_SCENE_PATCH` masuk, dan `iterations: 2000` (`CONFIG.monteCarloIterations`) saat `FROYEK_3D_SAVE`.

---

## 5. Auth & Akses Super Admin (Zero Token Leak di URL)

### 5.1 Masalah Eksisting
- Saat ini di Froyek, gerbang akses fitur 3D Intero hanya dicek di UI klien (`EstimationDetailHeaderCard.tsx:122`, `EstimatorForm.tsx:95`) via `isSuperAdminHanif(user?.email, platformRole)` (`estimatorLaunchPromo.ts:22-31`), sementara `adminService.ts:63-72` memverifikasi `profiles.role === 'admin'` dari database Supabase.
- Di sisi `intero/3d-intero-app`, akun memakai tabel `kitchen_users` dan JWT terpisah (`api/_lib/kitchenAuth.ts:48-79`). Tidak ada trust bridge dengan sesi Supabase Froyek.
- **Aturan keamanan mutlak:** JWT akses Supabase (`access_token` / `refresh_token`) **TIDAK BOLEH** ditempel pada query string (`?token=...`) maupun hash URL lintas-origin karena dapat bocor ke log proxy/CDN, header `Referer`, browser history, dan ekstensi browser.

### 5.2 Arsitektur Handoff Aman (Rekomendasi Utama + Alternatif Domain Bersama)

#### Opsi A (Utama, Lintas Domain `app.froyek.com` ↔ `3d.intero.id` / `3d.froyek.com`): **One-Time Opaque Handoff Code**
1. **Inisiasi di Froyek (Authenticated Edge Function):**
   - Super Admin klik **"Buka Studio 3D"**. Klien Froyek memanggil Edge Function Supabase `POST /functions/v1/create-3d-handoff` dengan `Authorization: Bearer <supabase_jwt>` di HTTP header (bukan URL).
   - Edge Function memverifikasi JWT + mengecek `profiles.role === 'admin'` di database, lalu:
     - Mengunggah/mengaitkan snapshot awal `HouseSceneV1` ke private bucket `3d-scenes` (atau tabel `bridge_3d_sessions`).
     - Membuat `handoffCode` acak 256-bit (`crypto.randomBytes(32).toString('base64url')`), menyimpannya dalam bentuk **SHA-256 hash** dengan **TTL 60 detik** & `used_at = null`.
     - Mengembalikan `{ handoffCode, sessionNonce }`.
2. **Navigasi Bersih:**
   - Froyek membuka `https://3d.froyek.com/?handoff=<handoffCode>` (atau `https://3d.intero.id/?handoff=<handoffCode>`). URL hanya berisi kode acak sekali pakai yang mati dalam 60 detik, **bukan JWT**.
3. **Pertukaran Kode di Backend Intero (Server-to-Server):**
   - `3d-intero-app` langsung menghapus `?handoff=` dari address bar (`history.replaceState`) saat boot, lalu memanggil `POST /api/3d/auth/exchange-handoff` dengan `{ handoffCode }`.
   - Server Intero memanggil endpoint verifikasi internal Froyek (memakai *shared server-to-server secret* atau Supabase service check), menandai `used_at = now()` secara atomik (*single-use*), lalu menerima profil Super Admin + Signed URL `HouseSceneV1`.
   - Server Intero menerbitkan cookie sesi **HttpOnly, Secure, SameSite=Lax** (berumur pendek, mis. 4 jam, dengan klaim `role: 'superadmin_froyek'`) khusus untuk sesi editor 3D tersebut.

#### Opsi B (Tambahan jika `app.froyek.com` dan `3d.froyek.com` satu induk domain): **Shared Parent Cookie + Same-Site Session**
- Jika Studio 3D di-host pada subdomain `3d.froyek.com` di bawah `*.froyek.com`, autentikasi dapat mengandalkan sesi/cookie ber-domain `Domain=.froyek.com; HttpOnly; Secure; SameSite=Lax` yang diterbitkan oleh API gateway Froyek, sehingga Super Admin yang sudah login di `app.froyek.com` langsung terautentikasi di `3d.froyek.com` tanpa login ulang.
- **Catatan:** Token Supabase JS default disimpan di `localStorage` per-origin (tidak terbaca lintas subdomain `app.froyek.com` → `3d.froyek.com`), sehingga tetap memerlukan cookie domain `.froyek.com` atau Opsi A (*One-Time Handoff Code*) agar benar-benar *zero double-login* sekaligus kompatibel untuk `3d.intero.id`.

#### Pengamanan Mode Embed / Popup (`postMessage`)
- Hapus `'noopener'` pada `Intero3DLaunchModal.tsx:66` khusus saat mode terhubung Froyek agar `window.opener` tersedia, atau gunakan `<iframe src="https://3d.froyek.com/?embed=1&handoff=...">`.
- Semua pertukaran `FROYEK_3D_*` di `bridgeRuntime.ts:24,27,97` dan `App.tsx:113` wajib memeriksa `e.origin` terhadap *allowlist* eksplisit (`https://app.froyek.com`, `https://froyek.com`, `https://3d.froyek.com`, `https://3d.intero.id`, dan `http://localhost:*` hanya di dev) serta mencocokkan `sessionNonce`.

---

## 6. Tahapan Rilis (M1, M2, M3)

### M1 — Ekspor Satu Arah `HouseSceneV1` dari Froyek RAB (Repo `monefyi`)
- **Lingkup Pekerjaan:**
  - Modul `modul-rab-arena/src/integration/houseScene.ts`: fungsi murni `exportHouseScene(project: Project): HouseSceneV1` lengkap dengan pemetaan `levels`, `rooms`, `archWalls`, `openings` → `(wallId, t)`, `furniture` (konversi pojok → pusat & alias aman ke `ARCH_FURNITURE_KINDS`), `stairs`, `roof`, `facade`, `materials`, `site`, `spec`, `schemaVersion: "HouseSceneV1"`, `meta.modelVersion`, `meta.geometryHash`, serta validasi `houseSceneV1Schema`.
  - Tombol **"Buka di Editor 3D"** pada `modul-rab-arena/src/ui/screens/RabDetail.tsx` yang **hanya tampil** saat `import.meta.env.VITE_RAB_3D_BRIDGE === "true"` (default mati) untuk mengunduh `<slug>.froyek3d.json`.
- **Kriteria Selesai Terukur:**
  - Unit test (`houseScene.test.ts`, `houseSceneBridge.test.tsx`) memverifikasi `houseSceneV1Schema.safeParse()` lulus 100% untuk `SEED_PROJECTS[0]`, `SEED_PROJECTS[1]`, dan model uji `120 m² 2 lantai`.
  - `geometryHash` deterministik, berubah saat geometri berubah, dan stabil saat hanya furnitur/warna berubah.
  - Tombol tersembunyi saat flag mati (`0` diff piksel non-target) dan memicu unduhan `.froyek3d.json` valid saat flag aktif.
- **Estimasi Usaha:** **3 – 5 hari kerja** (1 engineer frontend/full-stack; spike M1 selesai di Fase 4).

### M2 — Editor Intero Membaca & Menampilkan `HouseSceneV1` Secara Penuh (Repo `intero`)
- **Lingkup Pekerjaan:**
  - Pastikan pipeline build produksi memakai `3d-intero-app` (`build:3d`), bukan `3D Intero` (`build:3d-cloud`).
  - Perbarui `3d-intero-app/src/architecture/contract.ts`: tambahkan `schemaVersion: "HouseSceneV1"`, `modelVersion`, `geometryHash`, `materials`, serta `toExterior`/`isEntry` di `archOpeningSchema`.
  - Perbarui `3d-intero-app/src/lib/persistence.ts` (`openInteroDocument` & `normalizeProjectData`) agar tombol **File → Buka (.intero / .froyek3d.json)** otomatis mendeteksi `schemaVersion === 'HouseSceneV1'` dan memanggil `loadHouseScene()`.
  - Tambahkan dukungan konsumsi `?handoff=<code>` di `App.tsx` (tukar ke Signed URL & auto-login Super Admin) dan lengkapi `ARCH_FURNITURE_KINDS` (`kasur_king`, `bak_mandi`, `kursi`) serta render fasad di `meshes.ts` (`carport` struktur, `louvre`, `planter`, `accentWall`, `frontStairs`, `roadDirection`).
  - Perbaiki validasi `event.origin` allowlist & `targetOrigin` eksplisit di `bridgeRuntime.ts:24,27,97` dan `App.tsx:113`.
- **Kriteria Selesai Terukur:**
  - `proj-sampel-45`, `proj-sampel-70`, dan `120 m² 2 lantai` terbuka langsung ke viewport 3D & Denah 2D SVG (`Blueprint2DModal`) dalam `< 1.5 detik` tanpa error konsol maupun error Zod.
  - Uji akses Super Admin dari Froyek ke `3d.froyek.com` / `3d.intero.id` berhasil membuka scene tanpa prompt login dan **0 kemunculan token/JWT** pada URL browser & server access log.
  - Semua file lama `.intero` (kitchen `ProjectData` & `ProjectDoc`) tetap lulus uji regresi `vitest`.
- **Estimasi Usaha:** **5 – 7 hari kerja** (1 engineer 3D/frontend + 1 backend auth handoff).

### M3 — Round-Trip & Sinkronisasi Dua Arah (Repo `monefyi` + `intero`)
- **Lingkup Pekerjaan:**
  - Implementasikan host bridge listener di `monefyi` (`Froyek3DBridgeHost`): tangkap `FROYEK_3D_READY`, kirim `FROYEK_3D_INIT`, terima `FROYEK_3D_SCENE_PATCH` (live preview via `computeRab(..., { iterations: 200 })`) dan balas `FROYEK_3D_RAB_SNAPSHOT` ke `RabLiveHud` di `3d-intero-app`.
  - Implementasikan handler `FROYEK_3D_SAVE`: bandingkan `geometryHash` & `modelVersion`, jalankan `validateLayout()` + `resolveSpec()`, perbarui `BuildingModel` tanpa menyentuh `priceSnapshot` / `boqOverrides` / `ratesLocked`, hitung ulang `computeRab(..., { iterations: 2000 })`, dan simpan ke Supabase `rab_app_state` / `planner_estimations`.
  - Perbarui `api/instant3d/shares/index.ts` & `3d-intero-app/src/lib/share-doc.ts` agar share link juga mendukung payload `HouseSceneV1` (opsional untuk preview klien read-only).
- **Kriteria Selesai Terukur:**
  - Mengubah ukuran ruang, menambah pintu/jendela, atau menambah lantai di Editor 3D memperbarui angka di `RabLiveHud` dalam `< 500 ms` (p95).
  - Menggeser sofa/mobil/tanaman (`furniture`) atau mengubah warna cat tidak mengubah total Rp RAB sama sekali (`delta = Rp 0`, `geometryHash` tetap).
  - Klik **Simpan RAB** di 3D mempertahankan 100% `boqOverrides`, `ratesLocked`, dan `priceSnapshot` pada proyek `monefyi`.
  - Uji E2E Playwright/Vitest mencakup kasus konflik `modelVersion` dan penolakan `postMessage` dari origin asing.
- **Estimasi Usaha:** **6 – 8 hari kerja** (2 engineer lintas repo + QA E2E).

---

## 7. Risiko & Keputusan yang Menunggu Pemilik Produk

### Keputusan yang Menunggu Pemilik Produk

1. **Target build mana yang dipakai produksi `3d.intero.id` (`3d-intero-app` vs `3D Intero`):**
   Menetapkan apakah `3d.intero.id` wajib selalu di-deploy dari `3d-intero-app` (`npm run build:3d`) atau apakah `3D Intero` (`build:3d-cloud`) akan dipensiunkan/digabung, karena `3D Intero` tidak memiliki `HouseSceneV1` maupun `lz-string`.
2. **Sistem auth yang menyatukan Supabase Auth Froyek dengan `kitchen_users` JWT di Intero tanpa membocorkan token di URL:**
   Memilih antara *One-Time Opaque Handoff Code* lintas domain (`3d.intero.id` / `3d.froyek.com` dengan cookie HttpOnly berumur pendek) atau *Shared Parent Cookie* di subdomain `*.froyek.com`, serta kebijakan akses bagi pengguna non-super-admin / klien read-only.
3. **Kapan atribut `'noopener'` pada `Intero3DLaunchModal.tsx:66` dilepas untuk memungkinkan komunikasi `window.opener`:**
   Menentukan jadwal pelepasan `'noopener'` (di M3 saat `postMessage` host siap atau lebih awal khusus sesi terhubung Froyek, termasuk strategi fallback iframe `?embed=1` bila `window.opener` terputus di mobile/PWA).
4. **Perbaikan `postMessage(..., '*')` dan validasi `event.origin` di repo `intero` (`bridgeRuntime.ts`, `App.tsx`):**
   Menyetujui daftar *origin allowlist* produksi (`https://app.froyek.com`, `https://froyek.com`, `https://3d.froyek.com`, `https://3d.intero.id`) untuk menggantikan `targetOrigin: '*'` dan menambahkan pengecekan `event.origin` + `sessionNonce` pada `bridgeRuntime.ts:24,27,97` dan `App.tsx:113`.

### Risiko Teknis Tambahan
1. **Hilangnya `window.opener` pada Mobile/PWA & Cross-Origin Redirect:** Di beberapa browser mobile atau saat tab sempat diarahkan ke halaman login/redirect, `window.opener` menjadi `null` sehingga `postMessage` gagal. Solusi `BroadcastChannel` hanya bekerja pada *same-origin*, sedangkan lintas origin harus ditopang oleh fallback simpan via Backend/Supabase (`handoff` + `save` via API).
2. **Poligon Non-Persegi (Bentuk L / Courtyard / Split):** `buildRoofMesh()` di `3d-intero-app/src/architecture/meshes.ts:396-462` dan `recalcFootprintsFromRooms()` (`geometry.ts:229-261`) saat ini masih mengaproksimasi atap dan recalc footprint memakai *bounding box* persegi panjang, padahal `modul-rab-arena/src/architecture/search.ts:179-316` menghasilkan footprint poligon L (6 titik), Split (8 titik), dan Courtyard U (8 titik).
3. **Dinding Bersama & Bukaan Saat Edit di 3D:** Di `modul-rab-arena`, menggeser dinding dilakukan lewat `resizeRoomWithNeighbors()` (`layout.ts:90-116`) agar ruangan tetap kedap air tanpa celah/tumpang-tindih. Di `3d-intero-app`, `resizeRoomRect()` (`geometry.ts:275-297`) hanya mengubah ukuran 1 ruang tanpa menggeser tetangganya.
4. **Prioritas `interiorData` & `boqOverrides`:** Perlu konfirmasi apakah kabinet dapur di mode rumah cukup berupa `furniture` dekoratif (`kitchen_set_l`) atau disinkronkan ke paket `kitchen` RAB, serta bagaimana kebijakan UI bila `boqOverrides` manual bentrok dengan edit volume dari 3D.

---

## 8. Implementasi Fase 5b: Penyelesaian `E-02`, Kontrak Round-Trip, & Bridge Live `3d.froyek.com`

Implementasi pada cabang `feat/rab-denah-arsitek-3d--f5b` menyelesaikan keterhubungan penuh antara `modul-rab-arena` dan `apps/web`:

1. **Penyelesaian Temuan `E-02` (`derived.ts`, `variables.ts`, `rab.ts`):**
   - Menambahkan perhitungan deterministik `carportArea`, `terraceArea`, dan `enclosedFloorArea` (luas ruang tertutup selain `carport` & `teras`) pada `deriveGeometry()`, serta mengekspor variabel rumus `luas_carport`, `luas_teras`, dan `luas_bangunan_tertutup` ke `formulaVariables()` dan `VARIABLE_NAMES`.
   - Menutup celah hitung ganda pada `prepare()` di `src/engine/rab.ts`:
     - Saat `vars.luas_carport > 0` dan `input.facade.carport === 'terbuka'`, item heuristik `tampak.carport` dilewati karena lantai carport sudah terukur pada denah.
     - Saat `vars.luas_carport > 0` dan `input.facade.carport === 'tertutup'`, volume `tampak_carport` menggunakan `vars.luas_carport` aktual dari poligon denah (menggantikan angka keras `18 m²`).
     - Saat `vars.luas_carport === 0`, fallback heuristik `12 m²` / `18 m²` dipertahankan untuk proyek tanpa ruang `carport` di denah.
2. **Kontrak Round-Trip & Hook Modul (`houseScene.ts`, `houseSceneContract.ts`, `types.ts`, `context.tsx`, `Project.tsx`, `RabDetail.tsx`):**
   - Menambahkan `applyHouseSceneToProject(project, scene)` (konversi balik koordinat pusat furnitur `(xM - wM/2, zM - dM/2)`, rekonstruksi `wallSegment` bukaan dari `(wallId, t)`, penegakan `resolveSpec()`, dan preservasi 100% `boqOverrides`, `ratesLocked`, `priceSnapshot`, serta `extraItems`), `rabResultToSnapshot()`, `projectToHouseScene`, serta `froyekBridgeMessageSchema` (`FROYEK_3D_READY`, `FROYEK_3D_INIT`, `FROYEK_3D_ACK`, `FROYEK_3D_SAVE`, `FROYEK_3D_ERROR`, `FROYEK_3D_SCENE_PATCH`, `FROYEK_3D_RAB_SNAPSHOT`).
   - Menambahkan prop opsional `EstimatorModuleProps.onOpen3dStudio` dan tombol **"Buka di Froyek 3D Studio"** di `Project.tsx` dan `RabDetail.tsx` yang hanya dirender saat `host.onOpen3dStudio` terdefinisi (DOM standalone tetap 100% identik tanpa diff piksel).
3. **Smart Hybrid Transport & Modal Peluncuran (`apps/web/src/services/froyek3dBridge.ts`, `Froyek3DStudioModal.tsx`, `RabPage.tsx`):**
   - `resolveFroyek3dBaseUrl('froyek')` merujuk `VITE_FROYEK_3D_URL` (fallback `https://3d.froyek.com`); target `'intero'` merujuk `VITE_INTERO_3D_DOMAIN` (fallback `https://3d.intero.id`).
   - `isTrustedFroyekOrigin(origin)` menegakkan allowlist ketat (`https://froyek.com`, `https://*.froyek.com`, `https://*.vercel.app`, `http(s)://localhost:*`, `http(s)://127.0.0.1:*`).
   - Transport hibrid cerdas: `#arch=<lz>` disertakan bila panjangnya `<= 7.500` karakter; bila `> 7.500` karakter, `#arch=` dihilangkan dari URL dan `HouseSceneV1` dikirim utuh lewat `FROYEK_3D_INIT` setelah menerima `FROYEK_3D_READY` ber-origin valid dan ber-nonce cocok (**zero JWT/Supabase token di URL**).
   - Pilihan utama membuka tab `3d.froyek.com` tanpa `'noopener'` untuk sinkronisasi 2 arah (`FROYEK_3D_SAVE` langsung memanggil `applyBack(scene)` & menghitung ulang RAB), dilengkapi unduh/impor `.froyek3d.json` serta opsi sekunder eksplisit 1 arah (`noopener,noreferrer`) ke `3d.intero.id`.
