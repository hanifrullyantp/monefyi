# Sumber Korpus RAB Rumah Nyata (`data/benchmark/rab-nyata/`)

Diambil & diperbarui tanggal: `2026-12-06`  
Tujuan: Benchmark empiris untuk mengukur akurasi modul estimasi RAB rumah tinggal (`modul-rab-arena`) terhadap RAB AHSP, RAB kontraktor/pasar, dan biaya aktual/RAP lapangan yang dipublikasikan secara terbuka (*open-access*).

---

## Ringkasan Split & Cakupan (17 Kasus Aktif)

- **Total kasus aktif**: **17 kasus** (dari **12 publikasi ilmiah / tugas akhir open-access** lintas **9 provinsi**: Sulawesi Utara, NTB, Jawa Barat, Sumatera Utara, Kalimantan Selatan, Sumatera Selatan, Riau, Kalimantan Timur, Sumatera Barat).
  - **Set `kalibrasi` (10 kasus / 58,8%)**: `rab-03a`, `rab-04`, `rab-06a`, `rab-07`, `rab-09a`, `rab-17`, `rab-18a`, `rab-19`, `rab-20`, `rab-21a`.
  - **Set `uji` (7 kasus / 41,2%)**: `rab-01`, `rab-03b`, `rab-06b`, `rab-08`, `rab-09b`, `rab-18b`, `rab-21b`.
- **Aturan split deterministik (diperbarui `2026-12-06`)**: Split `15` kasus sebelumnya dipertahankan. Pada batch `rab-21` (2 varian rumah tipe `120 m²`), `rab-21a` (konvensional) ditempatkan di `kalibrasi` dan `rab-21b` (aman gempa SNI 1726-2019) ditempatkan di `uji` untuk menguji generalisasi *out-of-sample* kelas `> 90 m²` sambil menjaga rasio `10 / 7` (`58,8% / 41,2%`).
- **Sebaran kelas ukuran & lantai**:
  - `≤ 45 m²`: **11 kasus** (`28 m²`: 1; `30 m²`: 2; `36 m²`: 6; `45 m²`: 2).
  - `46–90 m²`: **4 kasus** (`60 m²`: 1; `67 m²`: 1; `70 m²`: 1; `78 m²`: 1).
  - **`> 90 m²`: 2 kasus** (`rab-21a` `120 m²`, `rab-21b` `120 m²`).
  - **2 lantai: 3 kasus** (`rab-01` 78 m², `rab-04` 67 m², `rab-20` 70 m²); **1 lantai: 14 kasus**.
- **Jenis pembanding**:
  - `komparasi_rab_vs_aktual`: **6 kasus** (`rab-01`, `rab-03a`, `rab-03b`, `rab-04`, `rab-06a`, `rab-06b`) — ada RAB AHSP sekaligus RAP/aktual kontraktor.
  - `rab_ahsp`: **8 kasus** (`rab-07`, `rab-08`, `rab-09a`, `rab-09b`, `rab-18a`, `rab-18b`, `rab-21a`, `rab-21b`).
  - `rab_kontraktor`: **3 kasus** (`rab-17`, `rab-19`, `rab-20`) — memakai harga pasar/kontraktor daerah (dengan catatan `rab-19` turut memuat biaya pelaksana `totalAktualKontraktor`).
  - Rincian volume item (`volumes[]` / `items[]`): **8 kasus** (`rab-08`, `rab-09a`, `rab-18a`, `rab-18b`, `rab-19`, `rab-20`, `rab-21a`, `rab-21b`).
  - Daftar harga dasar upah & bahan (`harga-dasar.json`): **1 kasus** (`rab-20`) ditambah harga satuan item terpasang (`rab-19`, `rab-20`, `rab-21a`, `rab-21b`).
- **Kasus dikecualikan (`status: "dikecualikan"`, tersimpan sebagai folder)**: **7 dokumen** lama (`rab-02`, `rab-05`, `rab-11`, `rab-12`, `rab-13`, `rab-14`, `rab-16`).

