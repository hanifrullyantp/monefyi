# J7 — Harapan Keluaran Fixture `contoh-whatsapp-30-nov-5-des.txt`

Acuan verifikasi otomatis pada org demo untuk data contoh 30 Nov – 5 Des 2026 (**29 baris input asli**, **31 baris alokasi pratinjau** setelah pembagian multi-proyek berbasis hari, total nominal **Rp 5.890.000**).

## Ringkasan Invarian Wajib
1. **Total masukan & total pratinjau:** `29` catatan sumber → `31` baris tabel pratinjau, total rupiah tepat **Rp 5.890.000**.
2. **Pembagian proporsi hari Tyo (kode, bulat rupiah, jumlah persis sama):**
   - `660.000 gaji Tyo 4.5 hari Verita, 1 hari kanopi aloevera (Indra)` → `4.5 / 5.5` & `1 / 5.5`:
     - `Verita` = **Rp 540.000** (`upah`)
     - `kanopi aloevera` = **Rp 120.000** (`upah`)
     - Jumlah = **Rp 660.000** (selisih pembulatan 0).
   - `65.000 tmbahan BBM Tyo 5 hari Verita 1 hari kanopi aloevera (Indra)` → `5 / 6` & `1 / 6`:
     - `Verita` = **Rp 54.167** (`bbm`)
     - `kanopi aloevera` = **Rp 10.833** (`bbm`)
     - Jumlah = **Rp 65.000** (`tmbahan` dinormalkan ke `tambahan`, kategori `bbm`, bukan `upah`).
3. **Semua `Tambahan BBM ...` masuk kategori `bbm` (bukan `upah`):**
   - `50.000 tambahan BBM Amat & Gustam 4 hari kanopi aloevera (Indra)` → `bbm`.
   - `75.000 Tambahan BBM Madil 6 hari Verita (Indra)` → `bbm`.
   - `65.000 tmbahan BBM Tyo ...` → `bbm`.
4. **Kurung `(Indra)` vs `(Indra 100K)` / `(Indra 100)`:**
   - Setiap `(Indra...)` dikenali sumber dana **hutang ke Indra** (bukan biaya kas ganda).
   - 3 baris `(Indra 100K)` (`1/12`, `2/12`, `5/12`) dan 1 baris `(Indra 100)` (`4/12`) ditandai **ambiguousParenthetical = "100K"/"100"** dan memicu pertanyaan klarifikasi ("Apakah angka di kurung berarti upah harian/potongan, bukan nominal transaksi kedua?"). **Dilarang** menciptakan catatan nominal Rp 100.000 kedua.
5. **Baris tanpa proyek wajib ditanyakan, tidak ditebak:**
   - `2/12`: `10.000 makanan kawan² di lokasi (Indra)` → dinormalkan `makanan kawan2 di lokasi`, `project = null`, status `perlu_dicek` + tombol tanya proyek (`Verita` atau `kanopi aloevera`?).
   - `3/12`: `10.000 makanan kawan2 di lokasi (Indra)` → dinormalkan identik, `project = null`, status `perlu_dicek` + tanya proyek.
6. **Multi-barang dalam 1 baris:** tetap 1 catatan dengan nominal induk dan `subItems[]` berisi rincian barang (pemecahan opsional di tabel bila memengaruhi pencocokan RAP).

