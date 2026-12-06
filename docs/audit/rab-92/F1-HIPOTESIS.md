# Hipotesis & Atribusi Fase F1 — Bias Rumah Kecil (Paket Non-Geometri, Split `kalibrasi`)

> **Kepatuhan Aturan A2 & A3:** Seluruh analisis atribusi, perumusan hipotesis, dan penyetelan parameter di dokumen ini **hanya** menggunakan split `kalibrasi` (`10` kasus; `7` kasus `<= 60 m²` dan `3` kontrol `67–120 m²`). Split `uji` tidak dibuka, tidak dianalisis, dan tidak disentuh. Seluruh perbaikan bersifat penyebab fisik/konstruksi/regulasi umum tanpa kondisi per ID kasus atau per nama kota.

---

## 1. Atribusi Paket Non-Geometri Baseline (`BASELINE.json`, Config `(b)`, `split === "kalibrasi"`)

Pada baseline F0 (`BASELINE.json`, Config `(b)` dengan `243` referensi `2026-Q4` + IKK BPS 2025 + IHPB), split `kalibrasi` (`n = 10`) mencatat median selisih total **56,06%** (rata-rata **57,32%**), MAPE paket **131,48%**, dan **6 outlier ekstrem**. Bias terbesar terkonsentrasi pada **7 kasus rumah kecil `<= 60 m²`** (median **76,84%**, `<= 45 m²` median **80,69%**).

### 1.1. Rincian Atribusi Paket Non-Geometri pada 7 Kasus `kalibrasi <= 60 m²` (Rp)

| Kasus | Luas | Jenis Dokumen (`Profil`) | Total Sumber (Rp) | Total Engine F0 (Rp) | Selisih F0 | `smkk` (Dok / Eng) | `persiapan` (Dok / Eng) | `sanitair` (Dok / Eng) | `listrik_air` (Dok / Eng) | `kusen` (Dok / Eng) | `eksterior` (Dok / Eng) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `rab-03a-itka-tipe28-lombok` | 28 m² | `komparasi_rab_vs_aktual` (`kontraktor_swasta`) | 106.240.000 | 187.875.487 | **+76,84%** | 0 / **3.031.000** | 465.953 / **4.447.358** | 2.745.449 / **10.822.529** | 5.024.170 / 3.626.044 | 11.003.293 / 9.792.776 | 0 / **2.759.971** |
| `rab-06a-polmed-tipe30-tunggal-medan` | 30 m² | `komparasi_rab_vs_aktual` (`kontraktor_swasta`) | 67.507.369 | 186.126.175 | **+175,71%** | 0 / **3.164.750** | 416.027 / **4.691.986** | 2.536.005 / **10.907.294** | 1.751.061 / 3.651.050 | 7.638.607 / 9.805.307 | 0 / **2.648.461** |
| `rab-07-poliban-36-banjarmasin` | 36 m² | `rab_ahsp` (`hps_pemerintah`) | 131.620.366 | 242.896.051 | **+84,54%** | 0 / **3.031.000** | 4.915.662 / 4.961.798 | 6.910.731 / **10.823.819** | 3.078.394 / 3.633.267 | 10.113.619 / 8.171.234 | 0 / **3.077.761** |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | 36 m² | `rab_ahsp` (`hps_pemerintah`) | 223.359.226 | 224.701.175 | +0,60% | 0 / **3.031.000** | 3.499.133 / 4.879.005 | 0 / **10.512.362** | 0 / 3.519.790 | 37.473.504 / 9.468.421 | 0 / **2.873.755** |
| `rab-17-uir-36-pekanbaru` | 36 m² | `rab_kontraktor` (`borongan_tukang`) | 108.066.655 | 199.765.024 | **+84,85%** | 0 / **3.031.000** | 4.645.000 / 4.861.953 | 3.124.920* / **13.938.666*** | *(gabung MEP)* | *(gabung arsitektur)* | 2.000.000 / 2.818.288 |
| `rab-18a-poltekbang-36-samarinda-batamerah` | 36 m² | `rab_ahsp` (`hps_pemerintah`) | 234.145.073 | 249.900.801 | +6,73% | 0 / **3.031.000** | 42.255.369 / 5.026.226 | 16.569.759 / 11.103.453 | 4.252.680 / 3.722.263 | *(gabung arsitektur)* | 0 / **3.345.060** |
| `rab-19-unsrat-60-greenhill-minut` | 60 m² | `rab_kontraktor` (`borongan_tukang`) | 182.190.442 | 307.951.885 | **+69,03%** | 0 / **4.926.000** | 3.333.260 / **6.715.811** | 7.884.680 / **13.930.802** | 5.522.500 / 4.841.153 | 18.829.336 / 9.900.615 | 4.265.016 / 6.750.819 |