---

## A. Kasus Benchmark Aktif (17 Kasus)

| ID Kasus | Split | Kota / Provinsi | Luas (m²) | Lantai | Jenis | Tahun Harga | RAB Utama (Rp) | Aktual / Pelaksana (Rp) | PDF & SHA-256 |
|---|---|---|---:|---:|---|---:|---:|---:|---|
| `rab-01-unsrat-tipe78-2lt` | `uji` | Minahasa Utara, Sulawesi Utara | 78 | 2 | `komparasi_rab_vs_aktual` | 2025 | 497.395.000 | 407.724.000 | `rab-01-unsrat-tipe78-2lt/source.pdf` (9 hlm, 507.254 B)<br>`0222672f134d566fb3af6067021344279356af9d080fff5d46c62825653b95c4` |
| `rab-03a-itka-tipe28-lombok` | `kalibrasi` | Lombok Barat, NTB | 28 | 1 | `komparasi_rab_vs_aktual` | 2026 | 106.240.000 | 76.480.000 | `rab-03-itka-anaya-lombok/source.pdf` (11 hlm, 585.725 B)<br>`0340642525a1f8d9c7c566ddbb0a5e294a121bff6570747dab21c92eab6e4dd2` |
| `rab-03b-itka-tipe45-lombok` | `uji` | Lombok Barat, NTB | 45 | 1 | `komparasi_rab_vs_aktual` | 2026 | 204.430.000 | 171.840.000 | `rab-03-itka-anaya-lombok/source.pdf` (11 hlm, 585.725 B)<br>`0340642525a1f8d9c7c566ddbb0a5e294a121bff6570747dab21c92eab6e4dd2` |
| `rab-04-umt-bogor-2lt` | `kalibrasi` | Bogor, Jawa Barat | 67 | 2 | `komparasi_rab_vs_aktual` | 2024 | 684.714.694 | 474.724.502 | `rab-04-umt-bogor-2lt/source.pdf` (9 hlm, 844.562 B)<br>`c65c9cb91c914f5d2426b1e34caeebfc5088b5c86c86ecd80bab111e96617bc5` |
| `rab-06a-polmed-tipe30-tunggal-medan` | `kalibrasi` | Medan, Sumatera Utara | 30 | 1 | `komparasi_rab_vs_aktual` | 2024 | 67.507.369 | 57.846.150 | `rab-06-polmed-30-75-medan/source.pdf` (8 hlm, 514.963 B)<br>`637efb202e0f5ee79f3d0fd30c82733afd7aa75ff3a02268514f0ec1a33362ca` |
| `rab-06b-polmed-tipe30-kopel-medan` | `uji` | Medan, Sumatera Utara | 30 | 1 | `komparasi_rab_vs_aktual` | 2024 | 63.058.358 | 53.382.054 | `rab-06-polmed-30-75-medan/source.pdf` (8 hlm, 514.963 B)<br>`637efb202e0f5ee79f3d0fd30c82733afd7aa75ff3a02268514f0ec1a33362ca` |
| `rab-07-poliban-36-banjarmasin` | `kalibrasi` | Banjarmasin, Kalimantan Selatan | 36 | 1 | `rab_ahsp` | 2022 | 131.620.366 | — | `rab-07-poliban-36-banjarmasin/source.pdf` (10 hlm, 696.905 B)<br>`8322f9c1b030dd5ca180921f4bd3e01e76511828096192b3459f7ecf1bcdfc2a` |
| `rab-08-poliban-45-banjarmasin` | `uji` | Banjarmasin, Kalimantan Selatan | 45 | 1 | `rab_ahsp` | 2020 | 158.276.526 | — | `rab-08-poliban-45-banjarmasin/source.pdf` (13 hlm, 1.836.840 B)<br>`79f0c024e359487a9a9f8f888faf497565e0cda60788b6edb6ec6e6926aa6d79` |
| `rab-09a-poltekbang-36-pagaralam-batamerah` | `kalibrasi` | Pagar Alam, Sumatera Selatan | 36 | 1 | `rab_ahsp` | 2024 | 223.359.226 | — | `rab-09-poltekbang-36-pagaralam/source.pdf` (8 hlm, 679.586 B)<br>`99ac55f9f8643c4ef6a89b3969279be95a7e9e9bad7e62849348d7e853046eb4` |
| `rab-09b-poltekbang-36-pagaralam-bataring` | `uji` | Pagar Alam, Sumatera Selatan | 36 | 1 | `rab_ahsp` | 2024 | 214.963.281 | — | `rab-09-poltekbang-36-pagaralam/source.pdf` (8 hlm, 679.586 B)<br>`99ac55f9f8643c4ef6a89b3969279be95a7e9e9bad7e62849348d7e853046eb4` |
| `rab-17-uir-36-pekanbaru` | `kalibrasi` | Pekanbaru, Riau | 36 | 1 | `rab_kontraktor` | 2017 | 108.066.655 | — | `rab-17-uir-36-pekanbaru/source.pdf` (92 hlm, 1.836.700 B)<br>`68ee68c0d7b0835d9e41690e78d57b4a411b7dd3af0329ba0b334f16dfd24e56` |
| `rab-18a-poltekbang-36-samarinda-batamerah` | `kalibrasi` | Samarinda, Kalimantan Timur | 36 | 1 | `rab_ahsp` | 2025 | 234.145.073 | — | `rab-18-poltekbang-36-samarinda/source.pdf` (10 hlm, 1.489.929 B)<br>`e7cb3bedfebd564f8db3679a9ed21c2296b3299fd59d1e36dc31b53c453da3b7` |
| `rab-18b-poltekbang-36-samarinda-batako` | `uji` | Samarinda, Kalimantan Timur | 36 | 1 | `rab_ahsp` | 2025 | 219.861.449 | — | `rab-18-poltekbang-36-samarinda/source.pdf` (10 hlm, 1.489.929 B)<br>`e7cb3bedfebd564f8db3679a9ed21c2296b3299fd59d1e36dc31b53c453da3b7` |
| `rab-19-unsrat-60-greenhill-minut` | `kalibrasi` | Minahasa Utara, Sulawesi Utara | 60 | 1 | `rab_kontraktor` | 2014 | 182.190.442 | 197.919.261 | `rab-19-unsrat-60-greenhill-minut/source.pdf` (8 hlm, 551.979 B)<br>`e8b9c0c0710b75d4ebaf1197362d9a898dd0f58c7f455311b6e84f2fd004b809` |
| `rab-20-unsrat-70-purikelapagading-minut` | `kalibrasi` | Minahasa Utara, Sulawesi Utara | 70 | 2 | `rab_kontraktor` | 2025 | 462.593.289 | — | `rab-20-unsrat-70-purikelapagading-minut/source.pdf` (13 hlm, 1.499.397 B)<br>`3f9f5fe069abba06c791e33bcd23ead4facfba33b440d52a6a8342995f5627f2` |
| `rab-21a-pnp-120-konvensional-padang` | `kalibrasi` | Padang, Sumatera Barat | 120 | 1 | `rab_ahsp` | 2024 | 387.223.000 | — | `rab-21-pnp-120-padang/source.pdf` (11 hlm, 599.252 B)<br>`c5bd6c48076c7130fe8bf2d0a3fec6f2d45cdbbf581cf76409cb29741eec86cd` |
| `rab-21b-pnp-120-gempa-padang` | `uji` | Padang, Sumatera Barat | 120 | 1 | `rab_ahsp` | 2024 | 407.592.070 | — | `rab-21-pnp-120-padang/source.pdf` (11 hlm, 599.252 B)<br>`c5bd6c48076c7130fe8bf2d0a3fec6f2d45cdbbf581cf76409cb29741eec86cd` |

