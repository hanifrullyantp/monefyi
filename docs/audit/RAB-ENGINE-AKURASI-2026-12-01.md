# Audit Akurasi Otak Logika RAB — `modul-rab-arena`

- **Tanggal:** 2026-12-01
- **Lingkup:** engine perhitungan (`src/engine/`), takeoff volume (`src/geometry/derived.ts`), katalog AHSP (`data/katalog/se-47-2026/katalog.json`), konfigurasi (`src/data/config.ts`).
- **Metode:** baca kode dan data, hitung ulang harga satuan dari katalog, bandingkan dengan hasil uji E2E di `docs/audit/RAB-AUDIT-2026-12-01.md` (proyek "Rumah 45 m² · Yogyakarta").
- **Batasan:** belum ada pembanding RAB nyata dari proyek yang sudah dibangun. Angka kepercayaan di bawah adalah **skor rubrik audit**, bukan error terukur.

---

## 1. Skor Kepercayaan

| Kondisi | Skor kepercayaan | Perkiraan rentang kesalahan total | Kelas pemakaian |
|---|---|---|---|
| **Sekarang** | **39 / 100** | sekitar −25% s.d. +40% | Hanya estimasi awal/indikatif. **Belum layak** jadi dasar kontrak atau penawaran mengikat. |
| **T1 — setelah upgrade v2, harga riset resmi + IKK BPS** | **80 / 100** | median ≤ 12% | Penawaran awal di daerah tanpa data lokal |
| **T2 — T1 + buku harga pengguna/SSH daerah + struktur per elemen** | **90 / 100** | median ≤ 8%, ≥ 70% proyek dalam ±10% | Penawaran kontraktor rumah 1–2 lantai |
| **T3 — T2 + kalibrasi ≥ 5 realisasi per daerah/pengguna + struktur dikonfirmasi** | **95 / 100** | median ≤ 5% | Hanya untuk daerah/pengguna yang sudah terkalibrasi |

Prompt upgrade: `docs/prompts/ORCH-RAB-ENGINE-AKURASI.md` (v2). Pada v2, skor akhir = 40% rubrik di bawah + 60% akurasi terukur dari backtest terhadap ≥ 15 RAB nyata.

> [!IMPORTANT]
> 100% tidak realistis untuk RAB apa pun. Angka 95 hanya sah untuk daerah atau pengguna yang punya realisasi proyek. Untuk daerah tanpa data lokal, skor jujur adalah tingkat T1 (sekitar 80).

### Rincian rubrik

| # | Dimensi | Bobot | Skor sekarang | Kontribusi | Target setelah upgrade | Kontribusi |
|---|---|---|---|---|---|---|
| 1 | Harga satuan dasar (upah, bahan, alat per daerah) | 25% | 20 | 5,0 | 85 | 21,3 |
| 2 | Ketepatan koefisien AHSP dan pemetaan analisis | 20% | 40 | 8,0 | 90 | 18,0 |
| 3 | Ketepatan volume (takeoff dari geometri) | 25% | 45 | 11,3 | 85 | 21,3 |
| 4 | Kelengkapan item pekerjaan | 15% | 40 | 6,0 | 90 | 13,5 |
| 5 | Struktur komersial (overhead, profit, PPN, SMKK, pembulatan) | 10% | 70 | 7,0 | 95 | 9,5 |
| 6 | Kejujuran label keyakinan dan validasi | 5% | 30 | 1,5 | 95 | 4,8 |
| | **Total** | 100% | | **38,8 ≈ 39** | | **88,4 ≈ 88** |

---

## 2. Temuan (bernomor, dengan bukti)

### A. Harga satuan dasar — skor 20

