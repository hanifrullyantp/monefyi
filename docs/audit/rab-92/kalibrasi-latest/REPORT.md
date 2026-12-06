# Laporan Backtest Terukur 3 Uji — kalibrasi-latest (`2026-12-06`)

- **Mode eksekusi:** `kalibrasi` (hanya mengevaluasi split `kalibrasi`; split `uji` tidak dievaluasi dan `UJI-LOG.md` tidak disentuh).
- **Korpus aktif (kalibrasi):** **10 kasus** (**10 kalibrasi** / **0 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (134 analisis, 67 workItems).
- **Sebaran:** 2 lantai = 2 kasus (`rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **1** (`rab-21a-pnp-120-konvensional-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **243 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **10/10 kasus**; SSH Pemda lokal 2026-Q4 = **1/10 kasus** (Banjarmasin).

## 1. Ringkasan Skor (Split `kalibrasi`, n = 10)

| Konfigurasi | Median Selisih Total (`kalibrasi`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 52.25% | 30% | 30% | 6 | 123.24% | 30% | 39.9% |
| **(b) Referensi 2026-Q4 aktif** (243 non-outlier + IKK 2025 + IHPB) | 56.06% | 30% | 30% | 6 | 131.48% | 30% | 39.81% |

- **Outlier Ekstrem Config `(b)` (`kalibrasi`, >+40% atau <-30%):** `rab-03a-itka-tipe28-lombok` (+76.84%), `rab-04-umt-bogor-2lt` (-43.08%), `rab-06a-polmed-tipe30-tunggal-medan` (+175.71%), `rab-07-poliban-36-banjarmasin` (+84.54%), `rab-17-uir-36-pekanbaru` (+84.85%), `rab-19-unsrat-60-greenhill-minut` (+69.03%)
- **Rincian Skor Rubrik Config `(b)` (87.97/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 55, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 0% dalam P10–P90, gabungan 30%, lebar median 39.81%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (1/10 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 10 kasus teoretis & 1 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 16.57% vs target <= 7%, struktur = 53.64%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `kalibrasi` | 10 | 52.25% | 56.06% | 30% | 30% | 6 | 131.48% | 7 | 14.73% |
| Gabungan aktif | 10 | 52.25% | 56.06% | 30% | 30% | 6 | 131.48% | 7 | 14.73% |
| Gabungan: Luas `<= 45 m²` | 6 | 68.07% | 80.69% | 33.33% | 33.33% | 4 | 163.7% | 4 | 43.78% |
| Gabungan: Luas `<= 60 m²` | 7 | 67.46% | 76.84% | 28.57% | 28.57% | 5 | 153.6% | 4 | 43.78% |
| Gabungan: Luas `> 90 m²` | 1 | 25.67% | 29.28% | 0% | 0% | 0 | 47.75% | 1 | 14.73% |
| Gabungan: Tahun `< 2023` | 3 | 68.67% | 84.54% | 0% | 0% | 3 | 150.95% | 0 | — |
| Gabungan: Tahun `>= 2023` | 7 | 25.67% | 29.28% | 42.86% | 42.86% | 3 | 123.13% | 7 | 14.73% |
| Jenis `rab_ahsp` | 4 | 14.93% | 18.01% | 50% | 50% | 1 | 99.32% | 3 | 10.72% |
| Jenis `komparasi_rab_vs_aktual` | 3 | 67.46% | 76.84% | 0% | 0% | 3 | 191.54% | 3 | 76.84% |
| Jenis `rab_kontraktor` | 3 | 55.35% | 69.03% | 33.33% | 33.33% | 2 | 114.29% | 1 | 5.74% |

> **Catatan IHPB BPS:** Penyesuaian waktu hanya dihitung secara resmi untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100` s.d. `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-08`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **4 kasus** (**59 pasangan item**): median selisih absolut volume keseluruhan = **21.07%**, rata-rata = **40.61%**.
- **Non-struktur** (44 pasangan; split `uji` 0 pasangan): median keseluruhan = **16.57%** (split `uji` = **0%**).
- **Struktur & tanah** (15 pasangan; split `uji` 0 pasangan): median keseluruhan = **53.64%** (split `uji` = **0%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**51 pasangan** di 3 kasus): median selisih harga satuan = **64.9%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **76.7%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 177.914.215 | +67.46% | 187.875.487 | +76.84% | +76.84% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 348.194.699 | -49.15% | 389.713.636 | -43.08% | -49.49% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 190.204.699 | +181.75% | 186.126.175 | +175.71% | +144.69% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 222.006.790 | +68.67% | 242.896.051 | +84.54% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 224.333.127 | +0.44% | 224.701.175 | +0.6% | -10.72% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 202.102.492 | +87.02% | 199.765.024 | +84.85% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 224.330.889 | -4.19% | 249.900.801 | +6.73% | -1.92% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 283.026.908 | +55.35% | 307.951.885 | +69.03% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 442.983.876 | -4.24% | 474.498.628 | +2.57% | -5.74% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 486.639.464 | +25.67% | 500.615.026 | +29.28% | +14.73% |

## 5. Top Item Hilang / Tidak Terpetakan (`item-hilang.json`)

| Peringkat | Kategori / Item | Kasus | Total Nilai Tercatat (Rp) | Catatan |
|---:|---|---:|---:|---|
| 1 | Paket sumber "eksternal" tidak memiliki pasangan di engine | 1 | 60.719.695 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 2 | Paket sumber "lain_lain" tidak memiliki pasangan di engine | 2 | 22.953.860 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 3 | Railing tangga & railing balkon | 1 | 4.900.000 | Komponen finishing 2 lantai; belum terwakili workItem terpisah. |
| 4 | Meja dapur beton / pilar fasad | 1 | 2.069.552 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |
| 5 | Elemen fasad/talang beton/kanopi/ruang luar | 1 | 1.516.226 | Temuan D-02 (eksterior/kanopi/drainase). |
| 6 | Lantai kerja, batu kosong/aanstamping, & urugan pasir bawah pondasi | 1 | 1.197.120 | Temuan D-02: terhitung di BOQ nyata, belum ada di workItems aktif. |
| 7 | Pek. Plat Beton tbl 7 cm camp 1:2:3 | 1 | 1.010.313 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |