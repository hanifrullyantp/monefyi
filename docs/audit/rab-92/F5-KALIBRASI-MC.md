# F5 — Kalibrasi Interval Ketidakpastian P10–P90 (Monte Carlo)

Tanggal: 2026-12-06  
Split acuan kalibrasi: **hanya split `kalibrasi`** (`n = 10`, `--mode=kalibrasi`), mematuhi **Aturan A1–A3** (0 hardcode ID kasus/kota, tanpa menyentuh split `uji` maupun `scripts/score-rab-readiness.ts`).

---

## 1. Diagnosis Statistik Model Sebelumnya

Pada model awal di `modul-rab-arena/src/engine/rab.ts` (`monteCarloRange`) dan `modul-rab-arena/src/data/config.ts` (`CONFIG.uncertainty`), simulasi 2.000 iterasi menghasilkan cakupan `kalibrasi` hanya **`30%` (3/10)** dengan median lebar P10–P90 **`38.51%`** (Config b) dan **`40.47%`** (Config a).

Penyebab matematis penyempitan semu (*artificial variance collapse*):

1. **Penarikan independen per baris pekerjaan (efek CLT / indeks Herfindahl):**  
   Untuk $N \approx 45$–$55$ item pekerjaan dengan pangsa biaya $w_i$ ($\sum_i w_i = 1$, indeks Herfindahl $H = \sum_i w_i^2 \approx 0.045$, $\sqrt{H} \approx 0.21$), penarikan independen $f_{V,i} \sim \mathcal{N}(1, \sigma_{V,i}^2)$ dan $f_{K,i} \sim \mathcal{N}(1, \sigma_{K,i}^2)$ mengecilkan kontribusi deviasi standar total sebesar faktor $\sqrt{H} \approx \frac{1}{\sqrt{N_{\text{eff}}}} \approx 0.21$:
   $$\operatorname{SD}\!\left(\sum_{i=1}^N w_i \varepsilon_{V,i}\right) = \sqrt{\sum_{i=1}^N w_i^2 \sigma_{V,i}^2} \approx \bar{\sigma}_V \sqrt{H} \approx 0.14 \times 0.21 \approx 3.0\%$$
   Di lapangan, ketidakpastian takeoff (densitas dinding, bukaan, atap) dan produktivitas lapangan/koefisien AHSP berkorelasi sistematis di seluruh proyek, bukan saling menghapus antar baris.

2. **Independensi antar jenis komponen (`tenaga`, `bahan`, `alat`):**  
   $f_T, f_B, f_A$ ditarik independen sehingga variansi harga tereduksi sebesar $\sqrt{w_T^2 + w_B^2 + w_A^2} \approx 0.74\times$, padahal guncangan pasar daerah/IKK menggerakkan upah dan material secara bersama. Selain itu, komponen nasional $\times$ IKK BPS sebelumnya diberi CV sama dengan SSH lokal murni (`0.05`), padahal aproksimasi IKK lintas kota membawa galat basis regional.

3. **Pengabaian status `model.structureConfirmed`:**  
   Pada model awal `structureConfirmed = false` (tidak ada gambar kerja struktur/uji tanah) tidak menambah ketidakpastian bersama pada paket struktur dan tanah/pondasi, padahal pada `uji1Volume` di `kalibrasi` median selisih volume `struktur_tanah` mencapai **`23.17%`** (vs `10.07%` non-struktur).

---

## 2. Estimasi Sebaran Robust (MAD / IQR) pada Split `kalibrasi`

Evaluasi residual $y_i = \frac{\text{doc}_i - \text{engine}_i}{\text{engine}_i}$ (dan residual log $l_i = \ln(\text{doc}_i / \text{engine}_i)$) pada 10 kasus `kalibrasi` Config (b) sebelum kalibrasi MC:

| ID Kasus | Lokasi | $m^2$ | Lantai | $\frac{\text{eng}-\text{doc}}{\text{doc}}$ | $y_i = \frac{\text{doc}-\text{eng}}{\text{eng}}$ | Kategori |
|---|---|---:|---:|---:|---:|---|
| `rab-06a` | Medan | 30 | 1 | `+107.06%` | `-51.71%` | Outlier ekstrem |
| `rab-07` | Banjarmasin | 36 | 1 | `+39.10%` | `-28.11%` | Non-ekstrem |
| `rab-17` | Pekanbaru | 36 | 1 | `+38.06%` | `-27.57%` | Non-ekstrem |
| `rab-03a` | Lombok Barat | 28 | 1 | `+32.10%` | `-24.30%` | Non-ekstrem |
| `rab-19` | Minahasa Utara | 60 | 1 | `+15.32%` | `-13.28%` | Non-ekstrem |
| `rab-21a` | Padang | 120 | 1 | `-0.21%` | `+0.21%` | Non-ekstrem |
| `rab-20` | Minahasa Utara | 70 | 2 | `-3.51%` | `+3.64%` | Non-ekstrem |
| `rab-18a` | Samarinda | 36 | 1 | `-20.15%` | `+25.23%` | Non-ekstrem |
| `rab-09a` | Pagar Alam | 36 | 1 | `-24.51%` | `+32.46%` | Non-ekstrem |
| `rab-04` | Bogor | 67 | 2 | `-47.29%` | `+89.72%` | Outlier ekstrem |

