# F4 — Derivasi Geometri Takeoff Struktur & Non-Struktur serta Kalibrasi Split `kalibrasi`

Tanggal: 2026-12-06  
Branch: `feat/rab-92-jujur`  
Cakupan perubahan:
- `modul-rab-arena/src/geometry/derived.ts`
- `modul-rab-arena/src/geometry/structuralTakeoff.ts`
- `data/katalog/se-47-2026/katalog.json`
- `modul-rab-arena/src/geometry/f4-takeoff.test.ts`

> Catatan kepatuhan A2/A3: Seluruh penyetelan dilakukan **hanya** terhadap split `kalibrasi` (`--mode=kalibrasi`, `docs/audit/rab-92/kalibrasi-latest/results.json`) dalam 3 iterasi, dengan rumus murni berbasis geometri/denah/SNI umum tanpa percabangan per ID kasus maupun per kota korpus.

---

## 1. Masalah Awal pada Split `kalibrasi`

Pada baseline sebelum F4 (`kalibrasi-latest/results.json`), metrik volume `uji1Volume` menunjukkan:
- Keseluruhan (59 pasangan, 4 kasus): median selisih absolut `16.57%` (`mean = 28.73%`).
- `non_struktur` (44 pasangan): median `13.09%` (`mean = 19.73%`) — di atas target `<= 12%`.
- `struktur_tanah` (15 pasangan): median `60.06%` (`mean = 55.12%`) — jauh di atas target `<= 25%`.

Penyebab fisis-geometris utama yang teridentifikasi di `kalibrasi`:
1. **Penampang galian, pondasi menerus, aanstamping, dan urugan pasir pondasi terlalu kecil:**
   - `lebar_galian_pondasi` (`0.55 m`) × `dalam_galian` (`0.60 m` 1 lt) = `0.33 m²` dan `penampang_pondasi` = `0.15 m²` untuk rumah 1 lantai batu kali — terlalu tipis dibanding praktik SNI rumah tinggal (lebar bawah batu kali `0.55–0.65 m`, lebar galian `0.80–0.85 m`, kedalaman `0.85–0.90 m`).
   - `panjangPondasiMenerus` untuk `batu_kali` hanya mengambil `55%` panjang dinding dalam bersekat (`groundInteriorWallLength`).
   - `aanstampingM3` memakai lebar `0.50 m` (lebih sempit dari kaki pondasi batu kali) dan `urugPasirPondasiM3` hanya `0.55 × 0.05 m` (`0.0275 m³/m`).
2. **Pembersihan lahan (`persiapan.bersih`) terpotong terlalu kecil:**
   - Rumus `min(luas_tanah, luas_dasar * 1.5)` memotong pembersihan lahan `rab-09a` (`100 m²`) dan `rab-18a` (`103.02 m²`) menjadi `53.55 m²` (`-46%` s.d. `-48%`), padahal `persiapan.pembersihan_akhir` di katalog yang sama menggunakan `luas_tanah`.
3. **Atap 1 lantai memasukkan area carport & overhang gable penuh:**
   - Pada denah otomatis rumah 1 lantai (`>= 40 m²`), `carport` berada di dalam `groundArea` footprint. Menghitung `roofProjectedArea` dari `groundArea` penuh menggandakan perkerasan/kanopi carport ke rangka dan penutup atap baja ringan (membuat `rab-21a` `120 m²` melambung menjadi `170.49 m²` atau `+57.7%` vs `108.108 m²`).
   - Pada atap `pelana`, sisi sopi-sopi (gable end) lazimnya memiliki tritisan lebih pendek daripada sisi miring (`overhang * 0.75` secara rata-rata keliling).
   - `lantaiKerjaM3` di `structuralTakeoff.ts` juga ikut menghitung area carport lantai dasar ke dalam rabat lantai rumah.
4. **Titik listrik tidak mempertimbangkan jumlah ruang & bernilai pecahan:**
   - Default `electricalPoints = Math.ceil(area / 7)` menghasilkan hanya `11` titik untuk rumah 2 lantai `70 m²` (`rab-20`, 11 ruang) — jauh di bawah `20` titik aktual (`13` lampu + `7` stop kontak).
   - Rumus katalog `jumlah_titik_listrik * 0.6` dan `* 0.4` menghasilkan angka desimal (`6.6` dan `4.4` titik).
5. **Catatan artefak diagnostik `cat.dinding` pada `rab-20`:**
   - Di `derived.ts`, `luas_dinding_luar + luas_dinding_dalam_cat === luas_dinding_bersih * 2` (`125.52 + 248.30 = 373.82 m²` vs dokumen `405.86 m²`, selisih riil `-7.9%`; sementara `rab-18a` `+4.48%` dan `rab-21a` `+0.43%`). Angka `-38.82%` pada `results.json` untuk `rab-20` muncul karena parser `backtest.ts` membaca kata `"Dalam"` pada uraian `"Cat Dinding Dalam + Luar"` sehingga hanya mengambil `cat.dinding` tanpa menjumlahkan `cat.dinding_eksterior`. Karena rumus `2 * netWallArea` sudah akurat di korpus, koefisien cat dinding tidak digelembungkan secara artifisial.

---

## 2. Rumus Geometri & SNI Baru (Setelah 3 Iterasi)

### A. `modul-rab-arena/src/geometry/derived.ts`
1. **Tracking `groundCarportArea` & pengecualian carport dari atap 1 lantai (`roofProjectedArea`):**
   - `groundCarportArea` mencatat luas ruang `carport` di `level.index === 0`.
   - Untuk bangunan `floors === 1` dengan `groundArea > groundCarportArea`, proyeksi dasar atap utama adalah `roofBaseArea = groundArea - groundCarportArea` (carport ditangani terpisah oleh `eksterior.carport` / `eksterior.kanopi`), dengan keliling terskala `roofBasePerim = polygonPerimeter(fp0) * Math.sqrt(roofBaseArea / groundArea)`.
   - Untuk atap `pelana`, `effectiveOverhang = overhang * 0.75` sehingga:
     $$\text{roofProjected} = \text{roofBaseArea} + \text{roofBasePerim} \cdot e_{\text{eff}} + \pi \cdot e_{\text{eff}}^2$$
     dan $\text{roofW} = w_{\text{base}} + 2 e_{\text{eff}}$, $\text{roofD} = d_{\text{base}} + 2 \cdot \text{overhang}$.
2. **Penampang galian & pondasi menerus SNI:**
   - `lebar_galian_pondasi`: `0.85 m` untuk `batu_kali` (ruang kerja galian di sisi kiri-kanan telapak bawah), `0.60 m` untuk `footplat` (jalur sloof/rollag).
   - `dalam_galian`: `0.90 m` (`1 lt`), `0.95 m` (`2 lt`), `0.55 m` (`footplat`).
   - `penampang_pondasi`: `0.24 m²` (`1 lt`, setara trapesium SNI `(0.25 + 0.55)/2 × 0.60`), `0.30 m²` (`2 lt`), `0.14 m²` (`footplat` rollag).
   - Konsistensi fisis: luas galian 1 lantai `0.85 × 0.90 = 0.765 m² > 0.24 + 0.1125 (aanstamping) + 0.039 (pasir) = 0.3915 m²`.
3. **Titik listrik berbasis ruang bila belum dikonfirmasi (`!assumptions.electrical?.confirmed`):**
   - `jumlah_titik_listrik = max(model.electricalPoints, round(roomCount * 1.25 + bedrooms * 0.6 + (floors > 1 ? 3.5 : 0)))`.
   - Bila pengguna sudah mengonfirmasi (`assumptions.electrical.confirmed === true`), nilai input `model.electricalPoints` dihormati persis.

### B. `modul-rab-arena/src/geometry/structuralTakeoff.ts`
- `panjangPondasiMenerus` untuk `batu_kali`: `groundPerimeter + groundInteriorWallLength * 0.65` (dinding pemikul dalam mayoritas berpondasi menerus, partisi pendek KM/WC bertumpu pada sloof/rabat).
- `aanstampingM3`: `panjangPondasiMenerus * 0.75 * 0.15` (lebar `0.75 m` × tebal `0.15 m` batu kosong).
- `urugPasirPondasiM3`: `panjangPondasiMenerus * 0.65 * 0.06` (lebar `0.65 m` × tebal `0.06 m` pasir urug bawah aanstamping).
- `lantaiKerjaM3`: `max(0, groundArea - groundCarportArea) * 0.05` (mencegah hitung ganda slab carport terhadap rabat lantai rumah).

