# Audit Visual Produksi

## Ringkasan dan tanggal audit

Audit Wave 4 pada 27 Desember 2026 meninjau pembentukan grup produksi lokal dan mode rangka. Builder memberi identitas layer pada setiap mesh, dan Viewport memanggil `applyProductionView` saat tab Rangka aktif. Layer Rangka Only dan Rangka + ACP telah diverifikasi melalui tes properti material dan render order; inspeksi screenshot/browser belum dilakukan.

## Temuan

| ID | Temuan | Bukti (file:baris) | Dampak | Perbaikan | Status |
|---|---|---|---|---|---|
| P1 | Mesh batang dan panel produksi perlu metadata layer dan ID seragam. | `src/production/cabinetFrameLocal.ts` pada pembuatan mesh | Pemanggil perlu mengenali rangka, ACP, dan peran panel. | Isi `prodLayer`, `itemId`, `partId`, dan `partRole` dari bagian produksi. | Selesai lokal; tes layer lulus |
| P2 | ACP transparan dapat menutupi rangka jika menulis ke depth buffer. | `src/production/cabinetFrameLocal.ts`, `applyProductionView` | Panel transparan dapat menghalangi batang di belakangnya. | Clone material per mesh, opacity 0.28 dan `depthWrite=false`. | Selesai lokal; tes layer lulus |
| P3 | Urutan render rangka dan ACP perlu deterministik. | `src/production/cabinetFrameLocal.ts`, `applyProductionView` | Hasil transparansi dapat berubah menurut urutan traversal. | Atur rangka ke `renderOrder=1` dan ACP ke `renderOrder=2`. | Selesai lokal; tes layer lulus |
| P4 | Mode tampilan perlu terhubung dari Viewport ke overlay produksi. | `src/components/editor/Viewport.tsx`, `syncFrame` | Mode helper tidak mengubah tampilan tanpa dipanggil dari alur aplikasi. | Terapkan mode sesuai `settings.production.frameView` dan pulihkan material saat grup dibuang. | Selesai lokal; screenshot belum tersedia |

## Perilaku layer yang dituju

| Mode | Rangka (`frame`) | Kulit/panel (`cladding_acp`) |
|---|---|---|
| Rangka Only (`frame_only`) | Terlihat, solid, `renderOrder=1`, `depthWrite=true` | Tersembunyi |
| Rangka + ACP (`frame_acp`) | Terlihat, solid, `renderOrder=1`, `depthWrite=true` | Hanya ACP terlihat, material clone transparan opacity 0.28, `renderOrder=2`, `depthWrite=false` |

Panel produksi biasa menggunakan layer `panel`; ACP menggunakan `cladding_acp`. Kedua layer tersembunyi pada Rangka Only, sementara Rangka + ACP menampilkan panel bermaterial `acp4` saja. Item tersembunyi dan pintu dapat difilter melalui metadata item/peran.

## Matriks kesesuaian per tipe kabinet

| Tipe | Batang 3D vs cutlist | Selisih mm | Panel 3D vs cutlist | Hardware |
|---|---|---|---|---|
| Kabinet lurus | Belum diukur dalam audit ini | Belum diukur | Belum diverifikasi visual | Tidak diaudit |
| Kabinet sudut | Belum diukur dalam audit ini | Belum diukur | Belum diverifikasi visual | Tidak diaudit |
| Kabinet tall | Belum diukur dalam audit ini | Belum diukur | Belum diverifikasi visual | Tidak diaudit |

## Bukti visual

Screenshot atau inspeksi render nyata belum tersedia. Bukti otomatis lokal: `tests/cabinet-frame.test.ts` lulus 6/6, mencakup visibilitas layer, opacity, `depthWrite`, urutan render, dan pemulihan material/visibilitas. Typecheck Studio dan build lulus; hasil build memuat warning Rollup chunking dan chunk besar.

## Sisa risiko

- Geometri belum dicocokkan dengan cutlist melalui inspeksi visual.
- Screenshot Rangka Only / Rangka + ACP dan pemeriksaan kamera produksi belum tersedia.
