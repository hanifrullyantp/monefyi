# Fase F2 — Pemisahan Efek Waktu vs Data & Analisis Config `(a)` vs `(b)`

**Tanggal:** 2026-12-06  
**Scope Audit:** Split `kalibrasi` (`n = 10` kasus aktif; split `uji` tetap terisolasi per Aturan A2)  
**Tanggal Acuan Seragam (`UNIFIED_PRICE_REF_DATE`):** `2026-11` (BPS IHPB Bangunan Tempat Tinggal & Bukan Tempat Tinggal basis `2023=100`, titik rilis `2026-11 = 113,49`)

---

## 1. Ringkasan Temuan Utama

Sebelum perbaikan F2, Config `(b)` (referensi resmi `2026-Q4` + IKK BPS 2025 + auto-eskalasi IHPB) memiliki akurasi mentah yang **lebih buruk** daripada Config `(a)` (asumsi katalog × `CONFIG.regionIndex`) pada split `kalibrasi`:
- **Config `(a)`:** median selisih total = **`25,58%`**, rata-rata = **`32,95%`**, `% ≤ 15%` = **`30%`**, cakupan P10–P90 = **`30%`**, `indikator.hargaDasar` = `0%`.
- **Config `(b)` sebelum F2 (`(b_curr)`):** median selisih total = **`28,08%`** (`+2,50 pp` lebih buruk), rata-rata = **`33,22%`**, `% ≤ 15%` = **`20%`**, cakupan P10–P90 = **`30%`**, `indikator.hargaDasar` = **`0%`** (palsu).

Investigasi pada `priceResolver.ts`, `eskalasi.ts`, dan `rab.ts` menemukan **tiga cacat struktural** yang mencampuradukkan efek waktu dengan kualitas data:
1. **Eskalasi salah sasaran ke upah & alat:** `maybeApplyEskalasi` di `priceResolver.ts` mengeskalasi komponen `tenaga` (`L.01–L.05`, bertanggal `2025-01-01` di `referensi-draft.json`) dan `alat` memakai **BPS IHPB Bahan Bangunan** (`+11,11%` dari `2025-01 = 102,14` ke `2026-11 = 113,49`), padahal IHPB hanya mengukur harga perdagangan besar material konstruksi, bukan upah UMP/UMK.
2. **Penghapusan provenance (`sumberJenis = "eskalasi"`):** Setelah eskalasi, `maybeApplyEskalasi` menimpa `sumberJenis` resmi (`"ssh_daerah"` / `"riset_resmi"`) menjadi `"eskalasi"`. Karena `rab.ts` (`isSourcedCached`) menganggap `"eskalasi"` tidak bersumber, indikator `hargaDasar` jatuh palsu ke **`0%`** pada seluruh kasus `kalibrasi` dan CV ketidakpastian Monte Carlo melebar seolah harga tersebut belum diverifikasi.
3. **Ketiadaan tanggal acuan tunggal eksplisit:** `priceResolver` memakai `now` (`2026-12-06` dengan fallback 2 bulan ke `2026-11`), sementara `backtest.ts` tidak menuliskan `unifiedRefDate` ke `results.json` dan `REPORT.md`.

---

## 2. Dekomposisi Eksperimen `kalibrasi` (`n = 10`)

Semua angka di bawah diukur murni pada split `kalibrasi` (`--mode=kalibrasi`):

| Varian Konfigurasi (`kalibrasi`, `n = 10`) | Median Selisih Total | Rata-rata Selisih | % ≤ 10% | % ≤ 15% | Cakupan P10–P90 | Median Uji 2 Harga Satuan | `indikator.hargaDasar` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`(a)` Katalog Asumsi × `CONFIG.regionIndex`** | `25,58%` | `32,95%` | `20%` | `30%` | `30%` | — | `0%` |
| **`(b_curr)` Refs 2026-Q4 + IKK + IHPB ke semua jenis (pra-F2)** | `28,08%` | `33,22%` | `20%` | `20%` | `30%` | `67,30%` | `0%` (tertutup `"eskalasi"`) |
| **`(b0)` Refs 2026-Q4 + IKK TANPA auto-eskalasi (`2025-01`/`2026-01` raw)** | `26,85%` | `30,36%` | `10%` | `30%` | `50%` | — | `0%` (basi `> 6` bln) |
| **`(b1)` Refs 2026-Q4 + IKK + IHPB khusus `bahan` ke `2026-11` (F2 final)** | **`27,05%`** | **`31,50%`** | **`20%`** | **`30%`** | **`30%`** | **`60,46%`** | **`35%–42%`** (jujur) |