*\*Catatan: Pada `rab-17`, dokumen menggabungkan sanitair + listrik ke dalam `mep_gabungan` (Rp 3.124.920 vs engine Rp 13.938.666).*

### 1.2. Kasus Kontrol `kalibrasi` (`> 60 m²`)

| Kasus | Luas | Jenis Dokumen (`Profil`) | Total Sumber (Rp) | Total Engine F0 (Rp) | Selisih F0 | `smkk` (Dok / Eng) | `persiapan` (Dok / Eng) | `sanitair`/`mep` (Dok / Eng) | `eksterior` (Dok / Eng) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| `rab-04-umt-bogor-2lt` | 67 m² (2 lt) | `komparasi_rab_vs_aktual` | 684.714.694 | 389.713.636 | -43,08% | 0 / 5.156.000 | 23.552.822 / 5.299.448 | 38.432.097 / 21.957.124 | 0 / 3.291.130 |
| `rab-20-unsrat-70-purikelapagading-minut` | 70 m² (2 lt) | `rab_kontraktor` | 462.593.289 | 474.498.628 | +2,57% | 0 / 5.429.000 | 2.468.056 / 5.384.843 | 37.839.360 / 22.030.813 | 0 / 3.150.382 |
| `rab-21a-pnp-120-konvensional-padang` | 120 m² (1 lt) | `rab_ahsp` | 387.223.000 | 500.615.026 | +29,28% (+14,73% IHPB) | 0 / **8.433.000** | 0 / 11.115.658 | 0 / **20.763.663** | 0 / **8.709.693** |

---

## 2. Diagnosis & Hipotesis Akar Masalah Non-Geometri

### H1 — SMKK (`smkk.ts`): Paksaan Paket Tender Lengkap pada Rumah Mikro & Non-Tender
- **Temuan Baseline:** `computeSmkk` sebelumnya mengabaikan `settings.commercialProfile`, memaksa durasi `Math.max(2, Math.ceil(area / 18))` (`7` bulan pada `120 m²` vs `durasi_proyek_bulan = 4` bulan pada `derived.ts`), memaksa asuransi BPJS (`D`), pengawas K3 paruh waktu (`E`), dan dokumen RKK (`A`, `B`) di seluruh proyek — menyumbang **Rp 3,03 juta–Rp 4,93 juta** pada rumah `<= 60 m²` dan **Rp 8,43 juta** pada `120 m²`, padahal **0/10 kasus `kalibrasi`** mencantumkan paket SMKK terpisah.
- **Rujukan Regulasi SE 47/SE/Dk/2026 Lampiran III (`data/staging/se-47-2026/extract-10899.json`):**
  - *Hlm. 210 & 234:* 9 komponen biaya penerapan SMKK adalah mata pembayaran **Daftar 2 Dokumen Tender** pada pengadaan pekerjaan konstruksi (wajib penuh untuk tingkat risiko sedang & besar).
  - *Tabel III.1 Risiko Kecil (hlm. 240 & 243):* Komponen **4 (`D` Asuransi)** dan **8 (`H` Konsultasi Ahli)** secara eksplisit dinyatakan **tidak bersifat wajib** pada konstruksi risiko kecil.
