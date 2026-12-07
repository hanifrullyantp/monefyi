# Laporan Backtest Terukur 3 Uji — f5-backtest (`2026-12-06`)

- **Mode eksekusi:** `full` · **Fase:** `F5` · **UJI-HASH:** `c9686d15` · **Alasan:** Validasi F5 kalibrasi ketidakpastian Monte Carlo P10-P90 berbasis MAD residual kalibrasi
- **Korpus aktif (full):** **17 kasus** (**10 kalibrasi** / **7 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (137 analisis, 72 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **2** (`rab-21a-pnp-120-konvensional-padang`, `rab-21b-pnp-120-gempa-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **253 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Tanggal acuan harga seragam (`unifiedRefDate`):** `2026-11` (eskalasi IHPB BPS di engine hanya diterapkan pada komponen `bahan`; perbandingan `ihpbAdjusted` untuk dokumen `tahunHarga >= 2023` memakai acuan seragam `2026-11`, sementara dokumen `< 2023` dilaporkan terpisah tanpa ekstrapolasi).
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **17/17 kasus**; SSH Pemda lokal 2026-Q4 = **2/17 kasus** (Banjarmasin, Banjarmasin).

## 1. Ringkasan Skor (Split `uji`, n = 7)

| Konfigurasi | Median Selisih Total (`uji`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 8.97% | 57.14% | 57.14% | 1 | 118.48% | 85.71% | 61.02% |
| **(b) Referensi 2026-Q4 aktif** (253 non-outlier + IKK 2025 + IHPB) | 14.73% | 42.86% | 57.14% | 1 | 120.64% | 85.71% | 59.9% |

- **Outlier Ekstrem Config `(b)` (`uji`, >+40% atau <-30%):** `rab-06b-polmed-tipe30-kopel-medan` (+122.41%)
- **Rincian Skor Rubrik Config `(b)` (89.98/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 68.38, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 85.71% dalam P10–P90, gabungan 70.59%, lebar median 59.9%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (2/17 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 17 kasus teoretis & 2 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 12.44% vs target <= 7%, struktur = 23.17%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 7 | 8.97% | 14.73% | 42.86% | 57.14% | 1 | 120.64% | 6 | 18.76% |
| Split `kalibrasi` | 10 | 27.86% | 28.41% | 20% | 30% | 2 | 121.09% | 7 | 32.53% |
| Gabungan aktif | 17 | 20.25% | 19.93% | 29.41% | 41.18% | 3 | 120.91% | 13 | 26.42% |
| `uji`: Luas `<= 45 m²` (`smallUpTo45`) | 5 | 18.22% | 15.14% | 20% | 40% | 1 | 127.6% | 4 | 25.91% |
| `uji`: Luas `<= 60 m²` (`smallUpTo60`) | 5 | 18.22% | 15.14% | 20% | 40% | 1 | 127.6% | 4 | 25.91% |
| `uji`: Luas `> 90 m²` (`over90m2`) | 1 | 3.66% | 5.2% | 100% | 100% | 0 | 28.08% | 1 | 15.87% |
| `uji`: Tahun `< 2023` (`pre2023`) | 1 | 8.97% | 15.14% | 0% | 0% | 0 | 87.69% | 0 | — |
| `uji`: Tahun `>= 2023` (`ihpb2023Plus`) | 6 | 13.53% | 10.82% | 50% | 66.67% | 1 | 126.13% | 6 | 18.76% |
| Gabungan: Luas `<= 45 m²` | 11 | 25.11% | 24.28% | 9.09% | 18.18% | 2 | 137.29% | 8 | 31.36% |
| Gabungan: Luas `<= 60 m²` | 12 | 23.2% | 22.81% | 8.33% | 25% | 2 | 130.54% | 8 | 31.36% |
| Gabungan: Luas `> 90 m²` | 2 | 2.54% | 2.71% | 100% | 100% | 0 | 26% | 2 | 13.66% |
| Gabungan: Tahun `< 2023` | 4 | 21.2% | 26.81% | 0% | 25% | 0 | 103.63% | 0 | — |
| Gabungan: Tahun `>= 2023` | 13 | 20.25% | 19.93% | 38.46% | 46.15% | 3 | 126.22% | 13 | 26.42% |
| Jenis `rab_ahsp` | 8 | 19.24% | 17.54% | 25% | 37.5% | 0 | 68.32% | 6 | 24.03% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 40.83% | 40.02% | 33.33% | 33.33% | 3 | 192.48% | 6 | 42.97% |
| Jenis `rab_kontraktor` | 3 | 10.38% | 14.95% | 33.33% | 66.67% | 0 | 117.99% | 1 | 11.6% |

> **Catatan IHPB BPS (acuan tunggal `2026-11`):** Penyesuaian waktu hanya dihitung secara resmi ke tanggal acuan seragam `2026-11` untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100`, `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan terpisah pada baris `Tahun < 2023` secara mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **7 kasus** (**105 pasangan item**): median selisih absolut volume keseluruhan = **14.29%**, rata-rata = **22.68%**.
- **Non-struktur** (76 pasangan; split `uji` 32 pasangan): median keseluruhan = **12.44%** (split `uji` = **15.65%**).
- **Struktur & tanah** (29 pasangan; split `uji` 14 pasangan): median keseluruhan = **23.17%** (split `uji` = **31.28%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**66 pasangan** di 4 kasus): median selisih harga satuan = **53.86%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **74.57%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 463.140.264 | -6.89% | 476.770.092 | -4.15% | -11.92% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 138.754.239 | +30.6% | 140.798.098 | +32.53% | +32.53% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 186.354.128 | -8.84% | 190.328.321 | -6.9% | -6.9% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 335.065.890 | -51.06% | 359.424.577 | -47.51% | -53.41% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 149.176.861 | +120.98% | 140.250.887 | +107.76% | +84.38% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 149.176.861 | +136.57% | 140.250.887 | +122.41% | +97.39% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 173.769.534 | +32.02% | 183.583.072 | +39.48% | — |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 172.468.759 | +8.97% | 182.245.033 | +15.14% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 175.799.824 | -21.29% | 169.119.894 | -24.28% | -32.8% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 175.799.824 | -18.22% | 169.119.894 | -21.33% | -30.18% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 157.669.196 | +45.9% | 149.644.848 | +38.47% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 175.349.257 | -25.11% | 187.484.620 | -19.93% | -26.42% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 175.349.257 | -20.25% | 187.484.620 | -14.73% | -21.64% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 201.099.622 | +10.38% | 209.428.974 | +14.95% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 432.684.575 | -6.47% | 444.985.093 | -3.81% | -11.6% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 392.686.160 | +1.41% | 386.405.922 | -0.21% | -11.44% |
| `rab-21b-pnp-120-gempa-padang` | `uji` | `rab_ahsp` | 407.592.070 | 392.686.160 | -3.66% | 386.405.922 | -5.2% | -15.87% |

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