# Laporan Backtest Terukur 3 Uji — baseline-backtest (`2026-12-06`)

- **Mode eksekusi:** `full` · **Fase:** `F0-BASELINE` · **UJI-HASH:** `c9686d15` · **Alasan:** Baseline audit F0 sebelum perbaikan
- **Korpus aktif (full):** **17 kasus** (**10 kalibrasi** / **7 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (134 analisis, 67 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **2** (`rab-21a-pnp-120-konvensional-padang`, `rab-21b-pnp-120-gempa-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **243 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **17/17 kasus**; SSH Pemda lokal 2026-Q4 = **2/17 kasus** (Banjarmasin, Banjarmasin).

## 1. Ringkasan Skor (Split `uji`, n = 7)

| Konfigurasi | Median Selisih Total (`uji`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 13.58% | 42.86% | 57.14% | 2 | 110.74% | 71.43% | 39.93% |
| **(b) Referensi 2026-Q4 aktif** (243 non-outlier + IKK 2025 + IHPB) | 20.89% | 28.57% | 42.86% | 2 | 115.39% | 71.43% | 39.82% |

- **Outlier Ekstrem Config `(b)` (`uji`, >+40% atau <-30%):** `rab-06b-polmed-tipe30-kopel-medan` (+195.16%), `rab-08-poliban-45-banjarmasin` (+61.43%)
- **Rincian Skor Rubrik Config `(b)` (87.97/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 55, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 71.43% dalam P10–P90, gabungan 47.06%, lebar median 39.82%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (2/17 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 17 kasus teoretis & 2 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 16.57% vs target <= 7%, struktur = 57.51%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 7 | 13.58% | 20.89% | 28.57% | 42.86% | 2 | 115.39% | 6 | 8.12% |
| Split `kalibrasi` | 10 | 52.25% | 56.06% | 30% | 30% | 6 | 131.48% | 7 | 14.73% |
| Gabungan aktif | 17 | 25.67% | 29.28% | 29.41% | 35.29% | 8 | 124.85% | 13 | 10.72% |
| `uji`: Luas `<= 45 m²` (`smallUpTo45`) | 5 | 13.58% | 20.89% | 20% | 40% | 2 | 131.31% | 4 | 14.06% |
| `uji`: Luas `<= 60 m²` (`smallUpTo60`) | 5 | 13.58% | 20.89% | 20% | 40% | 2 | 131.31% | 4 | 14.06% |
| `uji`: Luas `> 90 m²` (`over90m2`) | 1 | 19.39% | 22.82% | 0% | 0% | 0 | 41.76% | 1 | 9% |
| `uji`: Tahun `< 2023` (`pre2023`) | 1 | 46.54% | 61.43% | 0% | 0% | 1 | 99.06% | 0 | — |
| `uji`: Tahun `>= 2023` (`ihpb2023Plus`) | 6 | 9.48% | 17.27% | 33.33% | 50% | 1 | 118.12% | 6 | 8.12% |
| Gabungan: Luas `<= 45 m²` | 11 | 46.54% | 61.43% | 27.27% | 36.36% | 6 | 148.97% | 8 | 15.81% |
| Gabungan: Luas `<= 60 m²` | 12 | 50.95% | 65.23% | 25% | 33.33% | 7 | 144.31% | 8 | 15.81% |
| Gabungan: Luas `> 90 m²` | 2 | 22.53% | 26.05% | 0% | 0% | 0 | 44.76% | 2 | 11.87% |
| Gabungan: Tahun `< 2023` | 4 | 62.01% | 76.79% | 0% | 0% | 4 | 137.98% | 0 | — |
| Gabungan: Tahun `>= 2023` | 13 | 13.58% | 20.89% | 38.46% | 46.15% | 4 | 120.82% | 13 | 10.72% |
| Jenis `rab_ahsp` | 8 | 11.88% | 18.24% | 37.5% | 50% | 2 | 80.09% | 6 | 8.12% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 58.3% | 59.96% | 16.67% | 16.67% | 4 | 189.81% | 6 | 63.17% |
| Jenis `rab_kontraktor` | 3 | 55.35% | 69.03% | 33.33% | 33.33% | 2 | 114.29% | 1 | 5.74% |

> **Catatan IHPB BPS:** Penyesuaian waktu hanya dihitung secara resmi untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100` s.d. `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **7 kasus** (**105 pasangan item**): median selisih absolut volume keseluruhan = **29.94%**, rata-rata = **42.81%**.
- **Non-struktur** (76 pasangan; split `uji` 32 pasangan): median keseluruhan = **16.57%** (split `uji` = **17.4%**).
- **Struktur & tanah** (29 pasangan; split `uji` 14 pasangan): median keseluruhan = **57.51%** (split `uji` = **62.91%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**66 pasangan** di 4 kasus): median selisih harga satuan = **57.43%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **76.7%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 470.641.635 | -5.38% | 504.920.099 | +1.51% | -6.71% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 177.914.215 | +67.46% | 187.875.487 | +76.84% | +76.84% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 232.186.748 | +13.58% | 247.132.558 | +20.89% | +20.89% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 348.194.699 | -49.15% | 389.713.636 | -43.08% | -49.49% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 190.204.699 | +181.75% | 186.126.175 | +175.71% | +144.69% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 190.204.699 | +201.63% | 186.126.175 | +195.16% | +161.95% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 222.006.790 | +68.67% | 242.896.051 | +84.54% | — |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 231.939.549 | +46.54% | 255.510.369 | +61.43% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 224.333.127 | +0.44% | 224.701.175 | +0.6% | -10.72% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 224.333.127 | +4.36% | 224.701.175 | +4.53% | -7.23% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 202.102.492 | +87.02% | 199.765.024 | +84.85% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 224.330.889 | -4.19% | 249.900.801 | +6.73% | -1.92% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 224.330.889 | +2.03% | 249.900.801 | +13.66% | +4.45% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 283.026.908 | +55.35% | 307.951.885 | +69.03% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 442.983.876 | -4.24% | 474.498.628 | +2.57% | -5.74% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 486.639.464 | +25.67% | 500.615.026 | +29.28% | +14.73% |
| `rab-21b-pnp-120-gempa-padang` | `uji` | `rab_ahsp` | 407.592.070 | 486.639.464 | +19.39% | 500.615.026 | +22.82% | +9% |

## 5. Top Item Hilang / Tidak Terpetakan (`item-hilang.json`)

| Peringkat | Kategori / Item | Kasus | Total Nilai Tercatat (Rp) | Catatan |
|---:|---|---:|---:|---|
| 1 | Paket sumber "eksternal" tidak memiliki pasangan di engine | 1 | 60.719.695 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 2 | Paket sumber "lain_lain" tidak memiliki pasangan di engine | 3 | 23.942.278 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 3 | Railing tangga & railing balkon | 1 | 4.900.000 | Komponen finishing 2 lantai; belum terwakili workItem terpisah. |
| 4 | Meja dapur beton / pilar fasad | 1 | 2.069.552 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |
| 5 | Elemen fasad/talang beton/kanopi/ruang luar | 1 | 1.516.226 | Temuan D-02 (eksterior/kanopi/drainase). |
| 6 | Lantai kerja, batu kosong/aanstamping, & urugan pasir bawah pondasi | 1 | 1.197.120 | Temuan D-02: terhitung di BOQ nyata, belum ada di workItems aktif. |
| 7 | Pek. Plat Beton tbl 7 cm camp 1:2:3 | 1 | 1.010.313 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |