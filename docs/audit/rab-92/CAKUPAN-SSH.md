# Cakupan SSH Pemda 2026-Q4, IKK BPS 2025 & Audit Provenance Data Harga (Fase F2)

> **Kepatuhan Aturan A2, A3, A5, & A6:** Seluruh audit komponen & kalibrasi harga di dokumen ini **hanya** menggunakan split `kalibrasi` (`10` kasus) serta berkas PDF/JSON resmi yang sudah ada di repositori. Split `uji` tidak dibuka, tidak dianalisis, dan tidak disentuh. Tidak ada koreksi per ID kasus atau per kota korpus, dan tidak ada eksekusi SQL seed ke database cloud live.

---

## 1. Ringkasan Eksekutif Cakupan Wilayah Korpus (`2/17`)

- **Kecocokan SSH Pemda Lokal 2026-Q4 (Korpus Penuh):** **`2/17`** kasus korpus memiliki data SSH Pemda lokal `2026-Q4` (yaitu **Kota Banjarmasin** — `1/10` kasus pada split `kalibrasi` dan `1/7` kasus pada split `uji` sebagaimana tercatat pada `SCORE.json` & `PROGRESS.md`).
- **Fallback `Ref nasional × IKK BPS 2025`:** **`15/17`** kasus korpus lainnya (**`9/10`** pada split `kalibrasi`) belum memiliki SSH Pemda lokal `2026-Q4`, sehingga komponen terpetakan (`47` kode di `referensi-nasional.json`) menggunakan **`Ref nasional × IKK BPS 2025`** + eskalasi IHPB BPS (khusus komponen `bahan` ke tanggal acuan `2026-11`), sedangkan komponen lain yang belum tercakup di SSH (`168 - 47 = 121` kode komponen katalog) tetap jatuh ke harga default `katalog.json`.
- **Kecocokan IKK BPS 2025:** **`17/17`** lokasi korpus (dan **`10/10`** pada split `kalibrasi`) cocok 100% terhadap tabel resmi `data/harga/ikk/ikk-2025.json` (`552` entri = `38` provinsi + `514` kab/kota).
- **Validitas Provenance (`provenanceValid`):** **`253 / 253`** (`100%`) baris non-outlier di `data/harga/2026-Q4/referensi-draft.json` (`268` entri total termasuk `15` entri bertanda `outlier: true`) memiliki sitasi sumber (`sourceId`) dan nomor halaman valid (atau `lokasi: "nasional"` dengan `sourceId: "median-ssh-ikk-2025"`).

---

## 2. Cakupan SSH 2026-Q4 & IKK BPS 2025 per Daerah Korpus (`9` Kota/Kabupaten, `17` Kasus)

| # | Lokasi Korpus (`lokasi`) | Provinsi | IKK BPS 2025 | Status IKK | Status SSH Pemda `2026-Q4` | Sumber / Alasan Teknis |
|---|---|---|---:|:---:|:---:|---|
| 1 | **Banjarmasin** | Kalimantan Selatan | `100.73` | Ada | **ADA (`2/17` kasus penuh; `1/10` `kalibrasi`)** | Perwali Banjarmasin No. 66 Tahun 2024 (`banjarmasin-perwali-66-2024`, `22` entri non-outlier / `23` total di `referensi-banjarmasin.json`). |
| 2 | **Lombok Barat** | Nusa Tenggara Barat | `100.19` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kab. Lombok Barat di `data/harga/2026-Q4/`. |
| 3 | **Bogor** | Jawa Barat | `109.26` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kota/Kab. Bogor di `data/harga/2026-Q4/` (dokumen Jabar yang tersedia baru Kota Depok, Kab. Bandung, & Kota Cimahi). |
| 4 | **Medan** | Sumatera Utara | `93.52` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Berkas `harga-medan-hspk-2025.pdf` (Perwali Medan No. 16 Tahun 2025) berisi **HSPK kegiatan** (Lampiran I & rincian analisis Lampiran II), bukan SSH/HSD komponen dasar; rincian Lampiran II memakai nilai komponen ter-markup/tidak setara HSD dasar (mis. `Semen Portland PC` `Rp 3.624/kg`, `Pekerja Semi Terlatih` `Rp 181.561/OH`, `Pasir` `Rp 85.688/m³`) sehingga tidak diekstrak ke komponen dasar. |
| 5 | **Pagar Alam** | Sumatera Selatan | `92.25` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kota Pagar Alam di `data/harga/2026-Q4/`. |
| 6 | **Pekanbaru** | Riau | `90.47` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kota Pekanbaru di `data/harga/2026-Q4/`. |
| 7 | **Samarinda** | Kalimantan Timur | `107.38` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kota Samarinda di `data/harga/2026-Q4/`. |
| 8 | **Minahasa Utara** | Sulawesi Utara | `102.83` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Belum ada berkas SSH/SHS Kab. Minahasa Utara di `data/harga/2026-Q4/`. |
| 9 | **Padang** | Sumatera Barat | `94.41` | Ada | **TIDAK ADA** -> `Ref nasional × IKK` | Perwako Padang No. 7 Tahun 2025 yang sempat diperiksa pada ronde riset hanya berisi SBU/honorarium non-konstruksi tanpa daftar harga material/upah bangunan (`SOURCES.md`). |