### Detail Sitasi & Catatan Per Sumber Aktif

1–7. Kasus `rab-01` s.d. `rab-09b` — sitasi sama seperti baseline 2026-12-01.
8. **`rab-17-uir-36-pekanbaru`** — Pangestu (2019), *Analisis Life Cycle Cost Pada Pembangunan Perumahan (Studi Kasus Perumahan Mutiara Garuda Sakti)*, Tugas Akhir Teknik Sipil Universitas Islam Riau.
   - URL: https://repository.uir.ac.id/9279/1/133110492.pdf
   - Catatan: Tabel 5.1 (hlm. 65 PDF) 5 paket berjumlah tepat Rp 108.066.655,19 tanpa PPN terpisah. Tabel 5.2–5.8 merinci sub-biaya awal arsitektur (atap, plafon, cat, keramik lantai, kusen & pintu/jendela).
9. **`rab-18a-poltekbang-36-samarinda-batamerah` & `rab-18b-poltekbang-36-samarinda-batako`** — Saputra, Suryono, & Triyono (2025), *Analisis Perbandingan Pembangunan Rumah Dinas Type 36 dengan Menggunakan Bata Merah dan Batako di Bandar Udara APT Pranoto Samarinda*, *Prosiding SNITP* Poltekbang Surabaya.
   - URL: https://ejournal.poltekbangsby.ac.id/index.php/SNITP/article/download/2506/2304/7285
   - Catatan: Hlm. 7 mencantumkan 36 volume item pekerjaan (`volumes[]`); hlm. 8 memuat rekap 6 paket + PPN 11%. Pada varian `rab-18b` (batako), margin kanan PDF memotong 1 digit sen terakhir di kolom kanan (`Arsitektur 54.479.265,1_`; `Real cost(A) 198.073.377,8_`), dan baris PPn tercetak `21.778.907,5_` mengalami salah ketik sumber Rp 9.164 dibanding `11% × 198.073.377,81 = 21.788.071,56`, sedangkan `jumlah total` tercetak utuh `Rp 219.861.449,37` (`= 198.073.377,81 × 1,11`).