### Rincian Per Kasus `kalibrasi`: `(a)` vs `(b0)` vs `(b1)` vs `(b_curr)`

| ID Kasus | Tahun | Lokasi (IKK 2025) | Selisih `(a)` | Selisih `(b0)` Tanpa Eskalasi | Selisih `(b1)` Bahan Saja (`2026-11`) | Selisih `(b_curr)` Pra-F2 (Bahan+Upah) |
|---|---:|---|---:|---:|---:|---:|
| `rab-03a-itka-tipe28-lombok` | 2026 | Lombok Barat (`100,19`) | `+24,65%` | `+22,07%` | **`+26,30%`** | `+30,99%` |
| `rab-04-umt-bogor-2lt` | 2024 | Bogor (`109,26`) | `-53,55%` | `-51,59%` | **`-49,92%`** | `-48,09%` |
| `rab-06a-polmed-tipe30-tunggal-medan` | 2024 | Medan (`93,52`) | `+110,75%` | `+91,50%` | **`+97,90%`** | `+104,98%` |
| `rab-07-poliban-36-banjarmasin` | 2022 | Banjarmasin (`100,73`, SSH) | `+26,22%` | `+27,80%` | **`+33,18%`** | `+37,99%` |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | 2024 | Pagar Alam (`92,25`) | `-24,94%` | `-30,14%` | **`-27,79%`** | `-25,17%` |
| `rab-17-uir-36-pekanbaru` | 2017 | Pekanbaru (`90,47`) | `+39,00%` | `+27,64%` | **`+31,94%`** | `+36,72%` |
| `rab-18a-poltekbang-36-samarinda-batamerah` | 2025 | Samarinda (`107,38`) | `-28,40%` | `-26,06%` | **`-23,45%`** | `-20,54%` |
| `rab-19-unsrat-60-greenhill-minut` | 2014 | Minahasa Utara (`102,83`) | `+9,55%` | `+10,64%` | **`+14,56%`** | `+18,84%` |
| `rab-20-unsrat-70-purikelapagading-minut` | 2025 | Minahasa Utara (`102,83`) | `-12,17%` | `-12,27%` | **`-9,28%`** | `-5,98%` |
| `rab-21a-pnp-120-konvensional-padang` | 2024 | Padang (`94,41`) | `+0,23%` | `-3,87%` | **`-0,67%`** | `+2,91%` |

---

## 3. Mengapa Config `(b)` Berbeda dari Config `(a)`? (Efek Waktu vs Data vs Wilayah)

1. **Efek eskalasi upah palsu (`(b_curr)` vs `(b1)`):**  
   Di `referensi-draft.json`, seluruh komponen `tenaga` (`L.01–L.05`) bertanggal `2025-01-01`. Pengenaan IHPB bahan bangunan (`+11,11%`) pada upah menaikkan biaya tenaga kerja ~`11,1%` di seluruh 10 kasus (~`+3,5%` s.d. `+5,5%` pada total RAB). Menghilangkan eskalasi upah memperbaiki median `kalibrasi` (`28,08%` → `27,05%`), mean (`33,22%` → `31,50%`), `% ≤ 15%` (`20%` → `30%`), dan median Uji 2 harga satuan (`67,30%` → `60,46%`).
2. **Efek eskalasi bahan ke `2026-11` (`(b1)` vs `(b0)`):**  
   Komponen `bahan` pada `referensi-draft.json` berasal dari `2025-01-01` (30 entri nasional + mayoritas SSH) dan `2026-01-01` (17 entri nasional + sebagian SSH), sehingga dieskalasi IHPB sebesar `+11,11%` dan `+7,98%` ke `2026-11`. Ini menaikkan total RAB sekitar `+3,5%`–`+4,2%` dibanding level mentah `(b0)`:
   - Memperbaiki seluruh kasus `2024–2025` yang sebelumnya *underestimate* (`rab-21a`: `-3,87%` → `-0,67%`; `rab-20`: `-12,27%` → `-9,28%`; `rab-18a`: `-26,06%` → `-23,45%`; `rab-09a`: `-30,14%` → `-27,79%`; `rab-04`: `-51,59%` → `-49,92%`).
   - Memperbesar jarak mentah pada dokumen lama (`2014–2022`: `rab-07`, `rab-17`, `rab-19`) dan kasus rumah sangat kecil/subsidi (`rab-03a`, `rab-06a`), karena membandingkan harga konstruksi `2026-11` dengan dokumen historis/subsidi.