- **Aturan Umum (`smkk.ts` + `rab.ts`):**
  1. `borongan_tukang` maupun rumah tinggal 1 lantai `<= 60 m²` (`model.floors <= 1 && area <= 60`): non-tender rumah sederhana/mikro -> biaya SMKK tender terpisah `Rp 0` (tetap menjaga struktur 9 baris `A–I` dengan volume `0` dan `excludedFromOverheadProfit: true`).
  2. `kontraktor_swasta` (`>= 2 lantai` atau `> 60 m²`): hanya keselamatan lapangan inti (`C` APD, `F` P3K, `G` rambu dasar, `I` APAR/inspeksi); dokumen tender RKK & personel K3 (`A, B, D, E, H`) = `0`.
  3. `hps_pemerintah` / `kustom` (`>= 2 lantai` atau `> 60 m²`): selaraskan `durationMonths = Math.max(2, Math.ceil(area / 30))`, `workerCount = Math.max(4, Math.min(18, Math.ceil(area / 12)))`, nolkan komponen `D` (Asuransi) dan `H` sesuai Tabel III.1 Risiko Kecil, dan skalakan pengawas K3 (`E`) paruh waktu untuk 1 lantai (`0.5 * durationMonths`).

### H2 — `sanitair`: Hitung Ganda `bak_mandi` + `sanitair.set`, Ambang `toren_pompa`, & Skala Rumah Sederhana
- **Temuan Baseline:** Pada rumah `standar` `28–36 m²`, engine membebankan **Rp 10,51–11,10 juta** padahal dokumen nyata hanya **Rp 2,54–2,75 juta** (`rab-03a`, `rab-06a`) hingga **Rp 6,91 juta** (`rab-07`):
  1. **Hitung Ganda:** `sanitair.set` (`A.SNT.SET`, Rp 3,90 juta) sudah memuat *kloset, shower set, wastafel*, namun `sanitair.bak_mandi` (`3.18.5.2`, `syaratAktif: finishing_standar`) tetap menambahkan **Rp 2,27–2,58 juta/KM** khusus pada finishing `standar`! Akibatnya rumah `standar` membayar perlengkapan sanitair 60% lebih mahal daripada rumah `menengah` (`Rp 6,33 juta/KM` vs `Rp 3,95 juta/KM`) — bahkan menambah Rp 4,64 juta pada `rab-21a` (`120 m²`, 2 KM).
  2. **Ambang Toren/Pompa (`sanitair.toren_pompa`):** Pada rumah 1 lantai `60 m²` (`rab-19`), toren + pompa otomatis (`Rp 3,01 juta`) ikut terhitung padahal suplai air rumah 1 lantai `< 75 m²` umumnya langsung tanpa menara tangki + pompa booster (selisih `sanitair` `rab-19` semula `+76,68%`).
  3. **Skala Rumah Sederhana (`<= 45 m²`, `standar`):** Paket sanitair lengkap + wastafel + septictank fabrikasi 0,7 unit + 5 kran melampaui kebutuhan rumah sederhana 1 KM (`rab-03a`, `rab-06a`, `rab-17`).
