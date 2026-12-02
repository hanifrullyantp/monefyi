# Laporan Backtest Terukur 3 Uji — 2026-12-02-faseD (`2026-12-02`)

- **Korpus aktif:** **15 kasus** (**9 kalibrasi** / **6 uji**, headline resmi = split **`uji`**).
- **Katalog aktif:** `SE-47-2026-v2` (123 analisis, 38 workItems).
- **Sebaran:** 2 lantai = 3 kasus (`rab-01-unsrat-tipe78-2lt`, `rab-04-umt-bogor-2lt`, `rab-20-unsrat-70-purikelapagading-minut`); kasus `> 90 m²` = **0** (luas maks 78 m²).
- **Status referensi harga:** `terbit saat ini` = **0 entri** (seluruh 166 entri 2026-Q4 berstatus `draft`; BPS IKK = **BELUM**, IHPB = **BELUM**). Pada simulasi `(b)`, hanya **147 entri non-outlier** disimulasikan terbit.
- **Kecocokan kota korpus terhadap SSH 2026-Q4:** **0 dari 15 kasus** punya SSH Pemda lokal di 2026-Q4 (kota korpus berada di Minahasa Utara, Lombok Barat, Bogor, Medan, Banjarmasin, Pagar Alam, Pekanbaru, Samarinda; semuanya memakai fallback nasional/asumsi × `CONFIG.regionIndex`).

## 1. Ringkasan Skor (Headline Split `uji`, n = 6)

| Konfigurasi | Median Selisih Total (`uji`) | % Kasus ≤ 10% (`uji`) | MAPE Paket (`uji`) | Skor Backtest (60%) | Skor Rubrik (40%) | Skor Gabungan |
|---|---:|---:|---:|---:|---:|---:|
| **(a) Terbit saat ini** (0 terbit, asumsi) | 11.79% | 50% | 148.95% | 40.95 | 38.8 | **40.09** |
| **(b) Simulasi terbit 2026-Q4** (112 non-outlier) | 11.79% | 50% | 148.95% | 40.95 | 38.8 | **40.09** |

### Ringkasan Lintas Split & Jenis Dokumen (Config `(a)` vs `(b)`)

| Kelompok | n | Median Selisih `(a)` | % ≤10% `(a)` | MAPE Paket `(a)` | Median Selisih `(b)` | % ≤10% `(b)` | MAPE Paket `(b)` |
|---|---:|---:|---:|---:|---:|---:|---:|
| Split `uji` (headline) | 6 | 11.79% | 50% | 148.95% | 11.79% | 50% | 148.95% |
| Split `kalibrasi` | 9 | 54.33% | 33.33% | 152.92% | 54.33% | 33.33% | 152.92% |
| Gabungan semua aktif | 15 | 48.74% | 40% | 151.33% | 48.74% | 40% | 151.33% |
| Jenis `rab_ahsp` | 6 | 4.28% | 66.67% | 99.89% | 4.28% | 66.67% | 99.89% |
| Jenis `komparasi_rab_vs_aktual` | 6 | 60.22% | 16.67% | 205.62% | 60.22% | 16.67% | 205.62% |
| Jenis `rab_kontraktor` | 3 | 54.21% | 33.33% | 145.65% | 54.21% | 33.33% | 145.65% |

> **Mengapa `(a)` dan `(b)` hanya berbeda sedikit?** Karena (1) tidak satu pun dari 8 kota/kabupaten korpus benchmark terwakili oleh 6 dokumen SSH 2026-Q4 (Semarang, Yogyakarta, Depok, Kab. Bandung, Cimahi, Malang), dan (2) **BPS IKK belum tersedia**, sehingga referensi nasional `2026-Q4` (31 entri) tetap memakai pengali indeks wilayah `CONFIG.regionIndex` yang masih asumsi, serta ~18 komponen paket jadi/upah operator tidak tercakup oleh referensi nasional.

## 2. Uji 1 — Akurasi Volume (Takeoff Geometri vs BOQ Nyata)

Diukur pada **5 kasus** (**77 pasangan item**): median selisih absolut volume = **28.76%**, rata-rata = **50.92%**.

## 3. Uji 2 — Akurasi Harga Satuan Item

- Default (komponen asumsi, **36 pasangan** di 2 kasus): median selisih harga satuan = **70.93%**.
- Dengan `harga-dasar.json` dokumen dimasukkan ke `priceOverrides` (`rab-20`, **18 pasangan**): median selisih harga satuan = **61.89%** (menunjukkan seberapa besar galat berasal dari koefisien AHSP/spesifikasi pekerjaan itu sendiri vs harga dasar komponen).

## 4. Uji 3 — Rincian Per Kasus (Config `(a)` vs `(b)`)

| ID Kasus | Split | Jenis | Sumber Total (Rp) | Engine `(a)` (Rp) | Selisih `(a)` | Engine `(b)` (Rp) | Selisih `(b)` |
|---|---|---|---:|---:|---:|---:|---:|
| `rab-01-unsrat-tipe78-2lt` | `uji` | `komparasi_rab_vs_aktual` | 497.395.000 | 453.660.578 | -8.79% | 453.660.578 | -8.79% |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | `komparasi_rab_vs_aktual` | 106.240.000 | 176.474.811 | +66.11% | 176.474.811 | +66.11% |
| `rab-03b-itka-tipe45-lombok` | `uji` | `komparasi_rab_vs_aktual` | 204.430.000 | 234.648.945 | +14.78% | 234.648.945 | +14.78% |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | `komparasi_rab_vs_aktual` | 684.714.694 | 312.716.103 | -54.33% | 312.716.103 | -54.33% |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | `komparasi_rab_vs_aktual` | 67.507.369 | 189.695.323 | +181% | 189.695.323 | +181% |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | `komparasi_rab_vs_aktual` | 63.058.358 | 189.695.323 | +200.83% | 189.695.323 | +200.83% |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | `rab_ahsp` | 131.620.366 | 214.886.345 | +63.26% | 214.886.345 | +63.26% |
| `rab-08-poliban-45-banjarmasin` | `uji` | `rab_ahsp` | 158.276.526 | 235.424.816 | +48.74% | 235.424.816 | +48.74% |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | `rab_ahsp` | 223.359.226 | 219.180.769 | -1.87% | 219.180.769 | -1.87% |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | `rab_ahsp` | 214.963.281 | 219.180.769 | +1.96% | 219.180.769 | +1.96% |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | `rab_kontraktor` | 108.066.655 | 197.587.369 | +82.84% | 197.587.369 | +82.84% |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | `rab_ahsp` | 234.145.073 | 218.686.531 | -6.6% | 218.686.531 | -6.6% |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | `rab_ahsp` | 219.861.449 | 218.686.531 | -0.53% | 218.686.531 | -0.53% |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | `rab_kontraktor` | 182.190.442 | 280.947.391 | +54.21% | 280.947.391 | +54.21% |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | `rab_kontraktor` | 462.593.289 | 426.149.250 | -7.88% | 426.149.250 | -7.88% |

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