3. **Efek level data & IKK BPS 2025 vs `CONFIG.regionIndex` (`(b0)` vs `(a)`):**  
   - Config `(a)` memakai `CONFIG.regionIndex` statis (8 dari 10 kota `kalibrasi` jatuh ke `Lainnya = 1,0`, dan `Medan = 1,04–1,05`) pada harga contoh katalog. Config `(b0)` sudah memiliki mean galat lebih rendah (`30,36%` vs `32,95%`) berkat IKK BPS 2025 nyata (`Medan = 93,52` menurunkan galat `rab-06a` dari `+110,75%` → `+91,50%`; `Pekanbaru = 90,47` menurunkan `rab-17` dari `+39,00%` → `+27,64%`; `Samarinda = 107,38` memperbaiki `rab-18a` dari `-28,40%` → `-26,06%`).
   - Alasan median `(b1)` (`27,05%`) masih `1,47 pp` di atas `(a)` (`25,58%`) adalah posisi peringkat median (peringkat 5–6 dari 10 kasus): pada `(a)`, kasus `rab-07` (`2022`) dan `rab-09a` (`2024`) kebetulan dekat `25–26%` karena `Lainnya = 1,0` menutupi inflasi `2022→2026` (`rab-07`) dan selisih IKK `92,25` (`rab-09a`), sedangkan pada `(b1)` peringkat 5–6 bergeser ke `rab-03a` (`26,30%`) dan `rab-09a` (`27,79%`).
4. **Kejujuran `indikator.hargaDasar` (`0%` → `35%–42%`):**  
   Dengan mempertahankan provenance `"ssh_daerah"` / `"riset_resmi"` setelah eskalasi bahan ke `2026-11-01`, komponen material yang memiliki referensi resmi terhitung bersumber dan segar (`35%–42%` biaya langsung), sedangkan komponen `tenaga` (`2025-01-01`) yang tidak dieskalasi IHPB tetap ditandai basi (`stalePrices > 0`), dan sisa ~`25%` biaya dari komponen katalog yang belum ada di 47 referensi nasional tetap berstatus `"asumsi"`.

---

## 4. Aturan Tanggal Acuan Tunggal & Perlakuan Dokumen Pra-2023

1. **Konstanta Resmi `UNIFIED_PRICE_REF_DATE = "2026-11"` (`src/engine/eskalasi.ts`):**
   - Eskalasi IHPB di `eskalasi.ts` dan `priceResolver.ts` **hanya berlaku untuk `jenis === "bahan"`** (`isIhpbEligibleJenis`), mempertahankan `sumberJenis` asli (`"ssh_daerah"` / `"riset_resmi"`), mencatat jejak formula di `sumber`, dan menetapkan `tanggalBerlaku = "2026-11-01"`.
   - `tenaga` dan `alat` tidak dieskalasi memakai IHPB material bangunan.
2. **Standar Pelaporan `backtest.ts` (`results.json` & `REPORT.md`):**
   - `results.json` menyertakan field tingkat atas `unifiedRefDate: "2026-11"`.
   - **Headline utama selalu mentah (`raw`)** pada split `uji` (tidak mengubah skor mentah).
   - **Metrik pendamping `ihpbAdjusted`:** hanya dihitung untuk dokumen **`tahunHarga >= 2023`** (`n = 7` di `kalibrasi`) dengan menskalakan nilai dokumen ke **tanggal acuan tunggal `2026-11`** (`113,49`). Dokumen **`tahunHarga < 2023`** (`rab-07` 2022, `rab-17` 2017, `rab-19` 2014 pada `kalibrasi`) **tidak diekstrapolasi** dan dilaporkan terpisah pada baris `Tahun < 2023` secara mentah.
   - Catatan metodologis: karena `ihpbAdjusted` menskalakan total dokumen `>= 2023` dengan faktor IHPB penuh (`1,0882` untuk 2025, `1,1268` untuk 2024) sementara engine hanya mengeskalasi komponen `bahan` (bukan `tenaga`), pada kasus yang sudah *underestimate* di tahun 2024–2025 (`rab-04`, `rab-09a`, `rab-18a`, `rab-20`, `rab-21a`), `ihpbAdjusted` tampak sedikit lebih lebar (`29,65%` median pada `n = 7`) dibanding mentah (`26,30%`), mengonfirmasi bahwa faktor non-waktu (kelengkapan cakupan item/eksterior, spesifikasi rumah kecil/subsidi, serta takeoff struktur) merupakan penyumbang galat dominan berikutnya.
