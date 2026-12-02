# Laporan Backtest Terukur 3 Uji — 2026-12-02-faseE (`2026-12-02`)

- **Korpus aktif:** **15 kasus** (**9 kalibrasi** / **6 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2.1` (131 analisis, 64 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **0** (luas maks 78 m²).
- **Status referensi harga:** `terbit saat ini` = **0 entri** (seluruh 166 entri 2026-Q4 berstatus `draft`; BPS IKK = **BELUM**, IHPB = **BELUM**). Pada simulasi `(b)`, hanya **147 entri non-outlier** disimulasikan terbit.
- **Kecocokan kota korpus terhadap SSH 2026-Q4:** **0 dari 15 kasus** punya SSH Pemda lokal di 2026-Q4 (kota korpus berada di Minahasa Utara, Lombok Barat, Bogor, Medan, Banjarmasin, Pagar Alam, Pekanbaru, Samarinda; semuanya memakai fallback nasional/asumsi × `CONFIG.regionIndex`).

## 1. Ringkasan Skor (Headline Split `uji`, n = 6)

| Konfigurasi | Median Selisih Total (`uji`) | % Kasus ≤ 10% (`uji`) | MAPE Paket (`uji`) | Skor Backtest (60%) | Skor Rubrik (40%) | Skor Gabungan |
|---|---:|---:|---:|---:|---:|---:|
| **(a) Terbit saat ini** (0 terbit, asumsi) | 31.14% | 0% | 197.29% | 0 | 38.8 | **15.52** |
| **(b) Simulasi terbit 2026-Q4** (112 non-outlier) | 31.14% | 0% | 197.29% | 0 | 38.8 | **15.52** |

### Ringkasan Lintas Split & Jenis Dokumen (Config `(a)` vs `(b)`)

| Kelompok | n | Median Selisih `(a)` | % ≤10% `(a)` | MAPE Paket `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | MAPE Paket `(b)` |
|---|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 6 | 31.14% | 0% | 197.29% | 31.14% | 0% | 197.29% |
| Split `kalibrasi` | 9 | 88.11% | 0% | 186.83% | 88.11% | 0% | 186.83% |
| Gabungan semua aktif | 15 | 39.45% | 0% | 191.02% | 39.45% | 0% | 191.02% |
| Jenis `rab_ahsp` | 6 | 21.77% | 0% | 108.79% | 21.77% | 0% | 108.79% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 70.24% | 0% | 277.44% | 70.24% | 0% | 277.44% |
| Jenis `rab_kontraktor` | 3 | 88.11% | 0% | 182.61% | 88.11% | 0% | 182.61% |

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
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 608.313.903 | +22.3% | 608.313.903 | +22.3% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 213.578.106 | +101.03% | 213.578.106 | +101.03% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 284.191.494 | +39.02% | 284.191.494 | +39.02% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 414.601.745 | -39.45% | 414.601.745 | -39.45% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 228.976.586 | +239.19% | 228.976.586 | +239.19% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 228.976.586 | +263.12% | 228.976.586 | +263.12% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 259.576.718 | +97.22% | 259.576.718 | +97.22% |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 289.623.308 | +82.99% | 289.623.308 | +82.99% |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 264.943.748 | +18.62% | 264.943.748 | +18.62% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 264.943.748 | +23.25% | 264.943.748 | +23.25% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 238.815.914 | +120.99% | 238.815.914 | +120.99% |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 264.447.044 | +12.94% | 264.447.044 | +12.94% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 264.447.044 | +20.28% | 264.447.044 | +20.28% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 342.721.422 | +88.11% | 342.721.422 | +88.11% |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 571.651.319 | +23.58% | 571.651.319 | +23.58% |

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