10. **`rab-19-unsrat-60-greenhill-minut`** — Lantang, Sompie, & Malingkas (2014), *Perencanaan Biaya dengan Menggunakan Perhitungan Biaya Nyata Pada Proyek Perumahan (Studi Kasus Perumahan Green Hill Residence)*, *Jurnal Sipil Statik* Vol. 2 No. 2, UNSRAT.
    - URL: https://ejournal.unsrat.ac.id/v3/index.php/jss/article/download/4679/4207
    - Catatan: Memuat BoQ 15 paket beserta volume & harga satuan (`hlm. 75–79`) dengan biaya nyata Rp 182.190.442,12 dan biaya kontrak pelaksana Rp 197.919.260,58. Karena tabel Rekapitulasi sumber (`hlm. 79–80`) memiliki kesalahan salin di 4 baris paket sehingga jumlahnya berselisih `+Rp 1.636.339` (`Rp 183.826.781` vs `TOTAL` tercetak `Rp 182.190.442`), `rekapPaket` memakai **subtotal paket tabel BoQ** yang jumlahnya tepat sama dengan `TOTAL` tercetak (`selisihAritmetikaRab = 0`), sementara angka tabel Rekapitulasi asli disimpan utuh di `boq.rekapTabelSumber` (Opsi C).
