# Laporan Backtest Terukur 3 Uji — f3-backtest (`2026-12-06`)

- **Mode eksekusi:** `full` · **Fase:** `F3` · **UJI-HASH:** `c9686d15` · **Alasan:** Validasi F3 pemetaan 7 item hilang, label keyakinan jujur, & guard anti-hitung-ganda
- **Korpus aktif (full):** **17 kasus** (**10 kalibrasi** / **7 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (137 analisis, 72 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **2** (`rab-21a-pnp-120-konvensional-padang`, `rab-21b-pnp-120-gempa-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **253 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Tanggal acuan harga seragam (`unifiedRefDate`):** `2026-11` (eskalasi IHPB BPS di engine hanya diterapkan pada komponen `bahan`; perbandingan `ihpbAdjusted` untuk dokumen `tahunHarga >= 2023` memakai acuan seragam `2026-11`, sementara dokumen `< 2023` dilaporkan terpisah tanpa ekstrapolasi).
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **17/17 kasus**; SSH Pemda lokal 2026-Q4 = **2/17 kasus** (Banjarmasin, Banjarmasin).

## 1. Ringkasan Skor (Split `uji`, n = 7)

| Konfigurasi | Median Selisih Total (`uji`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 11.51% | 28.57% | 57.14% | 1 | 93.49% | 57.14% | 40.28% |
| **(b) Referensi 2026-Q4 aktif** (253 non-outlier + IKK 2025 + IHPB) | 18.69% | 42.86% | 42.86% | 1 | 95.33% | 57.14% | 38.21% |

- **Outlier Ekstrem Config `(b)` (`uji`, >+40% atau <-30%):** `rab-06b-polmed-tipe30-kopel-medan` (+111.94%)
- **Rincian Skor Rubrik Config `(b)` (88.59/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 59.07, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 57.14% dalam P10–P90, gabungan 41.18%, lebar median 38.46%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (2/17 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 17 kasus teoretis & 2 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 14.63% vs target <= 7%, struktur = 60.74%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 7 | 11.51% | 18.69% | 42.86% | 42.86% | 1 | 95.33% | 6 | 21.05% |
| Split `kalibrasi` | 10 | 25.58% | 27.05% | 20% | 30% | 2 | 100.66% | 7 | 29.84% |
| Gabungan aktif | 17 | 23.75% | 23.65% | 29.41% | 35.29% | 3 | 98.46% | 13 | 26.22% |
| `uji`: Luas `<= 45 m²` (`smallUpTo45`) | 5 | 22.01% | 18.81% | 20% | 20% | 1 | 104.3% | 4 | 29.38% |
| `uji`: Luas `<= 60 m²` (`smallUpTo60`) | 5 | 22.01% | 18.81% | 20% | 20% | 1 | 104.3% | 4 | 29.38% |
| `uji`: Luas `> 90 m²` (`over90m2`) | 1 | 4.78% | 6.27% | 100% | 100% | 0 | 38.47% | 1 | 16.82% |
| `uji`: Tahun `< 2023` (`pre2023`) | 1 | 11.51% | 18.81% | 0% | 0% | 0 | 81.59% | 0 | — |
| `uji`: Tahun `>= 2023` (`ihpb2023Plus`) | 6 | 16.02% | 13.41% | 50% | 50% | 1 | 97.62% | 6 | 21.05% |
| Gabungan: Luas `<= 45 m²` | 11 | 24.94% | 26.22% | 9.09% | 9.09% | 2 | 113.54% | 8 | 31.66% |
| Gabungan: Luas `<= 60 m²` | 12 | 24.8% | 25.64% | 8.33% | 16.67% | 2 | 109.37% | 8 | 31.66% |
| Gabungan: Luas `> 90 m²` | 2 | 2.51% | 3.81% | 100% | 100% | 0 | 36.47% | 2 | 14.63% |
| Gabungan: Tahun `< 2023` | 4 | 18.86% | 25.32% | 0% | 25% | 0 | 101% | 0 | — |
| Gabungan: Tahun `>= 2023` | 13 | 23.75% | 23.65% | 38.46% | 38.46% | 3 | 97.68% | 13 | 26.22% |
| Jenis `rab_ahsp` | 8 | 22.88% | 21.23% | 25% | 25% | 0 | 66.46% | 6 | 27.56% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 38.36% | 37.45% | 33.33% | 33.33% | 3 | 145.81% | 6 | 40.34% |
| Jenis `rab_kontraktor` | 3 | 9.55% | 14.04% | 33.33% | 66.67% | 0 | 89.1% | 1 | 13.92% |

> **Catatan IHPB BPS (acuan tunggal `2026-11`):** Penyesuaian waktu hanya dihitung secara resmi ke tanggal acuan seragam `2026-11` untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100`, `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan terpisah pada baris `Tahun < 2023` secara mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **7 kasus** (**105 pasangan item**): median selisih absolut volume keseluruhan = **22.14%**, rata-rata = **31.88%**.
- **Non-struktur** (76 pasangan; split `uji` 32 pasangan): median keseluruhan = **14.63%** (split `uji` = **20.89%**).
- **Struktur & tanah** (29 pasangan; split `uji` 14 pasangan): median keseluruhan = **60.74%** (split `uji` = **64.49%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**66 pasangan** di 4 kasus): median selisih harga satuan = **53.86%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **74.57%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 451.366.226 | -9.25% | 463.953.420 | -6.72% | -14.28% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 132.423.513 | +24.65% | 134.097.652 | +26.22% | +26.22% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 183.909.249 | -10.04% | 187.824.375 | -8.12% | -8.12% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 328.206.531 | -52.07% | 351.435.453 | -48.67% | -54.45% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 142.268.563 | +110.75% | 133.645.666 | +97.97% | +75.69% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 142.268.563 | +125.61% | 133.645.666 | +111.94% | +88.09% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 166.133.674 | +26.22% | 175.916.449 | +33.65% | — |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 176.494.314 | +11.51% | 188.054.493 | +18.81% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 167.646.217 | -24.94% | 161.118.776 | -27.87% | -35.98% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 167.646.217 | -22.01% | 161.118.776 | -25.05% | -33.48% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 150.208.204 | +39% | 142.457.096 | +31.82% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 167.643.979 | -28.4% | 178.776.868 | -23.65% | -29.84% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 167.643.979 | -23.75% | 178.776.868 | -18.69% | -25.28% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 199.596.122 | +9.55% | 207.774.795 | +14.04% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 421.942.676 | -8.79% | 433.310.319 | -6.33% | -13.92% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 388.129.414 | +0.23% | 382.035.971 | -1.34% | -12.44% |
| `rab-21b-pnp-120-gempa-padang` | `uji` | `rab_ahsp` | 407.592.070 | 388.129.414 | -4.78% | 382.035.971 | -6.27% | -16.82% |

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