### C. `data/katalog/se-47-2026/katalog.json`
- `persiapan.bersih`: `"luas_tanah"` (selaras dengan `persiapan.pembersihan_akhir`, menggantikan `min(luas_tanah, luas_dasar * 1.5)`).
- `tanah.urug`: `"(panjang_pondasi_menerus * lebar_galian_pondasi * dalam_galian + vol_galian_footplat) * 0.32"` (proporsi urugan kembali terhadap sisa ruang galian setelah dikurangi pasangan pondasi, aanstamping, pasir, dan pemadatan).
- `listrik.lampu`: `"round(jumlah_titik_listrik * 0.63)"` (bilangan bulat).
- `listrik.stop_kontak`: `"jumlah_titik_listrik - round(jumlah_titik_listrik * 0.63)"` (bilangan bulat dengan jumlah tepat = `jumlah_titik_listrik`).

---

## 3. Hasil Perbandingan `kalibrasi` Sebelum vs Sesudah (3 Iterasi)

### A. Uji 1 — Akurasi Volume (`uji1Volume`, 4 kasus kalibrasi, 59 pasangan)

| Kelompok | Baseline (Sebelum F4) | Iterasi 1 | Iterasi 2 | Iterasi 3 (Final) | Target |
|---|---:|---:|---:|---:|---:|
| `non_struktur` (44 pairs) median | `13.09%` | `11.65%` | `11.65%` | **`10.07%`** | `<= 12%` |
| `non_struktur` mean | `19.73%` | — | — | **`15.11%`** | — |
| `struktur_tanah` (15 pairs) median | `60.06%` | `26.43%` | `20.06%` | **`23.17%`** | `<= 25%` |
| `struktur_tanah` mean | `55.12%` | — | — | **`30.68%`** | — |
| Total keseluruhan (59 pairs) median | `16.57%` | `12.50%` | `12.44%` | **`11.96%`** | — |
| Total keseluruhan mean | `28.73%` | — | — | **`19.07%`** | — |

Perubahan menonjol per item pada `kalibrasi`:
- `rab-09a.persiapan.bersih`: `-46.45%` → **`0.00%`** (`53.55 → 100 m²`)
- `rab-18a.persiapan.bersih`: `-48.02%` → **`-30.11%`** (`53.55 → 72 m²`)
- `rab-20.listrik.lampu`: `-49.23%` → **`-7.69%`** (`6.6 → 12 titik`)
- `rab-20.listrik.stop_kontak`: `-37.14%` → **`0.00%`** (`4.4 → 7 titik`)
- `rab-20.atap.rangka` & `atap.penutup`: `+10.87%` → **`+1.94%`** (`58.33 → 53.63 m²`)
- `rab-18a.atap.rangka` & `atap.penutup`: `+16.57%` → **`+7.21%`** (`59.29 → 54.53 m²`)
- `rab-21a.atap.penutup`: `+57.70%` → **`+30.98%`** (`170.49 → 141.60 m²`)
- `rab-21a.tanah.galian`: `-60.74%` → **`-3.86%`** (`21.16 → 51.82 m³`)
- `rab-21a.pondasi.batu`: `-40.67%` → **`+0.28%`** (`9.62 → 16.26 m³`)
- `rab-21a.pondasi.aanstamping`: `-44.43%` → **`-11.96%`** (`4.81 → 7.62 m³`)
- `rab-21a.tanah.urug`: `-57.85%` → **`-5.70%`** (`7.41 → 16.58 m³`)
- `rab-18a.tanah.galian`: `-68.23%` → **`-23.17%`** (`10.42 → 25.20 m³`)

### B. Uji 3 — Total Rupiah Config `(b)` pada Split `kalibrasi` (`n=10`) & Trade-Off Biaya

| Metrik Config `(b)` (`kalibrasi`, n=10) | Baseline | Iterasi 3 (Final) | Selisih |
|---|---:|---:|---:|
| `medianAbsPctError` | `27.05%` | `28.31%` | `+1.26 pp` |
| `meanAbsPctError` | `31.16%` | `32.73%` | `+1.57 pp` |
| `extremeOutliers` (`> +40%` / `< -30%`) | `2` (`rab-04`, `rab-06a`) | **`2`** (`rab-04`, `rab-06a`) | `0` outlier baru |
| `over90m2` (`rab-21a`, n=1) | `1.34%` | **`0.21%`** (`-0.21%`) | **`-1.13 pp`** (membaik) |
| `over90m2` `meanPackageMape` | `34.46%` | **`23.92%`** | **`-10.54 pp`** (membaik) |
| `skorRubrik` Config `(b)` | `89.57` | **`91.49`** | **`+1.92`** (membaik) |

