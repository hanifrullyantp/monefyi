# Laporan Backtest Terukur 3 Uji — Fase B+C (`2026-12-02`)

- **Korpus aktif:** **15 kasus** (**9 kalibrasi** / **6 uji**, headline resmi = split **`uji`**).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **0** (luas maks 78 m²).
- **Status referensi harga:** `terbit saat ini` = **0 entri** (seluruh 128 entri 2026-Q4 berstatus `draft`; BPS IKK = **BELUM**, IHPB = **BELUM**). Pada simulasi `(b)`, hanya **112 entri non-outlier** (`draft` minus 16 outlier) disimulasikan terbit.
- **Kecocokan kota korpus terhadap SSH 2026-Q4:** **0 dari 15 kasus** punya SSH Pemda lokal di 2026-Q4 (kota korpus berada di Minahasa Utara, Lombok Barat, Bogor, Medan, Banjarmasin, Pagar Alam, Pekanbaru, Samarinda; semuanya memakai fallback nasional/asumsi × `CONFIG.regionIndex`).

## 1. Ringkasan Skor (Headline Split `uji`, n = 6)

| Konfigurasi | Median Selisih Total (`uji`) | % Kasus ≤ 10% (`uji`) | MAPE Paket (`uji`) | Skor Backtest (60%) | Skor Rubrik (40%) | Skor Gabungan |
|---|---:|---:|---:|---:|---:|---:|
| **(a) Terbit saat ini** (0 terbit, asumsi) | 11.97% | 50% | 115.48% | 40.71 | 38.8 | **39.94** |
| **(b) Simulasi terbit 2026-Q4** (112 non-outlier) | 11.97% | 50% | 115.48% | 40.71 | 38.8 | **39.94** |

### Ringkasan Lintas Split & Jenis Dokumen (Config `(a)` vs `(b)`)

| Kelompok | n | Median Selisih `(a)` | % ≤10% `(a)` | MAPE Paket `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | MAPE Paket `(b)` |
|---|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 6 | 11.97% | 50% | 115.48% | 11.97% | 50% | 115.48% |
| Split `kalibrasi` | 9 | 59.52% | 33.33% | 126.23% | 59.52% | 33.33% | 126.23% |
| Gabungan semua aktif | 15 | 53.16% | 40% | 121.93% | 53.16% | 40% | 121.93% |
| Jenis `rab_ahsp` | 6 | 4.37% | 66.67% | 93.65% | 4.37% | 66.67% | 93.65% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 62.7% | 16.67% | 160.81% | 62.7% | 16.67% | 160.81% |
| Jenis `rab_kontraktor` | 3 | 59.52% | 33.33% | 100.73% | 59.52% | 33.33% | 100.73% |

> **Mengapa `(a)` dan `(b)` hanya berbeda sedikit?** Karena (1) tidak satu pun dari 8 kota/kabupaten korpus benchmark terwakili oleh 6 dokumen SSH 2026-Q4 (Semarang, Yogyakarta, Depok, Kab. Bandung, Cimahi, Malang), dan (2) **BPS IKK belum tersedia**, sehingga referensi nasional `2026-Q4` (31 entri) tetap memakai pengali indeks wilayah `CONFIG.regionIndex` yang masih asumsi, serta ~18 komponen paket jadi/upah operator tidak tercakup oleh referensi nasional.

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **5 kasus** (**77 pasangan item**): median selisih absolut volume = **28.35%**, rata-rata = **50.62%**.

## 3. Uji 2 — Akurasi Harga Satuan Item

- Default (komponen asumsi, **34 pasangan** di 2 kasus): median selisih harga satuan = **67.85%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **16 pasangan**): median selisih harga satuan = **59.29%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` |
|---|---|---|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 470.585.587 | -5.39% | 470.585.587 | -5.39% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 182.991.668 | +72.24% | 182.991.668 | +72.24% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 242.330.510 | +18.54% | 242.330.510 | +18.54% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 320.711.484 | -53.16% | 320.711.484 | -53.16% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 196.362.630 | +190.88% | 196.362.630 | +190.88% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 196.362.630 | +211.4% | 196.362.630 | +211.4% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 222.249.170 | +68.86% | 222.249.170 | +68.86% |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 242.884.410 | +53.46% | 242.884.410 | +53.46% |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 226.442.531 | +1.38% | 226.442.531 | +1.38% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 226.442.531 | +5.34% | 226.442.531 | +5.34% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 204.069.967 | +88.84% | 204.069.967 | +88.84% |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 226.179.565 | -3.4% | 226.179.565 | -3.4% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 226.179.565 | +2.87% | 226.179.565 | +2.87% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 290.637.619 | +59.52% | 290.637.619 | +59.52% |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 443.660.776 | -4.09% | 443.660.776 | -4.09% |

## 5. Top Item Hilang / Tidak Terpetakan (`item-hilang.json`)

| Peringkat | Kategori / Item | Kasus | Total Nilai Tercatat (Rp) | Catatan |
|---:|---|---:|---:|---|
| 1 | Paket sumber "eksternal" tidak memiliki pasangan di engine | 1 | 60.719.695 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 2 | Paket sumber "lain_lain" tidak memiliki pasangan di engine | 3 | 23.942.278 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 3 | Railing tangga & railing balkon | 1 | 7.925.500 | Komponen finishing 2 lantai; belum terwakili workItem terpisah. |
| 4 | Paket sumber "eksterior" tidak memiliki pasangan di engine | 2 | 6.265.016 | Tidak ada workItem/paket eksterior/luar bangunan atau belum terpetakan di engine. |
| 5 | Lantai kerja, batu kosong/aanstamping, & urugan pasir bawah pondasi | 1 | 4.403.556 | Temuan D-02: terhitung di BOQ nyata, belum ada di workItems aktif. |
| 6 | Lantai kerja / rabat beton bawah lantai | 1 | 2.629.601 | Temuan D-02. |
| 7 | Meja dapur beton / pilar fasad | 1 | 2.069.552 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |
| 8 | Elemen fasad/talang beton/kanopi/ruang luar | 1 | 1.516.226 | Temuan D-02 (eksterior/kanopi/drainase). |
| 9 | Nok genteng metal | 1 | 1.216.428 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |
| 10 | Pek. List Profil Gypsum | 1 | 1.112.618 | Ada di BOQ nyata, belum ada workItem khusus di katalog SE 47 app. |