Statistik sebaran pada residual $y_i$:

- **Seluruh `kalibrasi` ($n = 10$):**
  - Median $y_i = -6.54\%$
  - $\text{MAD} = \operatorname{median}(|y_i - \text{med}|) = 0.2130 \implies \hat{\sigma}_{\text{MAD}} = 1.4826 \times \text{MAD} = \mathbf{0.3158}$ ($31.58\%$)
  - $Q_1 = -26.75\%,\; Q_3 = +19.83\%,\; \text{IQR} = 0.4658 \implies \hat{\sigma}_{\text{IQR}} = \frac{\text{IQR}}{1.349} = \mathbf{0.3453}$ ($34.53\%$)
- **Non-ekstrem ($n = 8$, mengecualikan `rab-04` & `rab-06a`):**
  - Simpangan baku sampel $\text{SD}(y_i) = \mathbf{0.2359}$ ($23.59\%$), dan dalam ruang log $\text{SD}(l_i) = \mathbf{0.2410}$ ($24.10\%$)
  - $\hat{\sigma}_{\text{IQR}} = \mathbf{0.2532}$ ($25.32\%$), $\hat{\sigma}_{\text{MAD}} = \mathbf{0.2876}$ ($28.76\%$)
  - Lebar teoritis interval 80% (P10–P90, $2 \times z_{0.90} = 2.5631\sigma$) untuk $\sigma = 0.2359$:
    $$2 \times 1.2816 \times 0.2359 = \mathbf{60.47\%}$$

Nilai target lebar P10–P90 sekitar **$58\%$–$61\%$** secara tepat merepresentasikan sebaran non-ekstrem ($\approx \pm 30\%$) tanpa memperlebar interval hingga $>100\%$ demi mengejar outlier ekstrem (`rab-04`, `rab-06a`), sesuai definisi statistik interval 80%.

---

## 3. Model Faktor Bersama (*Common-Factor*) Terkalibrasi

Pada `modul-rab-arena/src/data/config.ts` (`CONFIG.uncertainty`) dan `modul-rab-arena/src/engine/rab.ts` (`monteCarloRange`), ketidakpastian total didekomposisi menjadi faktor bersama tingkat proyek dan komponen idiosinkratik per baris:

1. **Dekomposisi harga komponen (`priceCv`) & faktor pasar bersama (`zMkt`):**
   - Harga terverifikasi lokal segar (`ssh_daerah` / survei lokal / input pengguna): `hargaTerverifikasi = 0.06`
   - Harga referensi nasional $\times$ IKK BPS (`riset_resmi` berindeks `IKK`): `hargaIkkNasional = 0.105`
   - Harga belum terverifikasi / contoh / asumsi / eskalasi non-lokal: `hargaBelum = 0.17`
   - Tambahan harga basi ($> 6$ bulan): `hargaBasiTambahan = 0.05`
   - Korelasi pasar lintas jenis (`tenaga`, `bahan`, `alat`): `korelasiHarga = 0.58`, ditambah `lokasiBelumKonfirmasi = 0.06` pada faktor bersama $z_{\text{mkt}}$ bila slot `location` belum dikonfirmasi.

2. **Dekomposisi volume takeoff (`zVolCommon`, `korelasiVolume = 0.58`):**
   $$f_{V,i} = \max\!\left(0.2,\; 1 + \left(\sqrt{\rho_V}\,z_{V,\text{common}} + \sqrt{1 - \rho_V}\,z_{V,i}\right)\,\text{cvVolume}_i\right)$$
   dengan `volumeTerkonfirmasi = 0.04` dan `luasBelumKonfirmasi = 0.12` (menjadi $0$ bila slot `area` dikonfirmasi).

3. **Dekomposisi produktivitas / koefisien AHSP (`zKoefCommon`, `korelasiKoefisien = 0.60`):**
   $$f_{K,i} = \max\!\left(0.2,\; 1 + \left(\sqrt{\rho_K}\,z_{K,\text{common}} + \sqrt{1 - \rho_K}\,z_{K,i}\right)\,\text{cvKoef}_i\right)$$
   dengan `koefisienTerverifikasi = 0.05` dan `koefisienBelum = 0.11`.

4. **Faktor struktur & tanah bersama (`zStruct`):**
   Diterapkan pada item `isStructure` atau paket `tanah_pondasi` (non-kustom):
   - `strukturBelumKonfirmasi = 0.20` saat `!model.structureConfirmed`
   - `strukturTerkonfirmasi = 0.04` saat `model.structureConfirmed === true`