- **Aturan Umum (`rab.ts` + `config.ts`):**
  1. Nonaktifkan `sanitair.bak_mandi` secara otomatis bila `sanitair.set` aktif (kecuali di-override pengguna).
  2. Batasi `sanitair.toren_pompa` (bila `siteScope.torenPompa` tidak disetel eksplisit) untuk `floors > 1 || totalFloorArea >= 75`.
  3. Terapkan `scopeScaleFactor = 0.6` yang transparan di `item.faktor` pada `sanitair.set`, `sanitair.septictank`, dan `sanitair.kran` untuk rumah `standar` `<= 45 m²` (sambil tetap menjaga invarian `item.volume === roundVolume(evaluateFormula(item.rumus, vars))` dan `item.unitPrice === round(sum(komponen.subtotal))`).
  4. Perbaiki bug `createBuildingModel` di `config.ts`: `doors`, `windows`, dan `waterPoints` kini memakai `bedrooms` dan `bathrooms` hasil resolusi (bukan `input.bedrooms ?? 2` / `input.bathrooms ?? 1`), serta `waterPoints = Math.max(2, bathrooms * 2 + (fp.total >= 45 ? 1 : 0))`.

### H3 — `eksterior` & `persiapan.air_listrik_kerja`: Cakupan Situs & Utilitas Pemilik
- **Temuan Baseline:** `lantai.paving` (`Rp 2,65–5,37 juta`) dan `eksterior.carport` (`Rp 3,34 juta` pada `rab-21a` meskipun `model.carport === false`) selalu muncul pada **8/10 kasus `kalibrasi`** yang bernilai `eksterior = Rp 0` di dokumen. Sementara `persiapan.air_listrik_kerja` (`Rp 0,83–1,29 juta`) selalu ditagihkan bahkan pada profil `borongan_tukang` dan proyek mikro swasta yang air/listrik kerjanya berasal dari meteran pemilik.
- **Aturan Umum (`rab.ts`):**
  1. Lewati `eksterior.carport` bila `!model.carport || input.scope?.carport === false` (kecuali di-override).
  2. Lewati `lantai.paving` bila `!model.carport && !model.siteScope?.pagar` (halaman tanah alami tanpa lingkup perkerasan luar eksplisit).
  3. Lewati `persiapan.air_listrik_kerja` pada `borongan_tukang` maupun `kontraktor_swasta` 1 lantai `<= 45 m²` (kecuali di-override).
- **Catatan `kusen` (`doors` & `windows`):** Mengurangi default `doors`/`windows` pada rumah `2KT+1KM` `<= 36 m²` justru menggeser luas bukaan ke `netWallArea` (`dinding + plester + acian + cat`, hampir netral secara total Rp dan memperburuk `kusen` pada `rab-03a` `-11%` serta `rab-07` `-19,21%`). Karena itu perbaikan `config.ts` difokuskan pada perbaikan bug referensi `bedrooms`/`bathrooms` teresolusi dan `waterPoints`.

---

## 3. Hasil Backtest `kalibrasi` Sebelum vs Sesudah (`Config (b)`)

### 3.1. Efek Terisolasi Non-Geometri (`F1 Engine/Config/SMKK` sebelum perubahan `agent-takeoff`)
Pada run terisolasi (`smkk.ts` + `rab.ts` + `config.ts` saja):
- **Mean Abs Error (`kalibrasi`, `n=10`):** `57,32%` -> **`50,85%`** (**-6,47 pp**); **Median:** `56,06%` -> **`53,14%`**; **MAPE Paket:** `131,48%` -> **`119,01%`**.
- **Luas `<= 60 m²` (`n=7`):** Median `76,84%` -> **`65,22%`**; MAPE Paket `153,60%` -> **`137,28%`**.
  - `rab-03a` (28 m²): `+76,84%` -> **`+65,22%`** (`smkk` 3,03M->0; `eksterior` 2,76M->0; `sanitair` +294%->**+85,6%**; `persiapan` +854%->**+677%**).
  - `rab-06a` (30 m²): `+175,71%` -> **`+157,38%`** (`sanitair` +330%->**+105,6%**).
  - `rab-07` (36 m²): `+84,54%` -> **`+74,89%`** (`sanitair` +56,6%->**-26,2%**).
  - `rab-09a` (36 m²): `+0,60%` -> **`-5,07%`** (tetap `<= 10%`).
  - `rab-17` (36 m²): `+84,85%` -> **`+73,62%`** (`mep_gabungan` +346%->**+171,3%**, `persiapan` +4,67%->**-13,09%**).
  - `rab-18a` (36 m²): `+6,73%` -> **`+0,90%`** (IHPB `-1,92%` -> `-7,28%`).
  - `rab-19` (60 m²): `+69,03%` -> **`+62,70%`** (`sanitair` +76,68% -> **`+7,04%`**, `persiapan` +101,48% -> **`+68,31%`**).