11. **`rab-20-unsrat-70-purikelapagading-minut`** — Pelealu, Tjakra, & Pratasis (2025), *Analisis Biaya dan Material Pembangunan Rumah Tipe 70/105 Pada Perumahan Puri Kelapa Gading, Minahasa Utara*, *TEKNO* Vol. 23 No. 91, UNSRAT.
    - URL: https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/60974/48936/152973
    - Catatan: Rumah 2 lantai; Tabel 1–2 (`hlm. 318–319`) menjadi `harga-dasar.json`; Tabel 6 (`hlm. 323–324`) menyediakan rincian `items[]` untuk Arsitektur (Lt.1, Lt.2, Atap) & MEP; Tabel 7 (`hlm. 324`) menyediakan rekap 5 paket: Subtotal 1 `Rp 382.308.503,41` + Profit 10% `Rp 38.230.850,34` = `Rp 420.539.353,75` + PPN `Rp 42.053.935,37` (label tertulis `"12% x (A)"`, angka aktual = `10% × Subtotal 2 = 11% × Subtotal 1`) = `Rp 462.593.289,12`.
12. **`rab-21a-pnp-120-konvensional-padang` & `rab-21b-pnp-120-gempa-padang`** — Mirani, Natalia, Mafriyal, Sari, & Hanum (2024), *Perbandingan Biaya Pembangunan Rumah Sederhana Dengan Rumah Konsep Aman Gempa Berdasarkan Analisa Benefit Cost Ratio Skenario Gempa 50 Tahun*, *Jurnal Ilmiah Poli Rekayasa* Vol. 19 No. 2, Politeknik Negeri Padang.
    - URL: https://jpr-pnp.com/index.php/jpr/article/download/361/228
    - Catatan: Rumah 1 lantai tipe **120 m²** di Kota Padang (variasi konvensional & aman gempa SNI 1726-2019). Tabel 1 (`hlm. 80–83`) menyajikan rincian volume, harga satuan, dan jumlah harga untuk Struktur Bawah, Struktur Atas, Arsitektur, dan Atap (tanpa paket Persiapan & MEP). Rekap Tabel 2 (`rab-21a`): langsung `Rp 352.020.560` + PPN 10% `Rp 35.202.056` = `Rp 387.222.616` (dibulatkan sumber `Rp 387.223.000`). Rekap Tabel 3 (`rab-21b`): langsung `Rp 370.538.245` + PPN 10% `Rp 37.053.825` = `Rp 407.592.070`.

---

## B. Dokumen yang Dikecualikan (`status: "dikecualikan"`, Tersimpan Folder)

| Folder | Judul Singkat | URL Sumber | Alasan Pengecualian |
|---|---|---|---|
| `rab-02-unsrat-2lt-manado` | Rumah Kost 2 Lantai Kleak Manado | https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/44158/40300/99420 | Fungsi rumah kost 24 kamar (~442 m²), melebihi 300 m². |
| `rab-05-unmas-tabanan` | Rumah Dinas Khusus Pejabat Polres Tabanan (374 m²) | https://e-journal.unmas.ac.id/index.php/jikt/article/download/13979/10880 | Luas 374 m² > 300 m² & fokus pembesian. |
| `rab-11-unsur-struktur` | Gedung Perkuliahan Fak. Keperawatan Unsur Cianjur | https://jurnal.unsur.ac.id/index.php/semnastekunsur/article/download/5424/3587 | Gedung kuliah (bukan rumah), struktur atas saja. |
| `rab-12-nusaputra-ahsp2022` | Rumah Tipe 42/98 Serpong Garden | https://repository.nusaputra.ac.id/id/eprint/613/1/Iman%20Nurfalah%20TS22.pdf | Hanya tanah/pondasi & dinding/plesteran. |
| `rab-13-pnj-bim-36` | Perumahan Tipe 36 Konvensional vs BIM | https://repository.pnj.ac.id/id/eprint/19638/ | Lampiran perhitungan RAB memerlukan login (`401`). |
| `rab-14-tridinanti-prita` | Rumah Subsidi Prita Residence 2 | http://repository.univ-tridinanti.ac.id/8605/ | Berkas BAB II–V memerlukan login (`401`). |
| `rab-16-uajy-2lt` | Perancangan Bangunan Gedung (UAJY) | https://repository.uajy.ac.id/id/eprint/31489/ | Gedung perkantoran 3 lantai, bukan rumah tinggal. |

