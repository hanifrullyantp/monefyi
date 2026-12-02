# Laporan Backtest Baseline Engine RAB (`modul-rab-arena`)

**Tanggal:** `2026-12-01`  
**Skrip penguji:** [`modul-rab-arena/scripts/backtest-baseline.ts`](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/scripts/backtest-baseline.ts)  
**Data mentah hasil uji:** [`results.json`](file:///Users/user/Documents/GitHub/monefyi/docs/audit/backtest/2026-12-01/results.json)  
**Korpus pembanding:** [`data/benchmark/rab-nyata/SOURCES.md`](file:///Users/user/Documents/GitHub/monefyi/data/benchmark/rab-nyata/SOURCES.md) (10 kasus aktif dari 7 publikasi open-access lintas 6 provinsi)

---

## 1. Ringkasan Eksekutif & Skor Kepercayaan Gabungan (Baseline)

Backtest dijalankan menggunakan `computeRab` dan `createBuildingModel` apa adanya (tanpa penyesuaian parameter atau pengubahan data benchmark) terhadap **10 kasus aktif RAB AHSP** (5 `kalibrasi`, 5 `uji`) serta **6 kasus komparasi RAP / biaya aktual kontraktor** secara terpisah. Pengujian dilakukan pada dua katalog yang ada di repo (`se-47-2026/katalog.json` sebagai katalog aktif SE 47 dan `SEED_CATALOG` sebagai katalog bawaan), serta dua mode komersial (`default_app` sesuai pengalaman pengguna saat ini vs `normalized_scope` untuk mengisolasi selisih teknis dari perbedaan perlakuan O&P dan PPN).

### Skor Kepercayaan Gabungan v2 (Baseline Resmi)

Sesuai rumus pada [`ORCH-RAB-ENGINE-AKURASI.md`](file:///Users/user/Documents/GitHub/monefyi/docs/prompts/ORCH-RAB-ENGINE-AKURASI.md) (**40% Rubrik Kualitas + 60% Akurasi Backtest Terukur**, dengan `skorRubrik = 38.8` dari [`RAB-ENGINE-AKURASI-2026-12-01.md`](file:///Users/user/Documents/GitHub/monefyi/docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md)):

| Konfigurasi Uji | Median Error Total RAB AHSP (`n=10`) | `%` Proyek Selisih `<= 10%` | P10–P90 Coverage (`n=10`) | Mean MAPE Paket (`n=10`) | Skor `s1` (Median) | Skor `s2` (`<=10%`) | Skor `s3` (MAPE Paket) | Skor Backtest `(s1+s2+s3)/3` | **Skor Gabungan (`0.4×38.8 + 0.6×Backtest`)** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`se-47-2026` · `default_app` (Baseline Utama)** | **71.50%** | **10.00%** | **30.00%** | **142.54%** | **0.00** | **10.00** | **0.00** | **3.33** | **17.52 / 100** |
| `se-47-2026` · `normalized_scope` | 53.31% | 30.00% | 40.00% | 142.54% | 0.00 | 30.00 | 0.00 | 10.00 | **21.52 / 100** |
| `seed_contoh` · `default_app` | 61.24% | 30.00% | 30.00% | 93.37% | 0.00 | 30.00 | 0.00 | 10.00 | **21.52 / 100** |
| `seed_contoh` · `normalized_scope` | 51.11% | 30.00% | 40.00% | 93.37% | 0.00 | 30.00 | 0.00 | 10.00 | **21.52 / 100** |

**Ringkasan pemisahan split `kalibrasi` vs `uji` (`se-47-2026`):**
- `default_app`: `kalibrasi` (`n=5`) median error **95.22%** (`0%` dalam `<= 10%`, MAPE paket **157.27%**); `uji` (`n=5`) median error **49.48%** (`20%` dalam `<= 10%`, MAPE paket **127.82%**).
- `normalized_scope`: `kalibrasi` (`n=5`) median error **68.86%** (`20%` dalam `<= 10%`); `uji` (`n=5`) median error **18.54%** (`40%` dalam `<= 10%`).

**Perbandingan terpisah terhadap Biaya Aktual / RAP (`n=6`, `result.rap.rap` vs `totalAktualKontraktor`):**
- `se-47-2026`: median error **90.15%**, mean error **120.78%**, dalam toleransi `<= 10%` sebanyak **16.67%** (1 dari 6 kasus), P10–P90 coverage **33.33%** (`default_app`) / **16.67%** (`normalized_scope`).
- `seed_contoh`: median error **76.64%**, mean error **104.02%**, dalam toleransi `<= 10%` sebanyak **16.67%**.

> [!IMPORTANT]
> **Kesimpulan Baseline:** Skor kepercayaan awal versi rubrik saja adalah `38.8/100`. Setelah diukur langsung terhadap 10 RAB rumah nyata, **skor kepercayaan gabungan turun menjadi `17.52 / 100`** (`se-47-2026` default app) atau `21.52 / 100` (jika skop pajak & O&P disamakan / memakai `SEED_CATALOG`). Keterbatasan terbesar ada pada ketidaklengkapan indeks wilayah, harga komponen asumsi yang tidak sesuai daerah/tahun, paket otomatis berlebih (`kitchen.set`), serta kesalahan besar pada takeoff struktur/pondasi dan harga cat.

---

## 2. Hasil Per Proyek — Perbandingan Terhadap RAB AHSP (`n=10`, Katalog `se-47-2026`)

| ID Kasus | Split | Lokasi (`regionMatched`) | Luas Input → Model (m²) | RAB AHSP Dokumen (Rp) | Engine Default Total (Rp) | Selisih Default | Engine Normalized Total (Rp) | Selisih Normalized | P10–P90 Default Hit? | MAPE Paket |
|---|---|---|---:|---:|---:|---:|---:|---:|:---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | Minahasa Utara (`Tidak`) | 78 → 78.4 | 497.395.000 | 490.154.183 | **-1.46%** | 470.585.587 | **-5.39%** | Ya | 106.54% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | Lombok Barat (`Tidak`) | 28 → 28.2 | 106.240.000 | 230.758.735 | **+117.21%** | 182.991.668 | **+72.24%** | Tidak | 158.08% |
| `rab-03b-itka-tipe45-lombok` | `uji` | Lombok Barat (`Tidak`) | 45 → 45.0 | 204.430.000 | 305.587.038 | **+49.48%** | 242.330.510 | **+18.54%** | Tidak | 88.66% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | Bogor (`Tidak`) | 67 → 67.6 | 684.714.694 | 404.428.120 | **-40.93%** | 320.711.484 | **-53.16%** | Tidak | 60.02% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | Medan (`Ya`) | 30 → 30.0 | 67.507.369 | 247.619.974 | **+266.80%** | 196.362.630 | **+190.88%** | Tidak | 264.40% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | Medan (`Ya`) | 30 → 30.0 | 63.058.358 | 247.619.974 | **+292.68%** | 196.362.630 | **+211.40%** | Tidak | 287.19% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | Banjarmasin (`Tidak`) | 36 → 35.7 | 131.620.366 | 256.955.087 | **+95.22%** | 222.249.170 | **+68.86%** | Tidak | 271.35% |
| `rab-08-poliban-45-banjarmasin` | `uji` | Banjarmasin (`Tidak`) | 45 → 45.0 | 158.276.526 | 306.285.525 | **+93.51%** | 242.884.410 | **+53.46%** | Tidak | 124.88% |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | Pagar Alam (`Tidak`) | 36 → 35.7 | 223.359.226 | 257.253.833 | **+15.17%** | 226.442.531 | **+1.38%** | Ya | 32.50% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | Pagar Alam (`Tidak`) | 36 → 35.7 | 214.963.281 | 257.253.833 | **+19.67%** | 226.442.531 | **+5.34%** | Ya | 31.83% |

> [!WARNING]
> **Waspada "Akurasi Semu" (`cancellation of errors`):** Pada `rab-09a`/`09b`, total `normalized` tampak sangat dekat (`+1.38%` / `+5.34%`), namun **MAPE paketnya tetap `32.50%` / `31.83%`** karena dokumen tersebut tidak menghitung paket MEP/sanitair sedangkan engine menyuntikkan sanitair + listrik + `kitchen.set` (~Rp 30,67 juta) yang secara kebetulan menutup selisih kurang pada `struktur_dan_dinding` (`-31.43%`) dan `kusen` (`-54.49%`). Pola serupa juga terjadi di `rab-01` (total `-1.46%`, tetapi `struktur` `-62.51%`, `tanah_pondasi` `+512.55%`, dan `kitchen.set` Rp 16,14 juta ikut masuk).

---

## 3. Hasil Per Proyek — Perbandingan Terpisah Terhadap RAP / Aktual (`n=6`)

Membandingkan `result.rap.rap` (estimasi biaya pelaksanaan kontraktor dari engine) terhadap `totalAktualKontraktor` pada 6 kasus yang memiliki data realisasi:

| ID Kasus | Aktual Kontraktor (Rp) | Engine RAP (`se-47-2026`, Rp) | Selisih `se-47-2026` | Engine RAP (`seed_contoh`, Rp) | Selisih `seed_contoh` | Aktual Masuk P10–P90 Default (`se-47`)? |
|---|---:|---:|---:|---:|---:|:---:|
| `rab-01-unsrat-tipe78-2lt` | 407.724.000 | 388.692.248 | **-4.67%** | 396.797.142 | **-2.68%** | Ya |
| `rab-03a-itka-tipe28-lombok` | 76.480.000 | 182.991.668 | **+139.27%** | 164.811.861 | **+115.50%** | Tidak |
| `rab-03b-itka-tipe45-lombok` | 171.840.000 | 242.330.510 | **+41.02%** | 236.738.587 | **+37.77%** | Tidak |
| `rab-04-umt-bogor-2lt` | 474.724.502 | 320.711.484 | **-32.44%** | 330.506.624 | **-30.38%** | Ya |
| `rab-06a-polmed-tipe30-tunggal-medan` | 57.846.150 | 196.362.630 | **+239.46%** | 177.062.781 | **+206.09%** | Tidak |
| `rab-06b-polmed-tipe30-kopel-medan` | 53.382.054 | 196.362.630 | **+267.84%** | 177.062.781 | **+231.69%** | Tidak |

---

## 4. Evaluasi Per Paket Pekerjaan (`se-47-2026` vs `seed_contoh`)

Perbandingan memakai **biaya langsung per paket** (`item.directAmount`, sebelum O&P dan PPN rekap) agar setara dengan tabel rekap paket di dokumen sumber. Paket gabungan pada makalah sumber dijumlahkan sepadan di sisi engine:

| Kelompok Paket | Jumlah Observasi | `se-47-2026` Mean Abs Error | `se-47-2026` Mean Bias (Signed) | `seed_contoh` Mean Abs Error | Arah Bias & Gejala Utama |
|---|---:|---:|---:|---:|---|
| `cat` | 8 | **410.61%** | **+410.61%** | 107.62% | Selalu terlalu mahal ekstrem pada katalog SE 47 (mis. `rab-07`: Rp 18,50 jt vs Rp 838 rb) |
| `tanah_pondasi` | 10 | **282.74%** | **+265.37%** | 265.19% | Overestimate masif di tipe 28–30 (`+413%` s/d `+767%`), underestimate di rawa/dalam (`rab-04`/`07`) |
| `persiapan` | 10 | **232.19%** | **+205.63%** | 133.20% | Engine mematok ~Rp 2,9–3,9 jt meski rumah subsidi hanya Rp 376–466 rb |
| `sanitair` | 6 | **187.37%** | **+185.46%** | 107.65% | Overestimate besar di rumah tipe 28–30 subsidi (Rp 10,8–11,3 jt vs Rp 2,5–2,7 jt) |
| `dinding` | 5 | **134.03%** | **+134.03%** | 115.20% | Overestimate di rumah tipe 30–36 (`+96%` di `rab-06a`, `+421%` di `rab-07`) |
| `kusen` | 8 | **88.94%** | +50.47% | 55.27% | Overestimate di subsidi (`+55%`..`+166%`), underestimate di `rab-09a/b` (`-54.49%`) |
| `listrik_air` | 6 | **84.48%** | +60.73% | 62.97% | Bervariasi antar tipe |
| `dinding_lantai_gabungan` | 1 | **77.92%** | +77.92% | 69.80% | Overestimate pada `rab-08` (Rp 85,61 jt vs Rp 48,12 jt) |
| `plafon` | 3 | **74.58%** | +20.79% | 70.21% | Overestimate di `rab-07` (`+143%`), underestimate di `rab-09a/b` (`-40.34%`) |
| `lantai` | 5 | **65.38%** | +48.21% | 64.04% | Overestimate di tipe 30 (`+130%`), dekat/sedikit rendah di tipe 36 |
| `struktur` | 6 | **57.63%** | **-57.63%** | 30.77% | **Konsisten terlalu rendah di semua 6 kasus** (`-22%` hingga `-83.57%`) pada SE 47 |
| `atap_plafon_gabungan` | 2 | **49.83%** | +49.83% | 30.43% | Overestimate pada tipe 30 (`rab-06a/b`) |
| `atap` | 7 | **36.67%** | +25.36% | 25.83% | Cukup dekat di sebagian kasus, tinggi di `rab-03b` (`+92.92%`) |
| `mep_gabungan` | 2 | **29.23%** | -29.23% | 40.17% | Underestimate di 2 lantai (`rab-01` `-14.96%`, `rab-04` `-43.50%`) |
| `struktur_dan_dinding` | 2 | **28.78%** | -28.77% | 17.27% | Underestimate di `rab-09a/b` (`-31.43%` / `-26.12%`) |
| `lantai_plafon_gabungan` | 2 | **28.13%** | +9.89% | 23.27% | Relatif seimbang pada `rab-03a/b` |
| `arsitektur_gabungan` | 2 | **22.41%** | -22.40% | 36.20% | Sangat dekat di `rab-01` (`-3.56%`), rendah di `rab-04` (`-41.25%`) |

---

## 5. Audit Volume BoQ (Memisahkan Error Geometri dari Error Harga)

Dua kasus dengan BoQ rinci (`rab-08` tipe 45 dan `rab-09a` tipe 36) diaudit volume per item (`deriveGeometry` / `formulaVariables` vs volume tabel asli):

### 5.1 `rab-08-poliban-45-banjarmasin` (Tipe 45, 1 Lantai, Luas Model = 45 m²)

| Item Pekerjaan (`workItemEngine`) | Satuan | Volume Dokumen | Volume Engine | Selisih Volume | Diagnosa |
|---|---|---:|---:|---:|---|
| Pengukuran / Bouwplank (`persiapan.ukur`) | m | 31.00 | 31.00 | **0.00%** | Akurat penuh |
| Plesteran Dinding (`dinding.plester`) | m² | 307.11 | 311.94 | **+1.57%** | Sangat akurat |
| Keramik Lantai (`lantai.keramik`) | m² | 47.00 | 45.00 | **-4.26%** | Akurat (teras 2 m² tidak masuk lantai dalam) |
| Pasangan Dinding (`dinding.pasangan`) | m² | 145.40 | 155.97 | **+7.27%** | Akurat |
| Acian (`dinding.acian`) & Cat Dinding (`cat.dinding`) | m² | 290.24 | 311.94 | **+7.48%** | Akurat (area plester/aci sudah mendekati) |
| Plafon Gipsum (`plafon.gipsum`) | m² | 53.20 | 45.00 | **-15.41%** | Overstek luar (tritisan) ikut diplafon di dokumen |
| Pembersihan Lahan (`persiapan.bersih`) | m² | 72.00 | 90.00 | **+25.00%** | Lahan Banjarmasin sebenarnya 90 m², dokumen bersih 72 m² |
| Pintu (`kusen.pintu`) | buah | 4.00 | 5.00 | **+25.00%** | Formula default `max(3, kt+km+2)` memberi +1 pintu |
| Rangka & Penutup Atap (`atap.rangka`, `atap.penutup`) | m² | 53.20 | 71.97 | **+35.28%** | Kemiringan/overhang default (30°, 0.6m) lebih besar |
| Titik Listrik (`listrik.total`) | buah/titik | 12.00 | 7.00 | **-41.67%** | Formula `ceil(area/7)` terlalu sedikit untuk lampu+stopkontak |
| Beton Total (`struktur.beton`) | m³ | 12.60 | 3.52 | **-72.07%** | **Bug besar:** footplat & dimensi struktur rawa tidak terhitung |
| Lisplang (`atap.lisplang`) | m | 14.30 | 31.80 | **+122.38%** | Engine memakai keliling penuh 4 sisi atap |
| Galian Tanah (`tanah.galian`) & Urug Tanah (`tanah.urug`) | m³ | 7.00 / 2.80 | 17.00 / 6.75 | **+142.86% / +141.07%** | Tanah pondasi parametrik menganggap galian menerus penuh |
| Urugan Pasir (`tanah.urug_pasir`) | m³ | 1.40 | 4.50 | **+221.43%** | Ketebalan urug pasir default lebih tebal |

### 5.2 `rab-09a-poltekbang-36-pagaralam-batamerah` (Tipe 36, 1 Lantai, Luas Model dibulatkan `36 → 35.7 m²`)

| Item Pekerjaan (`workItemEngine`) | Satuan | Volume Dokumen | Volume Engine | Selisih Volume | Diagnosa |
|---|---|---:|---:|---:|---|
| Pembersihan Lokasi (`persiapan.bersih`) | m² | 100.00 | 100.00 | **0.00%** | Akurat penuh |
| Rangka & Penutup Atap (`atap.rangka`, `atap.penutup`) | m² | 68.69 | 59.29 | **-13.68%** | Cukup dekat |
| Plafon (`plafon.gipsum`) & Lantai (`lantai.keramik`) | m² | 42.00 | 35.70 | **-15.00%** | Termasuk selisih pembulatan `footprintFor()` (`36 → 35.7`) & teras |
| Bouwplank (`persiapan.ukur`) | m | 34.00 | 28.20 | **-17.06%** | Bouwplank dokumen berjarak +1 m dari as bangunan |
| Urugan Tanah Kembali (`tanah.urug`) | m³ | 7.01 | 5.36 | **-23.54%** | Moderat |
| Pengecatan Dinding (`cat.dinding`) | m² | 355.50 | 236.42 | **-33.50%** | Dokumen memasukkan luas plafon + kusen ke paket cat |
| Beton Struktur (`struktur.beton`) | m³ | 4.42 | 2.91 | **-34.16%** | Volume beton parametrik lebih kecil |
| Urugan Pasir (`tanah.urug_pasir`) | m³ | 6.66 | 3.57 | **-46.40%** | Ketebalan pasir alas pondasi batu gunung lebih besar |
| Plesteran Dinding (`dinding.plester`) | m² | 162.88 | 236.42 | **+45.15%** | Formula `luas_dinding_bersih` overestimasi |
| Pondasi Batu Gunung (`pondasi.batu`) | m³ | 32.76 | 6.64 | **-79.73%** | Dokumen Pagar Alam pakai pondasi menerus dimensi besar |
| Pasangan Dinding (`dinding.pasangan`) | m² | 64.73 | 118.21 | **+82.62%** | Engine menghasilkan dinding ~1.8× lebih luas dari denah 6×6 |
| Galian Tanah Pondasi (`tanah.galian`) | m³ | 91.00 | 13.94 | **-84.68%** | Kedalaman/lebar galian tanah miring di Pagar Alam sangat besar |
| Keramik Dinding KM/WC (`dinding.keramik_basah`) | m² | 10.76 | 30.85 | **+186.71%** | Engine mengasumsikan area basah + tinggi keramik jauh lebih besar |

---

## 6. Item yang Hilang, Item Berlebih, dan Akar Masalah Teknis

1. **`CONFIG.regionIndex` tidak mengenali 80% lokasi uji:** Hanya **Medan** (`rab-06a/b`) yang cocok. Kota **Minahasa Utara, Lombok Barat, Bogor, Banjarmasin, dan Pagar Alam** semuanya jatuh ke fallback `Lainnya = 1.00`, menyebabkan distorsi sistematis (mis. Bogor/Jabodetabek menjadi `-40.93%`, sedangkan daerah berbiaya material/upah lokal lebih rendah seperti Banjarmasin/Medan/Lombok naik jauh di atas harga lokal).
2. **`kitchen.set` otomatis muncul pada 100% proyek (Rp 16,14–16,93 juta):** Engine menyisipkan `kitchen.set` pada rumah subsidi tipe 28, tipe 30, dan tipe 36 yang tidak menganggarkan kitchen set. Pada rumah tipe 28–30 (`Rp 63–106 jt`), item ini saja sudah menambah error **+15% hingga +27%**.
3. **3 `workItems` pada katalog `se-47-2026` tanpa komponen bahan (`noBahan=3`):** `persiapan.bersih` (`A.PSP.BERSIH`), `tanah.galian` (`A.TNH.GALI`), dan `tanah.urug` (`1.3.1.1`) tidak memuat komponen bahan (wajar untuk galian/bersih manual, namun perlu diverifikasi terhadap varian mekanis/urug tanah datang). Yang lebih kritis, analisis `cat`, `dinding`, dan `sanitair` di `se-47-2026` menghasilkan biaya **1,9×–5,1×** lipat rata-rata makalah AHSP daerah (`cat` +410.61%, `sanitair` +187.37%) — menandakan komponen bahan/harga satuan asumsi di `katalog.json` maupun koefisien `analisisId` yang dipetakan perlu audit harga satuan item per item.
4. **Item pondasi & geoteknik khusus hilang:**
   - Pada `rab-08` (tanah rawa Banjarmasin), meskipun `soil: "buruk"` dan `foundation: "footplat"` diinput, engine tidak memiliki workItem **pancang galam/cerucuk** (`224 btg`, Rp 8.387.814 di dokumen) dan tetap memetakan `pondasi.batu` pada katalog SE 47.
   - Paket **`eksternal`** (halaman/pagar/saluran, Rp 60,72 jt di `rab-04`) dan **pengunci/hardware** terpisah (`rab-03a/b`) belum terpisah rapi di skema paket standar.
5. **Pembulatan paksa luas bangunan oleh `footprintFor()`:** Luas `28 → 28.2 m²`, `36 → 35.7 m²`, `67 → 67.6 m²`, `78 → 78.4 m²` mengubah semua volume turunan lantai/plafon meski pengguna sudah memasukkan luas eksak.
6. **Underestimasi konsisten pada `struktur` (`-57.63%`) terutama 2 lantai & rumah tipe ≥45:** Pada `rab-01` (`-62.51%`), `rab-04` (`-83.57%`), dan `rab-08` (`-67.71%`), volume beton (`3.52 m³` vs `12.60 m³` di `rab-08`) dan rasio pembesian jauh di bawah praktik RAB Indonesia.

---

## 7. Prioritas Tindak Lanjut untuk Orkestrator (`ORCH-RAB-ENGINE-AKURASI.md`)

1. **Fase B (Harga Daerah & Indeks BPS IKK):** Ganti `CONFIG.regionIndex` yang hanya 9 kota dengan tabel IKK kab/kota resmi serta integrasikan SSH/HSPK Pemda (`data/harga/2026-Q4/`) untuk mengkalibrasi harga bahan & upah.
2. **Fase A & C (Audit Katalog `se-47-2026` & Item Opsional):** Periksa lonjakan biaya pada `cat` (`+410%`), `sanitair`, `persiapan`, dan `dinding`; jadikan `kitchen.set`, carport, dan paket eksternal opsional (tidak aktif otomatis di rumah subsidi/standar).
3. **Fase D (Takeoff Struktur, Pondasi Rawa/Footplat, dan `footprintFor`):** Perbaiki formula volume `struktur.beton`/`tulangan` untuk 1 & 2 lantai serta tambahkan dukungan pondasi footplat & pancang galam/cerucuk saat `soil === "buruk"`; jaga agar luas input tidak berubah tanpa izin pengguna.
4. **Fase E (Kalibrasi Empiris Terkawal):** Gunakan 5 kasus `kalibrasi` untuk penyetelan parameter takeoff & pembagi koefisien, lalu uji ulang secara bersih pada 5 kasus `uji` serta evaluasi `rab_ahsp` vs `rap_aktual` tetap terpisah.

