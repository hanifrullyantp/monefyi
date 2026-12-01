# Sumber Korpus RAB Rumah Nyata (`data/benchmark/rab-nyata/`)

Diambil tanggal: `2026-12-01`  
Tujuan: Benchmark empiris untuk mengukur akurasi modul estimasi RAB rumah tinggal (`modul-rab-arena`) terhadap RAB AHSP dan biaya aktual/RAP lapangan yang dipublikasikan secara terbuka (open-access).

---

## Ringkasan Split & Cakupan

- **Total kasus aktif**: **10 kasus** (berasal dari 7 artikel ilmiah open-access lintas 6 provinsi).
  - **Set `kalibrasi` (5 kasus)**: `rab-03a`, `rab-04`, `rab-06a`, `rab-07`, `rab-09a`.
  - **Set `uji` (5 kasus)**: `rab-01`, `rab-03b`, `rab-06b`, `rab-08`, `rab-09b`.
- **Jenis pembanding**:
  - **10 kasus** memiliki nilai **RAB AHSP** (`totalRabAhsp`).
  - **6 kasus** (`rab-01`, `rab-03a`, `rab-03b`, `rab-04`, `rab-06a`, `rab-06b`) sekaligus memiliki nilai **RAP / Biaya Aktual Kontraktor** (`totalAktualKontraktor`).
  - **2 kasus** (`rab-08`, `rab-09a`) memiliki rincian **volume BoQ item-per-item** untuk audit akurasi *quantity takeoff* selain perbandingan harga per paket pekerjaan.
- **Kasus dikecualikan**: **7 dokumen** disimpan sebagai catatan jejak verifikasi (`status: "dikecualikan"`).

---

## A. Kasus Benchmark Aktif (10 Kasus)

| ID Kasus | Split | Kota / Provinsi | Luas (m²) | Lantai | Jenis | Tahun Harga | RAB AHSP (Rp) | Aktual / RAP (Rp) | PDF & SHA-256 |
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

### Detail Sitasi & Catatan Per Sumber Aktif

1. **`rab-01-unsrat-tipe78-2lt`** — Hengkelare, Tjakra, & Sumanti (2026), *TEKNO* Vol. 24 No. 97, Universitas Sam Ratulangi.  
   - URL: https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/70558/54073  
   - Catatan: Membandingkan AHSP Cipta Karya 2025 vs biaya aktual kontraktor. Struktur total = Subtotal langsung + Jasa/Profit 10% + PPN 11% dari subtotal langsung.
2. **`rab-03a-itka-tipe28-lombok` & `rab-03b-itka-tipe45-lombok`** — Mujahadah & Fiana (2026), *SAINTEKES* Vol. 05 No. 03, ITKA.  
   - URL: https://ejournal.itka.ac.id/index.php/saintekes/article/download/487/377  
   - Catatan: Tabel 4 (hlm. 117, Tipe 28 subsidi) & Tabel 5 (hlm. 118, Tipe 45 komersial) membandingkan RAB AHSP 2026 NTB vs biaya aktual lapangan dalam 12 paket tanpa baris PPN terpisah.
3. **`rab-04-umt-bogor-2lt`** — Husyain & Rossaty (2025), *STRUCTURE TEKNIK SIPIL* Vol. 7 No. 2, Universitas Muhammadiyah Tangerang.  
   - URL: https://jurnal.umt.ac.id/index.php/structure/article/download/15713/6804  
   - Catatan: Tabel 3.1 & 3.6 (hlm. 22–23), Pajak 0%. Luas bangunan ~67 m² diukur dari denah Gambar 3.9 (tapak 5×10 m: Lt.1 27,5 m² + Lt.2 39,3 m² + carport 22,5 m²). Pada Tabel 3.1 dua digit terakhir kolom RAB terpotong di PDF, tetapi grand total `Rp 684.714.694` dan RAP `Rp 474.724.502` terbaca utuh.
4. **`rab-06a-polmed-tipe30-tunggal-medan` & `rab-06b-polmed-tipe30-kopel-medan`** — Ginting, Ginting, & Surbakti (2024), *Konferensi Nasional Social & Engineering*, Politeknik Negeri Medan.  
   - URL: https://ojs.polmed.ac.id/index.php/KONSEP2021/article/download/1855/1083/6605  
   - Catatan: Tabel 3 & Tabel 4 (hlm. 1131), hanya menghitung **biaya langsung** 1 unit rumah (tanpa biaya tak langsung/profit/PPN).
5. **`rab-07-poliban-36-banjarmasin`** — Rafik, Cahyani, & Kiswanto (2024), *Jurnal Gradasi Teknik Sipil* Vol. 8 No. 1, Politeknik Negeri Banjarmasin.  
   - URL: https://ejurnal.poliban.ac.id/index.php/Teknik_Sipil/article/download/1408/1505  
   - Catatan: Tabel 1 (hlm. 19) + Gambar 10 (hlm. 18). Harga satuan Kota Banjarmasin 2022 + Overhead & Profit 10%, tanpa PPN.