### Mengapa `15/17` Kasus Korpus Masih Jatuh ke `Ref nasional × IKK BPS 2025`?

1. **Kesenjangan geografi sumber SSH (`8` daerah di `2026-Q4` vs `9` lokasi korpus):** Delapan SSH/SHS Pemda yang berhasil diekstrak ke komponen dasar saat ini didominasi Pulau Jawa (`Semarang`, `Yogyakarta`, `Depok`, `Kab. Bandung`, `Cimahi`, `Malang`) dan dua kota Kalimantan (`Pontianak`, `Banjarmasin`). Hanya **Banjarmasin** (`2/17` kasus korpus) yang beririsan langsung dengan korpus RAB nyata.
2. **Dokumen daerah lain di repo tidak memuat HSD/SSH konstruksi dasar:** Selain `8` daerah di atas, `data/harga/2026-Q4/` memuat 4 PDF tambahan yang telah diperiksa ulang di Fase F2:
   - `harga-medan-hspk-2025.pdf` (149 hlm.): Perwali Medan No. 16/2025 tentang **HSPK kegiatan** (bukan HSD/SSH komponen dasar).
   - `harga-sleman-asb-2025.pdf` (115 hlm.): Lampiran I Perbup Sleman No. 54/2024 tentang **ASB/HSPK pekerjaan terpasang**.
   - `harga-bantul-shs-2025.pdf` (88 hlm.): Perbup Bantul No. 30/2025 (SBU/honorarium non-konstruksi).
   - `harga-jakarta-shs-2025.pdf` (5 hlm.): Pergub DKI Jakarta No. 24/2024 batang tubuh tanpa lampiran daftar harga.
3. **Ketiadaan SSH resmi daring bebas-CAPTCHA untuk 8 kota korpus lainnya:** Publikasi Perwali/Perbup SSH untuk `Lombok Barat`, `Bogor`, `Pagar Alam`, `Pekanbaru`, `Samarinda`, `Minahasa Utara`, `Padang`, maupun SSH dasar `Medan` belum tersedia di repositori maupun di basis Peraturan BPK yang terunduh sah saat ini (Aturan A5 melarang mengarang harga).

---

## 3. Rekap 8 Daerah SSH `2026-Q4` & Referensi Nasional (`referensi-draft.json`)

Pipeline: `cd modul-rab-arena && ./node_modules/.bin/tsx scripts/harga/jalankan-riset.ts --draft-only`