Per kasus Config `(b)` (`rabSignedPctError`):
- `rab-03a` (28 m², Lombok): `+26.22%` → `+32.10%`
- `rab-04` (67 m² 2lt, Bogor): `-48.67%` → **`-47.29%`** (membaik)
- `rab-06a` (30 m², Medan): `+97.97%` → `+107.06%`
- `rab-07` (36 m², Banjarmasin): `+33.65%` → `+39.10%` (tetap `< 40%`)
- `rab-09a` (36 m², Pagar Alam): `-27.87%` → **`-24.51%`** (membaik)
- `rab-17` (36 m², Pekanbaru): `+31.82%` → `+38.06%` (tetap `< 40%`)
- `rab-18a` (36 m², Samarinda): `-23.65%` → **`-20.15%`** (membaik)
- `rab-19` (60 m², Minut): `+14.04%` → `+15.32%`
- `rab-20` (70 m² 2lt, Minut): `-6.33%` → **`-3.51%`** (membaik)
- `rab-21a` (120 m², Padang): `-1.34%` → **`-0.21%`** (membaik)

---

## 4. Analisis Jujur: Mengapa `struktur_tanah` RAB Nyata Kadang Jauh Lebih Besar & Trade-Off ke Total Biaya

1. **Variabilitas kondisi tanah setempat & jenis pondasi (kasus `rab-09a` dan `rab-18a`):**
   - Pada `rab-09a` (`36 m²`, Pagar Alam — daerah berkontur/perbukitan), BOQ mencantumkan galian tanah `91 m³` dan pasangan batu gunung `32.76 m³` (~`0.91 m³` batu per `m²` lantai!). Volume ini mencerminkan pondasi dalam / dinding penahan tanah akibat kontur miring atau lapisan tanah keras yang dalam (`> 1.5–2.0 m`).
   - Pada `rab-18a` (`36 m²`, Samarinda — tanah aluvial lunak), batu gunung `15.98 m³` dan galian `32.8 m³` menunjukkan penampang pondasi lebih lebar/dalam (`~0.45 m²` batu kali) dibanding tanah sedang tipikal Jawa/Sumatera (`~0.24 m²` pada `rab-21a` Padang yang hanya `16.214 m³` untuk rumah `120 m²`).
   - Karena itu, satu set parameter asumsi tanpa data sondir/kontur tidak boleh disetel ke ekstrem `0.45–0.90 m²` (bila dipaksakan ke `rab-09a`/`rab-18a`, volume `rab-21a` akan meledak `2–3×` dan rumah kecil normal akan overestimasi parah). Batas `0.24 m²` (1 lt) dan `0.30 m²` (2 lt) dipilih sebagai keseimbangan SNI tanah sedang, sementara pengguna yang memiliki gambar pondasi/tanah lunak dapat mengonfirmasi dimensi atau memilih `footplat`.

2. **Trade-off biaya langsung ke rumah kecil (`<= 60 m²`):**
   - Menaikkan penampang pondasi batu kali (`0.15 → 0.24 m²`) serta lebar/dalam galian + aanstamping + pasir bawah pondasi menambah biaya `tanah_pondasi` sekitar `+Rp 5–7 juta` pada rumah `28–36 m²`.
   - Dampaknya simetris secara fisis:
     - Rumah standar AHSP dengan struktur lengkap (`rab-09a`, `rab-18a`, `rab-20`, `rab-21a`, `rab-04`) justru **membaik** akurasi totalnya.
     - Sebaliknya, rumah subsidi/historis minimalis yang memang tidak mencantumkan struktur/aanstamping penuh atau memakai harga tahun lama (`rab-06a` Medan 2024 tanpa paket `struktur`, `rab-07` Banjarmasin dinding kayu/GRC, `rab-17` Pekanbaru 2017) bergeser naik `+5–9 pp`.
   - Pengurangan overhang efektif `pelana` (`0.75 × overhang`) dan pengecualian carport lantai dasar dari `roofProjectedArea` serta `lantaiKerjaM3` berhasil meredam sebagian besar kenaikan biaya tersebut — terutama pada rumah `> 90 m²` (`rab-21a` menjadi `-0.21%`, bahkan lebih akurat dari baseline `1.34%`) sekaligus menjaga jumlah `extremeOutliers` tetap `2` (tidak bertambah).
