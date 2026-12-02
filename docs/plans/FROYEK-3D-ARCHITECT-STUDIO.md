# Froyek 3D Architect Studio & Live RAB 2-Way Integration

Dokumentasi arsitektur, kontrak data, tool arsitek profesional, AI Co-pilot, protokol sinkronisasi 2 arah (`Froyek <-> Studio 3D <-> Engine RAB`), serta verifikasi lintas repositori.

---

## 1. Gambaran Arsitektur Lintas Repo

1. **Studio 3D Intero (`intero/3d-intero-app`)**:
   - Mempertahankan 100% fitur **Interior & Kabinet Dapur 3D** yang sudah ada (`designDomain = 'interior'`).
   - Menambahkan mode penuh **Rumah & Arsitek 3D (`designDomain = 'architecture'`)** dengan kanonik scene `HouseSceneV1`.
2. **Engine RAB (`monefyi/modul-rab-arena`)**:
   - Menjadi *single source of truth* kalkulasi volume AHSP, harga dasar, RAP, margin, PPN, dan estimasi total Rupiah.
   - AI pada Studio 3D maupun modul RAB **tidak pernah mengarang nominal Rupiah**.
3. **Host Aplikasi Induk (`monefyi/apps/web`)**:
   - Menghubungkan **RAB Proyek** (`RabPage.tsx`) dan **Estimator Penawaran** (`Intero3DLaunchModal.tsx`) ke Studio 3D lewat iframe (`?embed=1`) maupun tab penuh (`BroadcastChannel('froyek-3d-sync')` + `postMessage` + URL hash `#arch=...`).

---

## 2. Kontrak Kanonik `HouseSceneV1`

File kontrak simetris:
- Studio 3D: [contract.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/contract.ts)
- RAB Engine: [houseSceneContract.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/integration/houseSceneContract.ts)

Komponen utama `HouseSceneV1` (`version: 1`, koordinat meter ground `x, z`):
- `meta`: `projectId`, `rabProjectId`, `plannerProjectId`, `estimationId`, `projectName`, `clientName`, `location`, `revision`, `budgetTargetRp`
- `site`: `landWidthM`, `landDepthM`, `roadDirection`, `setbackFrontM`, `kdbLimit`
- `levels[]`: `index`, `name`, `elevationM`, `heightM`, `slabThicknessM`, `footprint[]`
- `rooms[]`: `id`, `name`, `fungsi`, `level`, `polygon[]`, `wet`, `zone`, `floorMaterial`, `wallColor`, `locked`
- `archWalls[]`: dinding eksterior & interior terhubung dengan koordinat `start`, `end`, `thicknessM`, `heightM`, `interior`, `material`
- `openings[]`: `pintu`, `pintu_ganda`, `pintu_geser`, `jendela`, `jendela_panjang`, `kaca_mati`, `bouvenlight` beserta posisi wall `t`, `widthM`, `heightM`, `sillM`, `swing`
- `stairs[]`, `columns[]`, `roof` (`pelana | perisai | limasan | datar`), `facade`, `furniture[]`, `spec`, `rabSnapshot`

---

## 3. Protokol Sinkronisasi 2 Arah Real-Time

Implementasi runtime:
- Studio 3D Client: [bridgeRuntime.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/bridgeRuntime.ts)
- Froyek Host: [froyek3dBridge.ts](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/froyek3dBridge.ts)
- Host Modal: [Froyek3DStudioModal.tsx](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/components/studio3d/Froyek3DStudioModal.tsx)

Urutan pesan (`postMessage` + `BroadcastChannel('froyek-3d-sync')`):
1. `FROYEK_3D_READY` (`Studio -> Host`): menandakan Studio siap menerima scene (`supportsArchitecture: true`).
2. `FROYEK_3D_INIT` (`Host -> Studio`): mengirim `sessionNonce`, `readOnly`, dan `scene: HouseSceneV1`.
3. `FROYEK_3D_SCENE_PATCH` (`Studio -> Host`, debounce ~180 ms tiap edit 3D): mengirim `revision` & `scene` terbaru -> host menjalankan `applyHouseSceneToProject` + `computeRab`.
4. `FROYEK_3D_RAB_SNAPSHOT` (`Host -> Studio`): mengembalikan `totalRp`, `rapRp`, `perM2Rp`, `marginRp`, `packages`, `keyVolumes`, dan `warnings` ke HUD live [RabLiveHud.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/architecture/RabLiveHud.tsx).
5. `FROYEK_3D_SAVE` (`Studio -> Host`): menyimpan perubahan 3D ke proyek RAB (`rab_project`), membuat draft penawaran Estimator (`estimator_quotation`), atau keduanya (`both`).

Fallback offline / standalone: ekspor & impor file `.froyek3d.json` tersedia langsung di Studio 3D (`TopToolbar.tsx` / `RabLiveHud.tsx`), `Froyek3DStudioModal.tsx`, dan layar proyek RAB (`Project.tsx`).

---

## 4. Fitur Arsitek Profesional & AI Co-pilot

