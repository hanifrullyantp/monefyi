# Laporan Backtest Terukur 3 Uji — f1-backtest (`2026-12-06`)

- **Mode eksekusi:** `full` · **Fase:** `F1` · **UJI-HASH:** `c9686d15` · **Alasan:** Validasi F1 perbaikan bias rumah kecil (SMKK, sanitair, eksterior, dinding bersih, bekisting 2 sisi)
- **Korpus aktif (full):** **17 kasus** (**10 kalibrasi** / **7 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (134 analisis, 67 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **2** (`rab-21a-pnp-120-konvensional-padang`, `rab-21b-pnp-120-gempa-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **243 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **17/17 kasus**; SSH Pemda lokal 2026-Q4 = **2/17 kasus** (Banjarmasin, Banjarmasin).

## 1. Ringkasan Skor (Split `uji`, n = 7)

| Konfigurasi | Median Selisih Total (`uji`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 14.21% | 28.57% | 57.14% | 1 | 93.54% | 57.14% | 40.68% |
| **(b) Referensi 2026-Q4 aktif** (243 non-outlier + IKK 2025 + IHPB) | 15.37% | 42.86% | 42.86% | 1 | 96.28% | 71.43% | 40.47% |

- **Outlier Ekstrem Config `(b)` (`uji`, >+40% atau <-30%):** `rab-06b-polmed-tipe30-kopel-medan` (+119.44%)
- **Rincian Skor Rubrik Config `(b)` (88.59/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 59.07, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 71.43% dalam P10–P90, gabungan 47.06%, lebar median 40.39%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (2/17 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 17 kasus teoretis & 2 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 14.63% vs target <= 7%, struktur = 60.74%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 7 | 14.21% | 15.37% | 42.86% | 42.86% | 1 | 96.28% | 6 | 18.09% |
| Split `kalibrasi` | 10 | 25.58% | 28.08% | 20% | 20% | 2 | 102.53% | 7 | 30.99% |
| Gabungan aktif | 17 | 23.75% | 20.54% | 29.41% | 29.41% | 3 | 99.96% | 13 | 26.98% |
| `uji`: Luas `<= 45 m²` (`smallUpTo45`) | 5 | 22.01% | 20.3% | 20% | 20% | 1 | 104.88% | 4 | 26.61% |
| `uji`: Luas `<= 60 m²` (`smallUpTo60`) | 5 | 22.01% | 20.3% | 20% | 20% | 1 | 104.88% | 4 | 26.61% |
| `uji`: Luas `> 90 m²` (`over90m2`) | 1 | 4.78% | 2.24% | 100% | 100% | 0 | 37.96% | 1 | 13.24% |
| `uji`: Tahun `< 2023` (`pre2023`) | 1 | 9.36% | 20.3% | 0% | 0% | 0 | 76.72% | 0 | — |
| `uji`: Tahun `>= 2023` (`ihpb2023Plus`) | 6 | 18.11% | 12.15% | 50% | 50% | 1 | 99.54% | 6 | 18.09% |
| Gabungan: Luas `<= 45 m²` | 11 | 24.94% | 25.17% | 9.09% | 9.09% | 2 | 114.8% | 8 | 30.99% |
| Gabungan: Luas `<= 60 m²` | 12 | 24.8% | 23.71% | 8.33% | 8.33% | 2 | 110.86% | 8 | 30.99% |
| Gabungan: Luas `> 90 m²` | 2 | 2.51% | 2.58% | 100% | 100% | 0 | 36.19% | 2 | 10.96% |
| Gabungan: Tahun `< 2023` | 4 | 17.88% | 28.51% | 0% | 0% | 0 | 101.11% | 0 | — |
| Gabungan: Tahun `>= 2023` | 13 | 23.75% | 20.54% | 38.46% | 38.46% | 3 | 99.6% | 13 | 26.98% |
| Jenis `rab_ahsp` | 8 | 22.88% | 20.42% | 25% | 25% | 0 | 67% | 6 | 24.61% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 39.1% | 39.54% | 33.33% | 33.33% | 3 | 148.73% | 6 | 42.46% |
| Jenis `rab_kontraktor` | 3 | 12.17% | 18.84% | 33.33% | 33.33% | 0 | 90.29% | 1 | 13.6% |

> **Catatan IHPB BPS:** Penyesuaian waktu hanya dihitung secara resmi untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100` s.d. `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **7 kasus** (**105 pasangan item**): median selisih absolut volume keseluruhan = **22.14%**, rata-rata = **31.88%**.
- **Non-struktur** (76 pasangan; split `uji` 32 pasangan): median keseluruhan = **14.63%** (split `uji` = **20.89%**).
- **Struktur & tanah** (29 pasangan; split `uji` 14 pasangan): median keseluruhan = **60.74%** (split `uji` = **64.49%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**66 pasangan** di 4 kasus): median selisih harga satuan = **57.43%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **76.7%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 434.614.706 | -12.62% | 465.784.559 | -6.36% | -13.95% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 132.423.513 | +24.65% | 139.164.358 | +30.99% | +30.99% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 175.388.885 | -14.21% | 186.195.180 | -8.92% | -8.92% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 318.044.762 | -53.55% | 355.468.411 | -48.09% | -53.93% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 142.268.563 | +110.75% | 138.376.627 | +104.98% | +81.91% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 142.268.563 | +125.61% | 138.376.627 | +119.44% | +94.75% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 166.133.674 | +26.22% | 181.623.992 | +37.99% | — |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 173.092.264 | +9.36% | 190.399.925 | +20.3% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 167.646.217 | -24.94% | 167.145.119 | -25.17% | -33.59% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 167.646.217 | -22.01% | 167.145.119 | -22.24% | -30.99% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 150.208.204 | +39% | 147.753.501 | +36.72% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 167.643.979 | -28.4% | 186.061.853 | -20.54% | -26.98% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 167.643.979 | -23.75% | 186.061.853 | -15.37% | -22.23% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 199.596.122 | +9.55% | 216.520.431 | +18.84% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 406.293.698 | -12.17% | 434.942.129 | -5.98% | -13.6% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 388.129.414 | +0.23% | 398.480.457 | +2.91% | -8.67% |
| `rab-21b-pnp-120-gempa-padang` | `uji` | `rab_ahsp` | 407.592.070 | 388.129.414 | -4.78% | 398.480.457 | -2.24% | -13.24% |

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