| Sumber Daerah / Nasional | `sourceId` | Total Terekstrak | Non-Outlier | Outlier | Perlu Tinjau | File |
|---|---|---:|---:|---:|---:|---|
| Kota Semarang | `semarang-perwali-6-2025` | 30 | 28 | 2 | 0 | `referensi-semarang.json` |
| Kota Yogyakarta | `jogja-kepwal-270-2024` | 15 | 15 | 0 | 13 | `referensi-yogyakarta.json` |
| Kota Depok | `depok-perwali-25-2024` | 48 | 46 | 2 | 38 | `referensi-depok.json` |
| Kab. Bandung | `kab-bandung-perbup-55-2025` | 22 | 20 | 2 | 0 | `referensi-kab-bandung.json` |
| Kota Cimahi | `cimahi-perwal-13-2024` | 27 | 27 | 0 | 41 | `referensi-cimahi.json` |
| Kota Malang | `malang-perwali-14-2025` | 33 | 28 | 5 | 28 | `referensi-malang.json` |
| Kota Pontianak | `pontianak-perwali-27-2025` | 23 | 20 | 3 | 7 | `referensi-pontianak.json` |
| Kota Banjarmasin | `banjarmasin-perwali-66-2024` | 23 | 22 | 1 | 13 | `referensi-banjarmasin.json` |
| **Referensi nasional** | `median-ssh-ikk-2025` | **47** | **47** | 0 | — | `referensi-nasional.json` |
| **Total Bundel UI (`referensi-draft.json`)** | — | **268** | **253** | **15** | 140 | `referensi-draft.json` |

---

## 4. Audit Komponen & Perbaikan Umum Pemetaan/Ekstraksi (`kalibrasi`)

Audit perbandingan `DEFAULT_PUBLISHED_REFERENCES` (`2026-Q4`) vs default `katalog.json` pada 10 kasus `kalibrasi` menemukan cacat pemetaan/satuan umum berikut (tanpa aturan per ID kasus atau per kota korpus):

1. **`B.PNL` ("Panel listrik + MCB") salah mencocokkan box MCB plastik kosong:** `pemetaan-komponen.json` sebelumnya mencocokkan `Box MCB` / `MCB Box` kosong (`Rp 97.402–408.600` di Yogyakarta, Kab. Bandung, Depok, Semarang) terhadap `B.PNL` (`Rp 1.650.000` panel lengkap + MCB), menekan biaya panel `-77,3%` (`-Rp 12,82 juta` agregat di 10 kasus `kalibrasi`). Diperbaiki dengan mengecualikan `box mcb` / `mcb box` / `box panel` kosong dari `B.PNL`.
2. **`B.KYU.BKS` ("Papan kayu kelas III (bekisting)") tercemar kayu Meranti Kelas I & kurang ejaan `begesting`:** Di Depok p.19, `Papan Kayu Meranti Kls I` (`Rp 6.036.300/m³`) dan `Meranti Batu` (`Rp 10.336.000/m³`) ikut cocok sehingga menutupi `Kayu papan klas 3 (Albasia)` (`Rp 2.625.000/m³`), menaikkan `B.KYU.BKS` `+61,4%` vs katalog (`+Rp 8,44 juta` agregat). Diperbaiki dengan mengecualikan kelas I/II/Meranti Batu dan menambahkan ejaan `begesting` (Malang p.231 `Rp 1.402.700/m³`), sehingga median nasional IKK `B.KYU.BKS` turun wajar dari `Rp 5.559.039` -> `Rp 2.958.520/m³`.
3. **`B.CAT`, `B.CAT.INT`, `B.CAT.PLF`, `B.CAT.DSR`, & `B.WPF` tercampur cat eksterior/dasar serta melewatkan kemasan `kg`:**
   - `B.CAT` & `B.CAT.INT` sebelumnya ikut mencocokkan `Cat Tembok (Eksterior)` (`Rp 86.000/kg` Banjarmasin p.41) dan ejaan Inggris `exterior` (Malang p.172), serta `Semarang M.66` (`Cat Dasar` `Rp 47.300/kg`) sebelumnya tercatat pada `B.CAT.EKS` alih-alih `B.CAT.DSR`.
   - Menambahkan konversi kemasan `Buah`/`Galon`/`Pail` bermassa `N kg` eksplisit untuk cat (Malang p.172) & waterproofing (Depok p.27 `5 kg Galon`, `20 kg Pail`).