### Toolset Desain & Gambar Kerja
- **Wizard Rumah 10 Detik**: [HouseWizardModal.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/architecture/HouseWizardModal.tsx) + `generateArchitecturalHouse` ([geometry.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/geometry.ts)).
- **Mode Mudah vs Arsitek Pro**: [ArchLeftToolbar.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/architecture/ArchLeftToolbar.tsx) (`Pilih`, `Gambar Ruang`, `Gambar Dinding`, `Pasang Pintu`, `Pasang Jendela`, `Geser`, `Meteran Ukur`, `Cat/Material`, `Furnitur Otomatis`) + **Precision Input HUD** kanan bawah di [Viewport.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/editor/Viewport.tsx) (ketik `4.2` atau `3.5x4` lalu `Enter`).
- **Multi-Lantai, Tangga, Atap Dollhouse, Section Cut**: [ArchStudioBar.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/architecture/ArchStudioBar.tsx) & [SceneController.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/three/SceneController.ts) (`localClippingEnabled = true`, potongan aktif pada sumbu `Y/X/Z`).
- **3D PBR Real-Time & Bukaan Nyata**: [meshes.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/meshes.ts) membangun segmen dinding terpotong di sekitar pintu/jendela, daun pintu animasi buka/tutup (double-click), dan 17 tipe furnitur prosedural.
- **Gambar Kerja 2D & Ekspor 3D**:
  - Denah 2D SVG berskala + cetak PDF ([Blueprint2DModal.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/architecture/Blueprint2DModal.tsx), `exportBlueprintSvg`).
  - Ekspor `.glb` (`GLTFExporter`), `.obj` (`OBJExporter`), `.png`/`.jpg`, dan `.froyek3d.json`.

### AI Co-pilot Arsitek (Teks + Suara `id-ID` + Konteks Klik 3D)
- Engine perintah tervalidasi: [commands.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/commands.ts) & [aiArchitect.ts](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/architecture/aiArchitect.ts).
- Panel Chat + Voice + Diff Preview + Apply/Undo: [AiAssistant.tsx](file:///Users/user/Documents/GitHub/intero/3d-intero-app/src/components/editor/AiAssistant.tsx).
- Contoh perintah yang didukung:
  - *"Buatkan rumah tipe 70 2 lantai gaya tropis atap limasan"*
  - *"Perbesar kamar utama menjadi 4x4.5m"* (atau klik ruangan di 3D -> *"jadikan kamar ini 4x4m"*)
  - *"Tambah lantai 2"* / *"Ubah tinggi plafon 3.4 m"*
  - *"Ubah atap ke limasan dan pasang kanopi"*
  - *"Isi furnitur otomatis untuk seluruh ruangan"*
  - *"Optimalkan desain agar masuk budget 450 juta"*

---

## 5. Hasil Verifikasi Lintas Repositori

Seluruh verifikasi dijalankan ulang setelah perubahan final:

1. **`intero/3d-intero-app`**:
   - `npx vitest run`: **16 file tes, 68 tes lulus** (`architecture-contract`, `architecture-geometry-meshes`, `ai-architect`, serta seluruh 61 tes kabinet/kitchen existing tetap hijau).
   - `npm run build` (`vite build`): **berhasil** menghasilkan `dist/index.html`.
   - `npx tsc --noEmit` (disaring untuk modul arsitek & editor baru/diubah): **0 error**.
2. **`monefyi/modul-rab-arena`**:
   - `npm run typecheck` (`tsc --noEmit`): **0 error**.
   - `npx vitest run src/engine/engine.test.ts src/geometry/geometry.test.ts src/integration/houseSceneContract.test.ts src/ui/auditFixes.test.tsx`: **4 file tes, 64 tes lulus**.
   - `npx vitest run src/engine/upgrade.test.ts --testTimeout=60000`: **1 file tes, 31 tes lulus**.
3. **`monefyi/apps/web`**:
   - `npm run typecheck` (`tsc --noEmit`): **0 error**.
   - `npx vitest run src/services/froyek3dBridge.test.ts src/services/intero3dService.test.ts src/services/rabService.test.ts`: **3 file tes, 13 tes lulus**.
   - `npm run build` (`vite build`): **berhasil** menghasilkan `dist/index.html`.

---

## 6. Menjalankan Secara Lokal & Deploy

- Jalankan Studio 3D (`3d-intero-app`) di port 5173:
  ```bash
  cd /Users/user/Documents/GitHub/intero/3d-intero-app
  npm run dev
  ```
- Jalankan Froyek Web (`apps/web`):
  ```bash
  cd /Users/user/Documents/GitHub/monefyi/apps/web
  npm run dev
  ```
  Opsional: set `VITE_FROYEK_3D_URL` / `VITE_INTERO_3D_DOMAIN` bila domain Studio 3D berbeda dari `https://3d.intero.id` / `https://3d.froyek.com`, atau pilih `localhost:5173 (Dev)` langsung dari dropdown di modal Studio 3D Froyek.