- **A-01 (Kritis — SEBAGIAN Fase B, 2026-12-02).** Seluruh 49 komponen awal di `katalog.json` masih bertanda asumsi nasional agar output default tetap netral sampai draf harga ditinjau & diterbitkan super admin. Pada Fase B (`2026-Q4`), **6 SSH daerah** (Semarang, Yogyakarta, Depok, Kab. Bandung, Cimahi, Malang) telah diekstrak menjadi referensi berstatus `draft` dengan cakupan komponen inti **13,9%–55,6%** per daerah dan **31 referensi nasional** (rincian sumber, SHA256, outlier, dan cakupan lengkap di [SOURCES.md](file:///Users/user/Documents/GitHub/monefyi/data/harga/2026-Q4/SOURCES.md)). **Belum ada referensi yang diterbitkan.** Resolver harga deterministik ([priceResolver.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/priceResolver.ts)) dan buku harga pengguna *"Harga Saya"* ([PriceBook.tsx](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/ui/screens/PriceBook.tsx)) telah aktif (saat ini impor massal mendukung **CSV saja**; skema DB baru di `20261202000000_rab_price_tables.sql` memiliki kebijakan RLS, **RLS belum diuji live (migrasi belum diterapkan)**).
- **A-02 (Kritis — BELUM Fase B, 2026-12-02).** Indeks wilayah (`CONFIG.regionIndex`, [config.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/data/config.ts#L43-L54)) masih dikarang/asumsi ("semua angka di sini CONTOH – belum diverifikasi"). Unduhan publikasi **BPS IKK 2025 (`06200.25020`)** terhalang tantangan Cloudflare Turnstile sehingga wajib diunduh manual ([ikk/README.md](file:///Users/user/Documents/GitHub/monefyi/data/harga/ikk/README.md)); demikian pula indeks bahan bangunan BPS ([indeks-bahan-README.md](file:///Users/user/Documents/GitHub/monefyi/data/harga/indeks-bahan-README.md)). Kota di luar daftar tetap memakai indeks 1,0.
- **A-03 (Tinggi).** Hanya 46 kode komponen yang dipakai oleh 456 analisis. Artinya banyak bahan spesifik SE 47 diringkas menjadi satu kode generik (contoh: "Set pintu panel kayu lengkap" 1 buah Rp 1.650.000 untuk kusen, daun, kunci, dan engsel sekaligus).

### B. Koefisien AHSP dan pemetaan — skor 40

- **B-01 (Kritis).** Ekstraksi Lampiran VI hanya menerima 429 dari 2.543 butir yang terbaca (17%). Sebanyak 2.094 butir berstatus `needsReview` (`data/staging/se-47-2026/validasi-lampiran-vi.json`).
- **B-02 (Kritis).** 18 dari 36 `workItems` memakai analisis komposit `A.*` dengan sumber "komposit modul (tidak ada padanan di Lampiran VI yang terbaca)". Contohnya bata ringan, plester, acian, rangka atap, penutup atap, plafon gipsum, septic tank, panel listrik, dan kitchen set. Koefisien ini **bukan** dari SE 47.
- **B-03 (Kritis).** Analisis SE 47 yang dipakai telah diubah: `catatan` katalog menyebut "Analisis SE yang dipakai workItems telah ditambah baris bahan". Contoh: `2.2.1.8.2` "Pemadatan 1 m³ beton dengan vibrator" diberi semen 7 sak, pasir 0,45 m³, dan kerikil 0,75 m³. Analisis itu lalu dipakai sebagai harga beton struktur.
- **B-04 (Tinggi).** Pemetaan analisis tidak sesuai pekerjaan:
  - `cat.dinding` → `3.8.11.2` "Pengecatan Tembok **Lama Eksterior**", dipakai untuk semua dinding rumah baru, termasuk interior.
  - `lantai.keramik` → keramik 30×30 untuk semua kelas finishing.
  - `struktur.beton` → analisis pemadatan, bukan pengecoran beton mutu tertentu.

### C. Volume (takeoff) — skor 45

Bagian yang sudah baik: dinding luar dan dalam dihitung dari poligon ruang, luas atap memakai proyeksi footprint ditambah overhang dan faktor kemiringan, dan semua angka dibulatkan secara deterministik.

- **C-01 (Kritis).** Volume struktur memakai koefisien heuristik tanpa dasar desain ([rab.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/rab.ts) + `workItems`):
  - beton = `panjang_pondasi*0.035 + dinding*0.03 + kolom*tinggi*0.025`,
  - tulangan = `panjang_pondasi*7.5 + dinding*8 + kolom*tinggi*6`,
  - `jumlah_kolom = max(6, ceil(luas_dasar/9))` ([derived.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/geometry/derived.ts#L152)).

  Sloof, kolom, ring balok, dan balok tidak dipisah, sehingga tidak bisa dicek per elemen.
- **C-02 (Tinggi).** Panjang pondasi dihitung `keliling + 0,5 × dinding dalam` ([derived.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/geometry/derived.ts#L149)). Faktor 0,5 tidak berdasar.
- **C-03 (Tinggi).** Jumlah pintu dan jendela berasal dari input atau rumus default ([config.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/data/config.ts#L174-L175)), bukan dari denah. Luas bukaan memakai konstanta pintu 1,9 m² dan jendela 1,2 m².
- **C-04 (Sedang).** Tinggi dinding memakai `level.height` 3,2 m (lantai ke lantai), bukan tinggi plafon 3,0 m ditambah bagian di atas plafon. Plafon dan cat plafon memakai `luas_lantai` mentah, termasuk area yang mungkin tanpa plafon. `luas_luar` dibatasi 24 m² secara heuristik.

### D. Kelengkapan item — skor 40

- **D-01 (Kritis).** Tidak ada item **bekisting**. Bekisting hanya ada di katalog contoh lama (`src/data/catalog.ts` `B.BKS`), tidak ada di katalog SE 47 yang aktif.
- **D-02 (Tinggi).** Item yang tidak ada:
  - lantai kerja, aanstamping/pasir bawah pondasi, rabat beton bawah keramik,
  - tangga (untuk rumah 2 lantai), plin, list plafon, talang terpisah,
  - toren dan pompa, sambungan PLN/PDAM, pagar, carport lantai,
  - air dan listrik kerja, pembersihan akhir.
- **D-03 (Tinggi).** Tidak ada biaya penerapan **SMKK**, padahal SE 47 Lampiran III mengaturnya (`data/sources/se-47-2026/se-47-2026-10899.pdf`).

### E. Struktur komersial — skor 70

Bagian yang sudah baik: rupiah dibulatkan ke integer di akhir, residual dialokasikan dengan benar, ada `invertPricing` dan target margin, dan tes engine lulus.

- **E-01 (Tinggi).** Lapisan biaya bertumpuk: biaya tak langsung 6% + kontingensi 4% + overhead 8% + profit 7% + PPN 11% ([pricing.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/pricing.ts#L10-L39)). Pada E2E, total / biaya langsung = 352.794.831 / 253.779.289 = **1,39×**. Struktur SE 47 menempatkan biaya umum di dalam "overhead & profit", sehingga ada risiko hitung ganda. Ini harus dikonfirmasi dengan Lampiran I/II SE 47 di repo.
- **E-02 (Sedang).** Overhead dan profit dihitung dari biaya langsung, bukan dari RAP. Pilihan ini sah, tetapi harus disebut di output dan bisa dikonfigurasi.

### F. Label keyakinan — skor 30

- **F-01 (Kritis — DITUTUP Fase A, 2026-12-01).** `isContoh` dihapus ([rab.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/rab.ts)) dan digantikan metadata terstruktur `Komponen.sumberJenis` + `lokasi` ([komponenSource.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/data/komponenSource.ts)). Seluruh 49 komponen SE 47 bertanda `sumberJenis: "asumsi"`, `lokasi: "nasional"`, sedangkan 456 analisis ditandai `jenisAnalisis` (`411 se47`, `18 se47_diubah`, `27 komposit`). Harga asumsi/nasional tidak lagi dihitung sebagai `hargaBersumber`, sehingga baseline 216 kasus turun dari `432` item `"Akurat"` (`priceConfidence` median `1`) menjadi `0` item `"Akurat"` (`priceConfidence` median `0`) dengan selisih rupiah `0`.
- **F-02 (Kritis — DITUTUP Fase A, 2026-12-01).** Tombol `"Verifikasi Semua"` ([AhspImport.tsx](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/rab/AhspImport.tsx), [ahspVerify.ts](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/ahspVerify.ts)) kini mewajibkan modal konfirmasi, mengecualikan analisis `komposit` (`A.*`) serta baris tanpa nomor halaman SE 47, mencatat status `terverifikasi_massal` (`__v: 2`, status lama tanpa `__v` diturunkan ke `terverifikasi_massal`), dan mencatat metadata `{ metode: "massal", jumlah, dikecualikan }` ke `rab_audit_log`. Verifikasi massal maupun analisis `komposit` tidak dapat menghasilkan label `"Akurat"`. Footer workspace & badge menampilkan indikator terpisah `Koefisien · Harga dasar · Volume`.
- **F-03 (Sedang — PARSIAL Fase A, 2026-12-01).** Pesan peringatan di [rab.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/rab.ts) dan [checks.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/checks.ts) diperjelas menjadi `"baseline contoh (belum HSBGN)"`. Penggantian nilai pembanding dengan HSBGN resmi per kabupaten/kota dijadwalkan di Fase B.

---

## 3. Dampak pada angka E2E (Rumah 45 m² · Yogyakarta)

| Tahap | Total | Catatan |
|---|---|---|
| Sebelum verifikasi AHSP | Rp 302.617.508 | katalog contoh |
| Setelah "Verifikasi Semua" | Rp 352.794.831 (+16,6%) | label berubah jadi "Data terverifikasi" tanpa perubahan kualitas harga |
| Biaya langsung | Rp 253.779.289 | Rp 5.639.540/m² |

Lonjakan 16,6% hanya karena pergantian katalog, ditambah label yang naik menjadi "terverifikasi", menunjukkan masalah utama: **angka berubah besar tanpa perubahan data lapangan, dan sistem menyatakannya lebih akurat.**

---

## 4. Yang sudah kuat (jangan dirusak)

- Engine deterministik dengan rupiah integer, `lineAmount`/`roundVolume`, dan alokasi residual per jenis.
- Takeoff dinding dan atap berbasis poligon.
- Monte Carlo P10–P90 dengan seed tetap.
- Override BOQ, item tambahan, kalibrasi dengan `shrinkN0` dan batas `maxAdjust`.
- Peringatan "tanpa AHSP" yang tidak menghitung item diam-diam.