4. **`B.BTR` & `B.BTR.BH` ("Bata merah") melewatkan istilah `Batu Bata`:** Hanya mencocokkan `^bata merah`, melewatkan `Batu Bata biasa` (Depok p.134 `Rp 1.100/bh`), `Batu Bata Ukuran Bata` (Banjarmasin p.64 `Rp 900/bh`), dan `Batu Bata Merah` (Cimahi p.21 `Rp 900/bh`), sehingga sebelumnya hanya Malang (`Rp 1.850`) & Semarang (`Rp 690`) yang masuk (median naik menjadi `Rp 1.275/bh`). Dengan mencocokkan `^batu bata` standar (mengecualikan bata tahan api/ringan/press/klingker), median nasional kembali wajar ke `~Rp 997/bh`.
5. **`B.DLK` ("Dolken ø 8–10 cm, 4 m") & `B.SMN` (`zak`) & `B.GTG.BTN.BH`:**
   - `B.DLK` di Pontianak p.13 sebelumnya memasukkan cerucuk panjang `6 m` (`Rp 67.000`) & `11 m` (`Rp 150.000`) sehingga median melonjak ke `Rp 41.500` alih-alih `Rp 14.000` (`Pj. 3,8 M`); serta parser Banjarmasin ditambahkan token `bt` agar `Dolken Sedana dia 8 - 10 x 400 cm` (p.65 `Rp 25.000`) terekstrak.
   - `B.SMN` & `B.SMN.KG` pada satuan `zak` disamakan `requirePattern`-nya dengan `sak` (`50 kg|portland`), memulihkan `Semen Portland Tonasa` Banjarmasin p.59 (`Rp 83.000/zak`).
   - `B.GTG.BTN.BH` mengecualikan genteng aksesori (`tepi/kiri/kanan/sudut/apex/bawah/double/ujung`) sehingga Cimahi p.33 memakai genteng beton standar (`Rp 14.000/buah`), bukan genteng tepi (`Rp 51.000/buah`).
6. **Parser multi-baris Cimahi & tanggal median `referensi-nasional.ts`:**
   - `ekstrak-ssh.ts` kini membaca baris prefix spesifikasi di atas nomor urut untuk layout tabel Cimahi (`C 75 tebal = 0,60..0,75`, `Reng 28/30 mm`, `Batu Bata Merah`), memulihkan `B.C75.BTG` (`Rp 86.000/btg`) dan `B.R32.BTG` (`Rp 37.500/btg`) di Cimahi (median nasional `B.C75.BTG` turun `Rp 118.059 -> Rp 109.203/btg`).
   - `referensi-nasional.ts` memakai **median** `tanggalBerlaku` (`2025-01-01` saat mayoritas SSH sumber berlaku 2025) alih-alih nilai maksimum (`2026-01-01` dari 1 daerah Kab. Bandung), agar eskalasi waktu IHPB konsisten antar-komponen.

### Dampak pada Split `kalibrasi` (`10` Kasus, Sebelum vs Sesudah F2 Harga)

| Metrik Split `kalibrasi` (Config `(b)`) | Awal F2 (sesudah eskalasi tunggal) | Sesudah Perbaikan Data Harga F2 | Perubahan |
|---|---:|---:|---:|
| **Uji 2 — Median Selisih Harga Satuan** (`51` pasangan) | `60.46%` | **`57.42%`** | **`-3.04 pp`** |
| **Uji 2 — Dengan `priceOverrides`** (`rab-20`, `18` pasangan) | `76.70%` | **`74.57%`** | **`-2.13 pp`** |
| **Median Abs Error (`kalibrasi`, `n=10`)** | `27.05%` | **`27.05%`** | Stabil (`Mean: 31.65%`) |
| **Outlier Antardaerah (`2026-Q4`)** | `15` dari `211` (`243` bersih) | **`15` dari `221` (`253` bersih)** | `+10` entri bersih |
| **Provenance Valid Non-Outlier** | `243/243` (`100%`) | **`253/253` (`100%`)** | Tetap `100%` |
