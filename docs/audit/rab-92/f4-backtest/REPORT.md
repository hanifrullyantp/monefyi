# Laporan Backtest Terukur 3 Uji — f4-backtest (`2026-12-06`)

- **Mode eksekusi:** `full` · **Fase:** `F4` · **UJI-HASH:** `c9686d15` · **Alasan:** Validasi F4 perbaikan geometri takeoff struktur & non-struktur berbasis denah
- **Korpus aktif (full):** **17 kasus** (**10 kalibrasi** / **7 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (137 analisis, 72 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **2** (`rab-21a-pnp-120-konvensional-padang`, `rab-21b-pnp-120-gempa-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **253 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Tanggal acuan harga seragam (`unifiedRefDate`):** `2026-11` (eskalasi IHPB BPS di engine hanya diterapkan pada komponen `bahan`; perbandingan `ihpbAdjusted` untuk dokumen `tahunHarga >= 2023` memakai acuan seragam `2026-11`, sementara dokumen `< 2023` dilaporkan terpisah tanpa ekstrapolasi).
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **17/17 kasus**; SSH Pemda lokal 2026-Q4 = **2/17 kasus** (Banjarmasin, Banjarmasin).

## 1. Ringkasan Skor (Split `uji`, n = 7)

| Konfigurasi | Median Selisih Total (`uji`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 9.18% | 57.14% | 57.14% | 1 | 118% | 57.14% | 40.31% |
| **(b) Referensi 2026-Q4 aktif** (253 non-outlier + IKK 2025 + IHPB) | 14.96% | 42.86% | 57.14% | 1 | 120.13% | 71.43% | 38% |

- **Outlier Ekstrem Config `(b)` (`uji`, >+40% atau <-30%):** `rab-06b-polmed-tipe30-kopel-medan` (+121.67%)
- **Rincian Skor Rubrik Config `(b)` (90.73/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 73.4, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 71.43% dalam P10–P90, gabungan 47.06%, lebar median 38.33%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (2/17 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 17 kasus teoretis & 2 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 11.26% vs target <= 7%, struktur = 23.17%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 7 | 9.18% | 14.96% | 42.86% | 57.14% | 1 | 120.13% | 6 | 18.86% |
| Split `kalibrasi` | 10 | 27.75% | 28.31% | 20% | 20% | 2 | 120.07% | 7 | 32.1% |
| Gabungan aktif | 17 | 20.48% | 20.15% | 29.41% | 35.29% | 3 | 120.1% | 13 | 26.62% |
| `uji`: Luas `<= 45 m²` (`smallUpTo45`) | 5 | 18.46% | 15.35% | 20% | 40% | 1 | 127.04% | 4 | 26.12% |
| `uji`: Luas `<= 60 m²` (`smallUpTo60`) | 5 | 18.46% | 15.35% | 20% | 40% | 1 | 127.04% | 4 | 26.12% |
| `uji`: Luas `> 90 m²` (`over90m2`) | 1 | 3.66% | 5.2% | 100% | 100% | 0 | 28.08% | 1 | 15.87% |
| `uji`: Tahun `< 2023` (`pre2023`) | 1 | 9.18% | 15.35% | 0% | 0% | 0 | 90.11% | 0 | — |
| `uji`: Tahun `>= 2023` (`ihpb2023Plus`) | 6 | 13.57% | 10.85% | 50% | 66.67% | 1 | 125.14% | 6 | 18.86% |
| Gabungan: Luas `<= 45 m²` | 11 | 25.33% | 24.51% | 9.09% | 18.18% | 2 | 136.14% | 8 | 31.24% |
| Gabungan: Luas `<= 60 m²` | 12 | 23.42% | 23.04% | 8.33% | 16.67% | 2 | 129.57% | 8 | 31.24% |
| Gabungan: Luas `> 90 m²` | 2 | 2.54% | 2.71% | 100% | 100% | 0 | 26% | 2 | 13.66% |
| Gabungan: Tahun `< 2023` | 4 | 21.2% | 26.71% | 0% | 0% | 0 | 103.46% | 0 | — |
| Gabungan: Tahun `>= 2023` | 13 | 20.48% | 20.15% | 38.46% | 46.15% | 3 | 125.22% | 13 | 26.62% |
| Jenis `rab_ahsp` | 8 | 19.47% | 17.75% | 25% | 37.5% | 0 | 68% | 6 | 24.24% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 40.51% | 39.7% | 33.33% | 33.33% | 3 | 191.01% | 6 | 42.66% |
| Jenis `rab_kontraktor` | 3 | 10.75% | 15.32% | 33.33% | 33.33% | 0 | 117.21% | 1 | 11.33% |

> **Catatan IHPB BPS (acuan tunggal `2026-11`):** Penyesuaian waktu hanya dihitung secara resmi ke tanggal acuan seragam `2026-11` untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100`, `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan terpisah pada baris `Tahun < 2023` secara mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **7 kasus** (**105 pasangan item**): median selisih absolut volume keseluruhan = **12.44%**, rata-rata = **22.32%**.
- **Non-struktur** (76 pasangan; split `uji` 32 pasangan): median keseluruhan = **11.26%** (split `uji` = **13.54%**).
- **Struktur & tanah** (29 pasangan; split `uji` 14 pasangan): median keseluruhan = **23.17%** (split `uji` = **31.28%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**66 pasangan** di 4 kasus): median selisih harga satuan = **53.86%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **74.57%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 464.522.802 | -6.61% | 478.146.056 | -3.87% | -11.66% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 138.294.989 | +30.17% | 140.343.000 | +32.1% | +32.1% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 186.690.653 | -8.68% | 190.660.972 | -6.74% | -6.74% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 336.534.715 | -50.85% | 360.907.302 | -47.29% | -53.22% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 148.695.554 | +120.27% | 139.783.106 | +107.06% | +83.76% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 148.695.554 | +135.81% | 139.783.106 | +121.67% | +96.73% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 173.264.360 | +31.64% | 183.081.952 | +39.1% | — |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 172.805.284 | +9.18% | 182.578.118 | +15.35% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 175.290.057 | -21.52% | 168.622.336 | -24.51% | -33% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 175.290.057 | -18.46% | 168.622.336 | -21.56% | -30.38% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 157.209.946 | +45.47% | 149.198.132 | +38.06% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 174.839.490 | -25.33% | 186.972.578 | -20.15% | -26.62% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 174.839.490 | -20.48% | 186.972.578 | -14.96% | -21.85% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 201.772.672 | +10.75% | 210.098.516 | +15.32% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 434.067.113 | -6.17% | 446.361.058 | -3.51% | -11.33% |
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