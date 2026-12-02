# Laporan Backtest Terukur 3 Uji — 2026-12-02-faseFG (`2026-12-02`)

- **Korpus aktif:** **15 kasus** (**9 kalibrasi** / **6 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (131 analisis, 64 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **0** (luas maks 78 m²).
- **Status referensi harga:** `terbit saat ini` = **0 entri** (seluruh 166 entri 2026-Q4 berstatus `draft`; BPS IKK = **BELUM**, IHPB = **BELUM**). Pada simulasi `(b)`, hanya **147 entri non-outlier** disimulasikan terbit.
- **Kecocokan kota korpus terhadap SSH 2026-Q4:** **0 dari 15 kasus** punya SSH Pemda lokal di 2026-Q4 (kota korpus berada di Minahasa Utara, Lombok Barat, Bogor, Medan, Banjarmasin, Pagar Alam, Pekanbaru, Samarinda; semuanya memakai fallback nasional/asumsi × `CONFIG.regionIndex`).

## 1. Ringkasan Skor (Headline Split `uji`, n = 6)

| Konfigurasi | Median Selisih Total (`uji`) | % Kasus ≤ 10% (`uji`) | MAPE Paket (`uji`) | Dalam P10–P90 (`uji`) | Lebar P10–P90 | Skor Backtest (60%) | Skor Rubrik (40%) | Skor Gabungan |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **(a) Terbit saat ini** (0 terbit, asumsi) | 19.14% | 16.67% | 197.29% | 50% | 40.89% | 20.04 | 38.8 | **27.54** |
| **(b) Simulasi terbit 2026-Q4** (147 non-outlier) | 19.14% | 16.67% | 197.29% | 50% | 40.89% | 20.04 | 38.8 | **27.54** |

- **Tingkat Kepercayaan Tercapai:** **BELUM T1** (gabungan 40% kasus jatuh dalam rentang P10–P90, lebar median 40.9%).
- **3 Penyebab Terbesar Target T1 Belum Tercapai:**
  - 1) Referensi harga resmi terbit = 0 entri (166 entri 2026-Q4 masih draft) dan BPS IKK + IHPB BELUM diunduh/diimpor sehingga seluruh kota memakai asumsi nasional × CONFIG.regionIndex (Uji 2 selisih harga satuan = 70.93%).
  - 2) 0 dari 15 kota korpus benchmark punya SSH Pemda lokal dan 0 kasus rumah > 90 m² (luas maks 78 m²), serta diperlukan >= 5 proyek realisasi nyata per daerah untuk kalibrasi T3.
  - 3) Selisih volume bawaan saat geometri proyek tidak memiliki denah/ketinggian ruang terkonfirmasi (Uji 1 non-struktur = 16.81% vs target <= 7%, struktur = 47.25%).

### Ringkasan Lintas Split & Jenis Dokumen (Config `(a)` vs `(b)`)

| Kelompok | n | Median Selisih `(a)` | % ≤10% `(a)` | MAPE Paket `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | MAPE Paket `(b)` |
|---|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 6 | 19.14% | 16.67% | 197.29% | 19.14% | 16.67% | 197.29% |
| Split `kalibrasi` | 9 | 70.89% | 22.22% | 186.83% | 70.89% | 22.22% | 186.83% |
| Gabungan semua aktif | 15 | 45% | 20% | 191.02% | 45% | 20% | 191.02% |
| Jenis `rab_ahsp` | 6 | 10.6% | 50% | 108.79% | 10.6% | 50% | 108.79% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 63.81% | 0% | 277.44% | 63.81% | 0% | 277.44% |
| Jenis `rab_kontraktor` | 3 | 70.89% | 0% | 182.61% | 70.89% | 0% | 182.61% |

> **Mengapa `(a)` dan `(b)` hanya berbeda sedikit?** Karena (1) tidak satu pun dari 8 kota/kabupaten korpus benchmark terwakili oleh 6 dokumen SSH 2026-Q4 (Semarang, Yogyakarta, Depok, Kab. Bandung, Cimahi, Malang), dan (2) **BPS IKK belum tersedia**, sehingga referensi nasional `2026-Q4` (31 entri) tetap memakai pengali indeks wilayah `CONFIG.regionIndex` yang masih asumsi, serta ~18 komponen paket jadi/upah operator tidak tercakup oleh referensi nasional.

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **5 kasus** (**77 pasangan item**): median selisih absolut volume keseluruhan = **28.76%**, rata-rata = **52.48%**.
- **Non-struktur** (58 pasangan; split `uji` 23 pasangan): median keseluruhan = **16.81%** (split `uji` = **25%**).
- **Struktur & tanah** (19 pasangan; split `uji` 9 pasangan): median keseluruhan = **47.25%** (split `uji` = **57.95%**).

## 3. Uji 2 — Akurasi Harga Satuan Item

- Default (komponen asumsi, **36 pasangan** di 2 kasus): median selisih harga satuan = **70.93%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **61.89%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` |
|---|---|---|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 557.080.446 | +12% | 557.080.446 | +12% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 194.020.755 | +82.62% | 194.020.755 | +82.62% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 258.148.278 | +26.28% | 258.148.278 | +26.28% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 376.569.049 | -45% | 376.569.049 | -45% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 208.001.321 | +208.12% | 208.001.321 | +208.12% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 208.001.321 | +229.86% | 208.001.321 | +229.86% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 237.728.513 | +80.62% | 237.728.513 | +80.62% |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 263.075.541 | +66.21% | 263.075.541 | +66.21% |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 240.646.103 | +7.74% | 240.646.103 | +7.74% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 240.646.103 | +11.95% | 240.646.103 | +11.95% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 216.914.267 | +100.72% | 216.914.267 | +100.72% |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 240.195.536 | +2.58% | 240.195.536 | +2.58% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 240.195.536 | +9.25% | 240.195.536 | +9.25% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 311.344.198 | +70.89% | 311.344.198 | +70.89% |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 523.480.982 | +13.16% | 523.480.982 | +13.16% |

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