Dengan konstruksi ini:
- Proyek dengan variabel & harga lokal terkonfirmasi + `structureConfirmed = true` menghasilkan lebar P10–P90 **$\approx 19.4\%$** ($\pm 9.7\%$, realistis untuk RAB detail AACE Class 1–2, tidak menciut semu $<15\%$).
- Proyek indikatif penuh asumsi menghasilkan lebar **$\approx 60\%$–$73\%$** (tidak meledak $>90\%$), dan setiap konfirmasi slot (`area`, `location`, `structureConfirmed`, dsb.) menurunkan lebar rentang secara monoton karena memakai aliran bilangan acak bersama (*common random numbers*).

---

## 4. Perbandingan `kalibrasi` Sebelum vs Sesudah (`n = 10`)

### Ringkasan Agregat

| Konfigurasi | Metrik | Sebelum (F0) | Sesudah (F5) | Target Kalibrasi |
|---|---|---:|---:|---|
| Config (b) (`simulasiTerbit2026Q4`) | `pctInP10P90` | `30.00%` (`3/10`) | **`60.00%` (`6/10`)** | `60%–80%` |
| Config (b) (`simulasiTerbit2026Q4`) | `medianP10P90WidthPct` | `38.51%` | **`60.06%`** | `48%–62%` |
| Config (a) (`terbitSaatIni`) | `pctInP10P90` | `30.00%` (`3/10`) | **`60.00%` (`6/10`)** | `60%–80%` |
| Config (a) (`terbitSaatIni`) | `medianP10P90WidthPct` | `40.47%` | **`60.89%`** | `48%–62%` |

### Rincian per Kasus Config (b) (`kalibrasi-latest/results.json`)

| ID Kasus | Doc (Rp jt) | Engine (Rp jt) | P10–P90 Sebelum (Rp jt) | Lebar Sebelum | Masuk Sebelum | P10–P90 Sesudah (Rp jt) | Lebar Sesudah | Masuk Sesudah |
|---|---:|---:|---|---:|:---:|---|---:|:---:|
| `rab-03a` | 106.24 | 140.34 | 114.53 – 167.87 | 38.01% | Tidak | 99.15 – 186.07 | 61.93% | **Ya** |
| `rab-04` | 684.71 | 360.91 | 291.06 – 429.40 | 38.33% | Tidak | 259.57 – 478.38 | 60.63% | Tidak (outlier ekstrem) |
| `rab-06a` | 67.51 | 139.78 | 114.12 – 167.24 | 38.00% | Tidak | 98.75 – 185.04 | 61.73% | Tidak (outlier ekstrem) |
| `rab-07` | 131.62 | 183.08 | 147.62 – 218.45 | 38.69% | Tidak | 132.69 – 237.76 | 57.39% | Tidak (SSH parsial, selisih 1.07 jt dari P10) |
| `rab-09a` | 223.36 | 168.62 | 135.76 – 201.65 | 39.07% | Tidak | 120.10 – 220.99 | 59.83% | Tidak (selisih 2.37 jt dari P90) |
| `rab-17` | 108.07 | 149.20 | 121.71 – 178.81 | 38.27% | Tidak | 105.60 – 197.30 | 61.46% | **Ya** |
| `rab-18a` | 234.15 | 186.97 | 150.05 – 223.38 | 39.22% | Tidak | 133.47 – 245.45 | 59.89% | **Ya** |
| `rab-19` | 182.19 | 210.10 | 169.53 – 251.60 | 39.06% | Ya | 150.10 – 275.06 | 59.48% | **Ya** |
| `rab-20` | 462.59 | 446.36 | 360.72 – 530.66 | 38.07% | Ya | 321.06 – 589.90 | 60.23% | **Ya** |
| `rab-21a` | 387.22 | 386.41 | 310.25 – 463.11 | 39.56% | Ya | 276.22 – 505.94 | 59.45% | **Ya** |

---

## 5. Catatan Keterbatasan Diskrit pada Split Uji Kecil ($n = 7$)

Pada rubrik beku `scripts/score-rab-readiness.ts` (Aturan A1, bobot maksimal `5` poin untuk cakupan P10–P90):

$$\text{ptsP10P90}(p) = \begin{cases} 5 & \text{jika } 75\% \le p \le 85\%, \\ 5 \cdot \frac{p}{75} & \text{jika } p < 75\%, \\ 5 \cdot \max\!\left(0, \frac{100 - p}{15}\right) & \text{jika } p > 85\%. \end{cases}$$

Karena split `uji` memiliki ukuran sampel diskrit **$n = 7$**, nilai $p = \frac{k}{7} \times 100\%$ hanya dapat mengambil nilai:
- $k = 4 \implies 57.14\% \implies 3.81 / 5$
- $k = 5 \implies 71.43\% \implies \mathbf{4.76 / 5}$
- $k = 6 \implies 85.71\% \implies \mathbf{4.76 / 5}$
- $k = 7 \implies 100.00\% \implies 0.00 / 5$

**Tidak ada bilangan bulat $k \in \{0,\dots,7\}$ yang jatuh tepat ke rentang kontinu $[75\%, 85\%]$**. Dengan demikian, skor maksimal yang secara matematis dapat dicapai pada split `uji` ($n=7$) tanpa melanggar Aturan A1 (mengubah rubrik) adalah **`4.76 / 5`**.