## Tabel Rincian 29 Baris Input
| # | Tanggal | Nominal (Rp) | Proyek | Kategori | Sumber Dana | Catatan / Flag Harapan |
|---|---|---|---|---|---|---|
| 1 | 2026-11-30 | 215.000 | Verita | bahan | Hutang: Indra | 3 sub-barang (engsel 180° 2 psg, engsel SS 2 psg, amplas 1 m) |
| 2 | 2026-11-30 | 150.000 | Verita | bahan | Hutang: Indra | `20 m edging PVC 4.2 cm` |
| 3 | 2026-12-01 | 263.000 | Verita | bahan | Hutang: Indra | 3 sub-barang |
| 4 | 2026-12-01 | 63.000 | Verita | bahan | Hutang: Indra | 2 sub-barang |
| 5 | 2026-12-01 | 159.000 | Verita | bahan | Hutang: Indra | 3 sub-barang |
| 6 | 2026-12-01 | 120.000 | Verita | upah | Hutang: Indra | `perlu_dicek`: keterangan kurung `100K`, sensitif SDM |
| 7 | 2026-12-02 | 679.000 | Verita | bahan | Hutang: Indra | 3 sub-barang |
| 8 | 2026-12-02 | 120.000 | Verita | upah | Hutang: Indra | `perlu_dicek`: keterangan kurung `100K`, sensitif SDM |
| 9 | 2026-12-02 | 1.500 | Verita | bahan | Hutang: Indra | `1 pce baut 2"` |
| 10 | 2026-12-02 | 10.000 | *Kosong (tanya)* | konsumsi | Hutang: Indra | `perlu_dicek`: tanpa proyek, norm `makanan kawan2 di lokasi` |
| 11 | 2026-12-03 | 282.500 | kanopi aloevera | bahan | Hutang: Indra | `baut atap 1 bks seng polos 5.5 m` |
| 12 | 2026-12-03 | 186.000 | kanopi aloevera | bahan | Hutang: Indra | `kawat las rd 260 4 kg` |
| 13 | 2026-12-03 | 120.000 | kanopi aloevera | upah | Hutang: Indra | `perlu_dicek` (opsional/ok jika proyek cocok), sensitif SDM |
| 14 | 2026-12-03 | 10.000 | *Kosong (tanya)* | konsumsi | Hutang: Indra | `perlu_dicek`: tanpa proyek, norm `makanan kawan2 di lokasi` |
| 15 | 2026-12-04 | 9.000 | Verita | bahan | Hutang: Indra | `edging hitam polos 1 m` |
| 16 | 2026-12-04 | 86.000 | Verita | alat | Hutang: Indra | 3 sub-barang (spidol Joyko, spidol OHP, pen 1 kotak periode kerjaan) |
| 17 | 2026-12-04 | 120.000 | Verita | upah | Hutang: Indra | `perlu_dicek`: keterangan kurung `100`, sensitif SDM |
| 18 | 2026-12-04 | 35.000 | Verita | bahan | Hutang: Indra | `1 tube silikon hitam` |
| 19 | 2026-12-04 | 33.000 | Verita | bahan | Hutang: Indra | 2 sub-barang |
| 20 | 2026-12-04 | 8.000 | Verita | alat | Hutang: Indra | `2 pcs sikat gigi` |
| 21 | 2026-12-05 | 150.000 | Verita | bahan | Hutang: Indra | 2 sub-barang |
| 22 | 2026-12-05 | 120.000 | Verita | upah | Hutang: Indra | `perlu_dicek`: keterangan kurung `100K`, sensitif SDM |
| 23 | 2026-12-05 | 720.000 | kanopi aloevera | upah | Hutang: Indra | `gaji Gustam 4 hari`, sensitif SDM |
| 24 | 2026-12-05 | 480.000 | kanopi aloevera | upah | Hutang: Indra | `gaji Amat 4 hari`, sensitif SDM |
| 25 | 2026-12-05 | 50.000 | kanopi aloevera | bbm | Hutang: Indra | `tambahan BBM Amat & Gustam 4 hari` |
| 26 | 2026-12-05 | 900.000 | Verita | upah | Hutang: Indra | `gaji Madil 6 hari`, sensitif SDM |
| 27 | 2026-12-05 | 75.000 | Verita | bbm | Hutang: Indra | `Tambahan BBM Madil 6 hari` |
| 28 | 2026-12-05 | 660.000 | Verita (540.000) + kanopi aloevera (120.000) | upah | Hutang: Indra | Split proporsi hari 4.5 : 1, sensitif SDM |
| 29 | 2026-12-05 | 65.000 | Verita (54.167) + kanopi aloevera (10.833) | bbm | Hutang: Indra | Split proporsi hari 5 : 1 |