---

## C. Kandidat Diperiksa & Ditolak / Tidak Bisa Diakses (Ronde 2026-12-02)

| Kandidat | URL Sumber | Status & Alasan Penolakan |
|---|---|---|
| `ensiklopediaku_2934` | https://jurnal.ensiklopediaku.org/ojs-2.4.8-3/index.php/erw/article/viewFile/2934/3093 | Ditolak — hanya menghitung struktur rumah tipe 200 m², tidak mencakup arsitektur/MEP lengkap. |
| `poliban_2541` | https://ejurnal.poliban.ac.id/index.php/Teknik_Sipil/article/download/2541/1814 | Ditolak — hanya menghitung perbandingan pelat lantai K-225 vs AAC pada rumah tipe 45. |
| `poliban_14984` | https://ejurnal.poliban.ac.id/index.php/Teknik_Sipil/article/download/14984/1941 | Ditolak — hanya menghitung perbandingan pekerjaan dinding bata ringan vs sandwich panel EPS. |
| `pelitabangsa_16358` | https://repository.pelitabangsa.ac.id/id/eprint/16358/9/Laporan%20KKP.pdf | Ditolak — proyek renovasi rumah tinggal (Cibitung, Bekasi), bukan pembangunan baru lengkap seluruh paket. |
| `itn_4508` | http://eprints.itn.ac.id/4508/8/lampiran.pdf | Ditolak — bukan rumah tinggal (RSU Muhammadiyah Ponorogo). |
| `upnyk` | https://ppid.upnyk.ac.id/public/assets/upload/02791264085417653983.pdf | Ditolak — bukan rumah tinggal (Gedung FTI UPN Veteran Yogyakarta). |
| `usm_2014` | https://eskripsi.usm.ac.id/files/skripsi/C11A/2014/C.111.14.0098/C.111.14.0098-15-File-Komplit-20190222053021.pdf | Ditolak — bukan rumah tinggal (RSUD RAA Soewondo Pati). |
| `uir_8805` | https://repository.uir.ac.id/8805/1/133110456.pdf | Ditolak — bukan rumah tinggal (gedung perkuliahan UIN Suska Riau). |
| `umsu_29051` | https://repository.umsu.ac.id/bitstream/handle/123456789/29051/Al%20Qamalur%20Rahmad%20%282107210014%29%20TEKNIK%20SIPIL%20%20%281%29.pdf?sequence=1&isAllowed=y | Ditolak — bukan rumah tinggal (pondasi Masjid Islamic Center Medan). |
| `umsu_28783` | https://repository.umsu.ac.id/bitstream/handle/123456789/28783/YOHAN%20PUTRA%20NANDA.pdf?sequence=1&isAllowed=y | Ditolak — bukan rumah tinggal (ruko 3 lantai Medan). |
| `umsu_32227` | https://repository.umsu.ac.id/bitstream/handle/123456789/32227/SKRIPSI%20NURHALIMAH%202207210196.pdf?sequence=1&isAllowed=y | Ditolak — bangunan unit rumah kost (Banda Aceh). |
| `uma_19917` | https://repositori.uma.ac.id/bitstream/123456789/19917/1/188110048%20-%20Dwi%20Febriana%20Sitompul%20Fulltext.pdf | Ditolak — proyek peningkatan jalan (bukan rumah tinggal). |
| `ums_57978` | https://eprints.ums.ac.id/57978/1/publication.pdf | Ditolak — gedung kuliah 5 lantai UMS Surakarta. |
| `ums_129729` | https://eprints.ums.ac.id/129729/14/NASKAH%20PUBLIKASI-LANGIT%20AJI%20MAHARDIKA-D100200189.pdf | Ditolak — struktur bawah Jembatan Kali Kemiri. |
| `ubhara_1593` | http://eprints.ubhara.ac.id/1593/5/19.%20lampiran-dikompresi.pdf | Ditolak — proyek perkerasan jalan (Jl. Menganti Surabaya). |
| `poltekbang_575` | https://ejournal.poltekbangsby.ac.id/index.php/approach/article/download/575/512/1294 | Ditolak — redesign toilet terminal Bandara Kalimarau Berau. |
| `unbara_455` | http://repository.unbara.ac.id/id/eprint/455/ | Ditolak — berkas `SKRIPSI DARSI OKTAPIANI.pdf` & `BAB IV.pdf` mengembalikan HTML/redirect (`bukan PDF`), dan judul eprint adalah pasar tradisional. |
| `unsrat_60279` | https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/60279/47953 | Tidak bisa diakses — URL unduhan mengembalikan `404` (`22 bytes`). |
| `unsrat_44149` | https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/44149/40290 | Tidak bisa diakses — respons PDF kosong/HTML 157 B. |
| Jurnal ITNY `equilib` | https://journal.itny.ac.id/index.php/equilib/article/view/1665/988 | Tidak bisa diakses — server mengembalikan HTTP `403`. |
| Jurnal Untan, Polines, UMP | `jurnal.untan.ac.id`, `jurnal.polines.ac.id`, `repository.ump.ac.id` | Tidak bisa diakses — mengembalikan HTTP `403` saat diambil otomatis. |
| Jurnal PNB `3909`, UM Metro `4312`, Poliban `783`/`801` | `jurnal.pnb.ac.id`, `jurnal.ummetro.ac.id`, `ejurnal.poliban.ac.id` | Gagal unduh / timeout / `404` saat diambil otomatis. |
| `unbara_1927` & `unbara_2851` & `unbara_2845` | `repository.unbara.ac.id/id/eprint/1927/`, `/2851/`, `/2845/` | Rumah tipe 150/300 & 280/300 & Griya Melia Asri: Abstrak terbaca (`Rp 231,26 jt`), tetapi `BAB IV` mengembalikan HTTP `401` (terkunci login). |
| `ump_13729`, `itny_1665`, `itny_1687`, `neliti_*`, `polsri_*`, `polines_6099` | `repository.ump.ac.id`, `journal.itny.ac.id`, `neliti.com`, `eprints.polsri.ac.id`, `jurnal.polines.ac.id` | HTTP `403` / tantangan Cloudflare saat diambil otomatis (tidak di-bypass sesuai kebijakan). |
| `unand_v10n2` | `https://jrs.ft.unand.ac.id/index.php/jrs/article/download/v10-n2-ramadhan/9/0` | Ditolak — memuat total biaya variabel rumah tipe `150/155 Lux` (`Rp 539.445.000`) tetapi tanpa rincian `rekapPaket` maupun BoQ item. |
| `untar_jmts_37158` | `https://journal.untar.ac.id/index.php/jmts/article/download/37158/23111/115334` | Ditolak — hanya melaporkan biaya struktur atas (`925 m²`, `1.339 m²`, `882 m²` > 300 m², tanpa paket arsitektur/MEP). |
| `untar_muara_karang`, `untar_ve_22080` | `https://lintar.untar.ac.id/repository/penelitian/buktipenelitian_30245001_4A140826163248.pdf` & `..._10389010_4A090923050508.pdf` | Ditolak — tidak mencantumkan luas bangunan (`m²`) pada naskah sehingga luas tidak dapat diverifikasi. |
| `untar_wakano_985` | `https://lintar.untar.ac.id/repository/penelitian/buktipenelitian_30245001_4A270825063644.pdf` | Ditolak — rumah Cakung `827,65 m²` melebihi batas `300 m²` dan proyek 2 adalah renovasi. |
| `unmas_siimo_145` | `https://jurnal.unismuhpalu.ac.id/index.php/SiimoEngineering/article/download/145/105` | Ditolak — tipe `36/110` dan `45/120` (110/120 adalah luas kavling tanah, bukan luas bangunan). |