- **Kontrol `70–120 m²`:**
  - `rab-20` (70 m²): `+2,57%` -> **`+0,93%`**.
  - `rab-21a` (120 m²): `+29,28%` (IHPB `+14,73%`) -> **`+24,22%`** (IHPB **`+10,24%`**).

### 3.2. Hasil Gabungan Terkini (`kalibrasi-latest/REPORT.md` bersama takeoff `agent-takeoff`)

| Metrik Split `kalibrasi` (`n=10`, Config `(b)`) | Baseline F0 (`BASELINE.json`) | Sesudah F1 Gabungan (`kalibrasi-latest`) | Perubahan |
|---|---:|---:|---:|
| Median Abs Error (`kalibrasi`, `n=10`) | 56,06% | **28,08%** | **-27,98 pp** |
| Median Abs Error (`<= 60 m²`, `n=7`) | 76,84% | **30,99%** | **-45,85 pp** |
| Median Abs Error (`<= 45 m²`, `n=6`) | 80,69% | **33,85%** | **-46,84 pp** |
| Outlier Ekstrem (`>+40%` / `<-30%`) | 6 kasus | **2 kasus** | **-4 kasus** |
| MAPE Paket (`kalibrasi`) | 131,48% | **101,33%** | **-30,15 pp** |
| Kontrol `> 90 m²` (`rab-21a` 120 m²) Raw / IHPB | 29,28% / 14,73% | **2,91% / 8,67%** | **-26,37 pp / -6,06 pp** |

| ID Kasus (`kalibrasi`) | Sumber (Rp) | F0 Config `(b)` (Rp / %) | F1 Gabungan `(b)` (Rp / %) | IHPB F1 `(b)` |
|---|---:|---:|---:|---:|
| `rab-03a-itka-tipe28-lombok` | 106.240.000 | 187.875.487 (+76,84%) | 139.164.358 (**+30,99%**) | +30,99% |
| `rab-04-umt-bogor-2lt` | 684.714.694 | 389.713.636 (-43,08%) | 355.468.411 (-48,09%) | -53,93% |
| `rab-06a-polmed-tipe30-tunggal-medan` | 67.507.369 | 186.126.175 (+175,71%) | 138.376.627 (**+104,98%**) | +81,91% |
| `rab-07-poliban-36-banjarmasin` | 131.620.366 | 242.896.051 (+84,54%) | 181.623.992 (**+37,99%**) | — |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | 223.359.226 | 224.701.175 (+0,60%) | 167.145.119 (-25,17%) | -33,59% |
| `rab-17-uir-36-pekanbaru` | 108.066.655 | 199.765.024 (+84,85%) | 147.753.501 (**+36,72%**) | — |
| `rab-18a-poltekbang-36-samarinda-batamerah` | 234.145.073 | 249.900.801 (+6,73%) | 186.061.853 (-20,54%) | -26,98% |
| `rab-19-unsrat-60-greenhill-minut` | 182.190.442 | 307.951.885 (+69,03%) | 216.520.431 (**+18,84%**) | — |
| `rab-20-unsrat-70-purikelapagading-minut` | 462.593.289 | 474.498.628 (+2,57%) | 434.942.129 (-5,98%) | -13,60% |
| `rab-21a-pnp-120-konvensional-padang` | 387.223.000 | 500.615.026 (+29,28%) | 398.480.457 (**+2,91%**) | -8,67% |
