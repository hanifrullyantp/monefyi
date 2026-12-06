# Laporan Backtest Terukur 3 Uji — kalibrasi-latest (`2026-12-06`)

- **Mode eksekusi:** `kalibrasi` (hanya mengevaluasi split `kalibrasi`; split `uji` tidak dievaluasi dan `UJI-LOG.md` tidak disentuh).
- **Korpus aktif (kalibrasi):** **10 kasus** (**10 kalibrasi** / **0 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (137 analisis, 72 workItems).
- **Sebaran:** 2 lantai = 2 kasus (`rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **1** (`rab-21a-pnp-120-konvensional-padang`, luas maks 120 m²).
- **Referensi harga & indeks resmi:** Config `(a)` memakai fallback asumsi × IKK BPS 2025; Config `(b)` mengaktifkan **253 entri non-outlier `2026-Q4`** (47 komponen nasional ternormalisasi IKK + 8 daerah SSH) + **552 entri BPS IKK 2025** + **16 titik BPS IHPB 2023–2026**.
- **Tanggal acuan harga seragam (`unifiedRefDate`):** `2026-11` (eskalasi IHPB BPS di engine hanya diterapkan pada komponen `bahan`; perbandingan `ihpbAdjusted` untuk dokumen `tahunHarga >= 2023` memakai acuan seragam `2026-11`, sementara dokumen `< 2023` dilaporkan terpisah tanpa ekstrapolasi).
- **Kecocokan wilayah korpus:** IKK BPS 2025 cocok = **10/10 kasus**; SSH Pemda lokal 2026-Q4 = **1/10 kasus** (Banjarmasin).

## 1. Ringkasan Skor (Split `kalibrasi`, n = 10)

| Konfigurasi | Median Selisih Total (`kalibrasi`) | % ≤ 10% | % ≤ 15% | Outlier Ekstrem (>+40%/<-30%) | MAPE Paket | Dalam P10–P90 | Lebar P10–P90 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **(a) Baseline tanpa referensi 2026-Q4** (+ IKK 2025) | 25.58% | 30% | 30% | 2 | 97.3% | 30% | 40.35% |
| **(b) Referensi 2026-Q4 aktif** (253 non-outlier + IKK 2025 + IHPB) | 27.05% | 20% | 30% | 2 | 100.66% | 30% | 38.53% |

- **Outlier Ekstrem Config `(b)` (`kalibrasi`, >+40% atau <-30%):** `rab-04-umt-bogor-2lt` (-48.67%), `rab-06a-polmed-tipe30-tunggal-medan` (+97.97%)
- **Rincian Skor Rubrik Config `(b)` (89.57/100):** Katalog SE 47 = 100, IKK BPS 2025 = 100, IHPB BPS = 96, Referensi Harga 2026-Q4 = 74.83, Takeoff QS & Korpus >90m² = 65.62, Audit & Profil Komersial = 94.
- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (Config `(b)`: uji 0% dalam P10–P90, gabungan 30%, lebar median 38.53%).
- **Gap Menuju Tier Lebih Tinggi:**
  - 1) Selisih harga historis lintas tahun (korpus 2014–2026 vs referensi 2026-Q4) dan variasi cakupan SSH Pemda lokal (1/10 kasus punya SSH Pemda lokal; selebihnya memakai 47 komponen nasional × IKK BPS 2025).
  - 2) Diperlukan >= 5 proyek realisasi nyata per daerah pada modul Actuals untuk kalibrasi T3/T4 (saat ini korpus aktif memiliki 10 kasus teoretis & 1 kasus > 90 m²).
  - 3) Selisih volume bawaan saat proyek belum memiliki konfirmasi denah/ketinggian ruang (Uji 1 non-struktur = 13.09% vs target <= 7%, struktur = 60.06%).

### Ringkasan Lintas Split, Sub-grup Ukuran/Tahun, Jenis Dokumen & Penyesuaian IHPB BPS (`tahunHarga >= 2023`)

| Kelompok | n | Median Selisih `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | % ≤15% `(b)` | Outlier Ekstrem `(b)` | MAPE Paket `(b)` | n IHPB ≥2023 | Median `(b)` Terskala IHPB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Split `kalibrasi` | 10 | 25.58% | 27.05% | 20% | 30% | 2 | 100.66% | 7 | 29.84% |
| Gabungan aktif | 10 | 25.58% | 27.05% | 20% | 30% | 2 | 100.66% | 7 | 29.84% |
| Gabungan: Luas `<= 45 m²` | 6 | 27.31% | 29.85% | 0% | 0% | 1 | 121.24% | 4 | 32.91% |
| Gabungan: Luas `<= 60 m²` | 7 | 26.22% | 27.87% | 0% | 14.29% | 1 | 112.99% | 4 | 32.91% |
| Gabungan: Luas `> 90 m²` | 1 | 0.23% | 1.34% | 100% | 100% | 0 | 34.46% | 1 | 12.44% |
| Gabungan: Tahun `< 2023` | 3 | 26.22% | 31.82% | 0% | 33.33% | 0 | 107.47% | 0 | — |
| Gabungan: Tahun `>= 2023` | 7 | 24.94% | 26.22% | 28.57% | 28.57% | 2 | 97.74% | 7 | 29.84% |
| Jenis `rab_ahsp` | 4 | 25.58% | 25.76% | 25% | 25% | 0 | 78.28% | 3 | 29.84% |
| Jenis `komparasi_rab_vs_aktual` | 3 | 52.07% | 48.67% | 0% | 0% | 2 | 142.04% | 3 | 54.45% |
| Jenis `rab_kontraktor` | 3 | 9.55% | 14.04% | 33.33% | 66.67% | 0 | 89.1% | 1 | 13.92% |

> **Catatan IHPB BPS (acuan tunggal `2026-11`):** Penyesuaian waktu hanya dihitung secara resmi ke tanggal acuan seragam `2026-11` untuk kasus dengan `tahunHarga >= 2023` (dalam cakupan seri BPS IHPB basis `2023=100`, `2026-11 = 113,49`); dokumen tahun `<= 2022` (`rab-07`, `rab-17`, `rab-19`) tidak diekstrapolasi dan dilaporkan terpisah pada baris `Tahun < 2023` secara mentah (`raw`).

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **4 kasus** (**59 pasangan item**): median selisih absolut volume keseluruhan = **16.57%**, rata-rata = **28.73%**.
- **Non-struktur** (44 pasangan; split `uji` 0 pasangan): median keseluruhan = **13.09%** (split `uji` = **0%**).
- **Struktur & tanah** (15 pasangan; split `uji` 0 pasangan): median keseluruhan = **60.06%** (split `uji` = **0%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Referensi 2026-Q4 + IKK BPS 2025 (**51 pasangan** di 3 kasus): median selisih harga satuan = **57.42%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **74.57%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` | Selisih `(b)` IHPB |
|---|---|---|---:|---:|---:|---:|---:|---:|
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 132.423.513 | +24.65% | 134.097.652 | +26.22% | +26.22% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 328.206.531 | -52.07% | 351.435.453 | -48.67% | -54.45% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 142.268.563 | +110.75% | 133.645.666 | +97.97% | +75.69% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 166.133.674 | +26.22% | 175.916.449 | +33.65% | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 167.646.217 | -24.94% | 161.118.776 | -27.87% | -35.98% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 150.208.204 | +39% | 142.457.096 | +31.82% | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 167.643.979 | -28.4% | 178.776.868 | -23.65% | -29.84% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 199.596.122 | +9.55% | 207.774.795 | +14.04% | — |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 421.942.676 | -8.79% | 433.310.319 | -6.33% | -13.92% |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | `rab_ahsp` | 387.223.000 | 388.129.414 | +0.23% | 382.035.971 | -1.34% | -12.44% |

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