6. **`rab-08-poliban-45-banjarmasin`** — Cahyani, Rafik, & Rahmawati (2022), *Jurnal Gradasi Teknik Sipil* Vol. 6 No. 1, Politeknik Negeri Banjarmasin.  
   - URL: https://ejurnal.poliban.ac.id/index.php/Teknik_Sipil/article/download/1237/916  
   - Catatan: Lengkap dengan 29 item volume detail (Tabel 1, hlm. 69–70) & rekap (Tabel 5, hlm. 71) berbasis HSBU Banjarmasin 2020 + SNI 2016; kondisi tanah rawa memakai pondasi footplat + pancang galam 224 batang.
7. **`rab-09a-poltekbang-36-pagaralam-batamerah` & `rab-09b-poltekbang-36-pagaralam-bataring`** — Jasdo, Fatimah, & Purwayudhaningsari (2023/2025), *Prosiding SNITP* Poltekbang Surabaya.  
   - URL: https://ejournal.poltekbangsby.ac.id/index.php/SNITP/article/download/2485/2292/7261  
   - Catatan: Denah 6×6 m (36 m²), lengkap 30 item volume detail (pada `rab-09a/boq.json`) & rekap 9 paket + PPN 11%. Makalah ini **tidak menghitung** paket MEP/sanitair.

---

## B. Dokumen yang Dikecualikan (`status: "dikecualikan"`)

Disimpan untuk audit transparansi agar tidak terhitung ulang atau mencemari benchmark rumah tinggal:

| Folder | Judul Singkat | URL Sumber | Berkas & SHA-256 | Alasan Pengecualian |
|---|---|---|---|---|
| `rab-02-unsrat-2lt-manado` | Rumah Kost 2 Lantai Kleak Manado | https://ejournal.unsrat.ac.id/v3/index.php/tekno/article/download/44158/40300/99420 | `source.pdf` (9 hlm, 518.319 B)<br>`1ce70e3e0adba99e95d0209a859f42356caa574bab0c0ee9d6fa408d8cfee9cf` | Fungsi rumah kost 24 kamar (~442 m² keramik lantai), melebihi `CONFIG.maxArea = 300 m²`. |
| `rab-05-unmas-tabanan` | Rumah Dinas Khusus Pejabat Polres Tabanan (374 m²) | https://e-journal.unmas.ac.id/index.php/jikt/article/download/13979/10880 | `source.pdf` (15 hlm, 720.724 B)<br>`b90358f85a66bcfccc9462a814a0f54293442be516384b715b05b93c67b3f9fa` | Luas 374 m² > `CONFIG.maxArea = 300 m²` dan makalah hanya memfokuskan pembesian kolom/balok. |
| `rab-11-unsur-struktur` | Gedung Perkuliahan Fak. Keperawatan Unsur Cianjur | https://jurnal.unsur.ac.id/index.php/semnastekunsur/article/download/5424/3587 | `source.pdf` (6 hlm, 314.789 B)<br>`394655172141f9d577cf8adbd4626d0a0bd0f4aee3403bcb7fdb0d3b8579fff9` | Bukan rumah tinggal (gedung kuliah) dan hanya menghitung struktur atas. |
| `rab-12-nusaputra-ahsp2022` | Rumah Tipe 42/98 Serpong Garden (Iman Nurfalah) | https://repository.nusaputra.ac.id/id/eprint/613/1/Iman%20Nurfalah%20TS22.pdf | `source.pdf` (26 hlm, 649.728 B)<br>`646b783703d0a695619f2b647f339e1708a66ac356cdc790813b364d3307c485` | Hanya menghitung pekerjaan tanah/pondasi & dinding/plesteran, bukan RAB rumah utuh. |
| `rab-13-pnj-bim-36` | Perumahan Tipe 36 Konvensional vs BIM (TA PNJ 2024) | https://repository.pnj.ac.id/id/eprint/19638/ | `Fadhil_Dzaky_A__Naskah_Bagian_1.pdf` (20 hlm, 6.584.842 B)<br>`cfae94c59a3a57c2122f9ae966593dbb09f3d4ecf3004109c7e6aca11b09434a` | Berkas bagian perhitungan RAB & lampiran memerlukan login (`401`) di repository PNJ. |
| `rab-14-tridinanti-prita` | Rumah Subsidi Prita Residence 2 (Skripsi Tridinanti) | http://repository.univ-tridinanti.ac.id/8605/ | `BAB_I.pdf` (18 hlm, 352.164 B)<br>`55c379a18c80697bdad73485ae0a7edd22a0fd32224f65289d376fd705e792c9` | Berkas BAB II–V memerlukan login (`401`) di repository Tridinanti. |
| `rab-16-uajy-2lt` | Perancangan Bangunan Gedung (TA UAJY 170216775) | https://repository.uajy.ac.id/id/eprint/31489/ | `170216775_Bab_5.pdf` (21 hlm, 811.323 B) + Bab 0, 1, 2<br>`0d48b0d0d9e275906084a1e7405a567d32405112d3d3974796d582ab6f703d5e` | Bab II menyatakan fungsi bangunan adalah perkantoran 3 lantai (213–768 m²), bukan rumah tinggal. |

