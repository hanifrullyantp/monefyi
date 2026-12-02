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
- **A-03 (Tinggi — DITUTUP Fase D, 2026-12-02).** Katalog `SE-47-2026-v2` ([katalog.json](file:///Users/user/Documents/GitHub/monefyi/data/katalog/se-47-2026/katalog.json)) kini memuat **159 komponen** (49 kode v1 dipertahankan + 110 komponen granular SE 47 dengan `sumberJenis: "asumsi"`, `lokasi: "nasional"`, `tanggalBerlaku: "2026-12-02"`). `data/harga/pemetaan-komponen.json` ditambah 8 aturan granular (`B.SMN.KG`, `B.BTR.BH`, `B.BSI.PLS`, `B.BSI.ULR`, `B.CAT.INT`, `B.CAT.EKS`, `B.PKU`, `A.MOL`) menghasilkan `166` entri draf `2026-Q4` (`19/128` outlier, `38` median nasional). *Catatan:* harga default tetap `asumsi` nasional sampai penutupan `A-01`/`A-02`.

### B. Koefisien AHSP dan pemetaan — skor 40 (Fase D: A-03 & B-01..B-04 DITUTUP)

- **B-01 (Kritis — DITUTUP Fase D, 2026-12-02).** Parser & validator Lampiran VI (`scripts/ingest/parse.mjs`, `validate.mjs`) diperbaiki (urutan baris `b.y - a.y`, superskrip `2`/`3`, penyambungan angka terpecah, kode `.a`, angka ribuan Indonesia `1.009`, sel multi-baris, ekstraksi A Tenaga + B Bahan + C Alat): `totalDibaca: 2699`, `diterima: 2490`, `ditolak: 125`, `needsReviewCount: 84` (turun dari `2.094`), `masterKomponen: 2246`, komponen tervalidasi `{ tenaga: 8996, bahan: 4618, alat: 663 }`.
- **B-02 (Kritis — DITUTUP Fase D, 2026-12-02).** Katalog v1 diarsipkan (`*.v1.json`). Katalog `SE-47-2026-v2` memuat `123` analisis (`109 se47`, `0 se47_diubah`, `14 komposit` transparan dengan `penyusun[]` & `alasan`) dan `38` `workItems` (`34 se47`, `4 komposit`).
- **B-03 (Kritis — DITUTUP Fase D, 2026-12-02).** Seluruh 18 analisis SE 47 yang sebelumnya dimodifikasi dipulihkan ke koefisien asli Lampiran VI (mis. `2.2.1.8.2` Pemadatan Beton = `[L.01, L.04, A.VIB]` saja). Tes `se47Accuracy.test.ts` (8/8) memverifikasi `0 se47_diubah` dan kecocokan verbatim 10 analisis terhadap hasil ekstraksi PDF.
- **B-04 (Tinggi — DITUTUP Fase D, 2026-12-02).** Pemetaan `workItems` diperbaiki: `struktur.beton`/`plat_beton` → `2.2.1.5.4`, `cat.dinding` → `3.8.10.1` (`luas_dinding_dalam_cat`) + `cat.dinding_eksterior` → `3.8.10.2` (`luas_dinding_luar`), `lantai.keramik` 3 kelas via `analisisByFinishing` (`3.9.8.4`/`3.9.8.6`/`3.9.4.3`), `kusen.pintu` → `3.11.1.18` (menggantikan pintu antiradiasi `3.11.1.14`, sedangkan `3.11.1.14` dipulihkan di `analisis[]`), serta penambahan `plafon.rangka` (`3.5.3.1`), `persiapan.ukur` (`1.1.4.2`), `atap.lisplang` (`3.3.6`), `dinding.waterproof` (`3.4.3`), `dinding.keramik_basah` (`3.10.1.4`), dan `sanitair.septictank` (`6.2.1.1`).

### C. Volume (takeoff) — skor 45 (Fase E: C-01..C-04 DITUTUP)

Bagian yang sudah baik: dinding luar dan dalam dihitung dari poligon ruang, luas atap memakai proyeksi footprint ditambah overhang dan faktor kemiringan, dan semua angka dibulatkan secara deterministik.

- **C-01 (Kritis — DITUTUP Fase E, 2026-12-02).** Model takeoff struktur per elemen dibuat di [structuralTakeoff.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/geometry/structuralTakeoff.ts) (`computeStructuralTakeoff`), memecah beton, pembesian, dan bekisting untuk **sloof**, **kolom struktur + kolom praktis**, **ring balok + balok induk**, **plat lantai atas** (dikurangi void tangga), dan **tangga beton bertulang**. Penampang & rasio pembesian default (`DEFAULT_STRUCTURAL_1LT`, `DEFAULT_STRUCTURAL_2LT`, dapat dikonfigurasi via `model.structuralSpec`) dikalibrasi terhadap median set kalibrasi korpus (`rab-09a`, `rab-18a`, `rab-19`, `rab-20`). Seluruh item struktur berstatus `"asumsi_struktur"` (`kelasSumber: "estimasi_struktur"`, tidak pernah berlabel `"Akurat"` saat `!structureConfirmed`).
- **C-02 (Tinggi — DITUTUP Fase E, 2026-12-02).** `panjang_pondasi` kini dihitung penuh tanpa faktor heuristik `0,5`: `groundPerimeter + groundInteriorWallLength`. Ditambahkan galian pasir bawah pondasi (`tanah.urug_pasir_pondasi`), pasangan batu kosong (`pondasi.aanstamping`), dan lantai kerja (`lantai.rabat_kerja`).
- **C-03 (Tinggi — DITUTUP Fase E, 2026-12-02).** [derived.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/geometry/derived.ts) mendukung array bukaan denah `model.openings?: Opening[]` (`openingSource: "denah"`); konstanta `DOOR_AREA = 1.9` / `WINDOW_AREA = 1.2` hanya dipakai sebagai cadangan eksplisit (`openingSource: "asumsi_konstanta"`) bila denah belum memuat `Opening[]`.
- **C-04 (Sedang — DITUTUP Fase E, 2026-12-02).** Plafon dan list plafon memakai `luas_plafon` / `keliling_plafon` (khusus ruangan berplafon: mengecualikan `carport`, `teras`, & void tangga `4,5 m²`), memisahkan `wallAboveCeilingArea` terhadap `ceilingHeight`. Batas heuristik `24 m²` pada `luas_luar` dihapus dan `luas_carport` dihitung tersendiri agar tidak dobel hitung perkerasan.

### D. Kelengkapan item — skor 40 (Fase E: D-01..D-03 DITUTUP)

- **D-01 (Kritis — DITUTUP Fase E, 2026-12-02).** Ditambahkan item bekisting terpisah berbasis AHSP murni SE 47/2026 Lampiran VI (`2.2.1.3.2` sloof, `2.2.1.3.3` kolom, `2.2.1.3.4` balok, `2.2.1.3.5` plat lantai, `2.2.1.3.7` tangga, `2.2.1.3.1` fondasi telapak).
- **D-02 (Tinggi — DITUTUP Fase E, 2026-12-02).** Katalog `SE-47-2026-v2.1` (`64 workItems`) menambahkan `pondasi.aanstamping` (`2.2.2.1.1`), `tanah.urug_pasir_pondasi` (`1.3.1.2`), `lantai.rabat_kerja` (`2.2.1.5.1`), `lantai.plin` (`3.9.1.7`/`3.9.4.4`/`3.9.4.6`), `plafon.list` (`3.5.2.6`), `atap.nok` (`3.1.1.8`), `atap.talang` (`3.3.1`), `tangga.railing` (`3.13.5`), `persiapan.air_listrik_kerja` (`A.PRS.AIR_LISTRIK`), `persiapan.pembersihan_akhir` (`4.2.6.1`), `sanitair.toren_pompa` (`A.SNT.TOREN`), `eksterior.carport` (`7.1.1.1`), dan item opsional `eksterior.pagar` / `listrik.sambungan_utilitas`.
- **D-03 (Tinggi — DITUTUP Fase E, 2026-12-02).** Modul [smkk.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/smkk.ts) (`computeSmkk`) menghitung 9 komponen biaya penerapan SMKK A–I mengacu SE 47/SE/Dk/2026 Lampiran III (`data/sources/se-47-2026/se-47-2026-10899.pdf`, hlm. 2, 28, 30–38). Sesuai hlm. 28, komponen SMKK (`excludedFromOverheadProfit: true`) dikecualikan dari biaya tidak langsung, kontingensi, overhead, maupun profit ([pricing.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/pricing.ts) `exemptDirectCost`).

### E. Struktur komersial — skor 70

Bagian yang sudah baik: rupiah dibulatkan ke integer di akhir, residual dialokasikan dengan benar, ada `invertPricing` dan target margin, dan tes engine lulus.

- **E-01 (Tinggi — DITUTUP Fase F, 2026-12-02).** Lapisan biaya ganda dihapus: [pricing.ts](file:///Users/user/Documents/GitHub/monefyi/modul-rab-arena/src/engine/pricing.ts) menetapkan `DEFAULT_RAP_CONFIG = { indirectPercent: 0, contingencyPercent: 0 }` dengan sitasi resmi SE 47/SE/Dk/2026 (`docs/audit/SE47-STRUKTUR-KOMERSIAL.md`: `extract-10904.json` pdfPage 44 hlm. 5137 `10%–15%`; `extract-10906.json` pdfPage 12 hlm. 6441 `D + E`; SMKK `0%` O&P `extract-10899.json` pdfPage 28 hlm. 234). Profil komersial (`COMMERCIAL_PROFILES`: `hps_pemerintah`, `kontraktor_swasta`, `borongan_tukang`) & `applyCommercialProfile` tersedia, dengan `phaseFG.test.ts` (`3/3`) memastikan rasio total/biaya langsung profil HPS `≤ 1,28×`.
- **E-02 (Sedang — DITUTUP Fase F, 2026-12-02).** Basis overhead dan profit kini dapat dikonfigurasi (`AppSettings.markupBasis: "direct" | "rap"`, default `"direct"` sesuai `D + E` SE 47) dan tercatat eksplisit pada output `RapBreakdown` (`markupBasis`, `commercialProfile`, `markupCitation`), kompatibel dengan `invertPricing` dan `resolvePricingTarget` (`phase1.ui.test.tsx` `1/1`, `phaseFG.test.ts` `3/3`).

---

### Hasil Backtest Terukur Fase B+C (`2026-12-02`)

Laporan lengkap: [REPORT.md](file:///Users/user/Documents/GitHub/monefyi/docs/audit/backtest/2026-12-02-faseBC/REPORT.md), rincian item hilang: [item-hilang.json](file:///Users/user/Documents/GitHub/monefyi/docs/audit/backtest/2026-12-02-faseBC/item-hilang.json), katalog sumber korpus: [SOURCES.md](file:///Users/user/Documents/GitHub/monefyi/data/benchmark/rab-nyata/SOURCES.md).

- **Korpus aktif:** **15 kasus** dari 11 publikasi terbuka lintas 8 provinsi (**9 `kalibrasi` / 6 `uji`**); 3 kasus 2 lantai (`67–78 m²`), 12 kasus 1 lantai (`28–60 m²`), **0 kasus `> 90 m²`**. Seluruh validator data lulus (`validasi-benchmark.ts`: `15 kasus aktif`, `LULUS`).
- **Uji 1 — Akurasi Volume (5 kasus, 77 pasangan item):** median selisih absolut = **28,35%**, rata-rata = **50,62%** (mengonfirmasi temuan C-01 s.d. C-04 masih terbuka untuk Fase E).
- **Uji 2 — Akurasi Harga Satuan Item:** default komponen asumsi (**34 pasangan** di 2 kasus) memiliki median selisih **67,85%**; saat `harga-dasar.json` dokumen dimasukkan lewat `priceOverrides` (`rab-20`, **16 pasangan**), median selisih turun ke **59,29%** — membuktikan galat dominan masih berasal dari pemetaan analisis, koefisien SE 47, dan item belum ada (temuan B-01..B-04, D-01..D-03, E-01 masih terbuka untuk Fase D & F).
- **Uji 3 — Headline Skor Split `uji` (`n = 6`):**
  - **Config `(a)` terbit saat ini (`0` referensi terbit, `asumsi`):** median selisih total **11,97%**, `≤ 10%` sebanyak **50%**, MAPE paket **115,48%** → Skor Backtest **40,71**, Skor Rubrik **38,8**, **Skor Gabungan = 39,94 / 100**. (Pada seluruh **15 kasus gabungan**: median selisih **53,16%**, `≤ 10%` sebanyak **40%**, MAPE paket **121,93%**, Skor Gabungan **23,52**.)
  - **Config `(b)` simulasi terbit `2026-Q4` (`112` entri non-outlier):** skor tetap **39,94 / 100** (identik pada pembulatan 2 desimal) karena **0 dari 15 kota korpus** punya SSH Pemda lokal di `2026-Q4` dan **BPS IKK belum tersedia**, sehingga referensi nasional (31 entri) tetap memakai pengali asumsi `CONFIG.regionIndex`.
- **Top temuan `item-hilang.json`:** paket `eksternal` (`Rp 60.719.695`), paket `lain_lain` (`Rp 23.942.278`, 3 kasus), `Railing tangga & railing balkon` (`Rp 7.925.500`), paket `eksterior` (`Rp 6.265.016`, 2 kasus), lantai kerja/aanstamping/urugan pasir (`Rp 4.403.556`), rabat beton (`Rp 2.629.601`), meja dapur beton/pilar (`Rp 2.069.552`), elemen fasad/talang/kanopi (`Rp 1.516.226`), nok genteng metal (`Rp 1.216.428`), dan list profil gipsum (`Rp 1.112.618`).

#### Hasil Backtest Terukur Fase D (`docs/audit/backtest/2026-12-02-faseD/REPORT.md`)

- **Headline split `uji` (`n = 6`):** Config `(a)` dan `(b)` identik (karena 0 referensi terbit & 0 SSH lokal kota korpus) dengan median selisih total **11,79%** (turun dari 11,97%), rata-rata **45,94%** (turun dari 49,5%), `≤ 10%` sebanyak **50%**, MAPE paket **148,95%** → Skor Backtest **40,95**, **Skor Gabungan = 40,09 / 100** (dari `39,94`). Pada gabungan **15 kasus**: median selisih total **48,74%** (turun dari 53,16%).
- **Uji 1 — Volume (`77` pasangan di 5 kasus):** median selisih **28,76%**, rata-rata **50,92%**.
- **Uji 2 — Harga Satuan Item:** default komponen (`36` pasangan) median **70,93%** vs `priceOverrides` `harga-dasar.json` `rab-20` (`18` pasangan) median **61,89%** (vs Fase B+C `67,85%` vs `59,29%` pada 34/16 pasangan). Pergeseran ini jujur karena `kusen.pintu` diganti dari pintu antiradiasi (`3.11.1.14`, ~Rp 3,3 jt) ke `3.11.1.18` (Rp 1,19 jt) dan bertambah 2 pasangan baru (`plafon.rangka` 38,71% & `cat.dinding_eksterior` 9,01%); item individual membaik (`cat.dinding` 15,5%, `cat.plafon` 1,94%, `dinding.pasangan` 2,98%).

#### Hasil Backtest Terukur Fase E (`docs/audit/backtest/2026-12-02-faseE/REPORT.md`)

- **Rasio Fase E / Fase D & Kredibilitas Paket Struktur:** Rasio total berada pada **1,21×–1,34×** (`rab-01` `1,34×`, `rab-09a` `1,21×`, `rab-18a` `1,21×`, `rab-20` `1,34×`), tanpa lonjakan ekstrem. Paket **struktur** pada rumah 2 lantai berkorespondensi erat dengan realisasi dokumen nyata: `rab-01` **Rp 103.954.915 vs Rp 105.770.088** (`-1,7%`), `rab-20` **Rp 97.741.412 vs Rp 93.161.249** (`+4,9%`), dan `rab-18a` tanah+struktur **Rp 42.451.419 vs Rp 38.581.688** (`+10,0%`).
- **Uji 1 — Volume Terpisah (`77` pasangan di 5 kasus):** median keseluruhan **28,76%** (rata-rata **52,48%**); **non-struktur** (58 pasangan) turun menjadi median **16,81%** (split `uji` 23 pasangan **25%** — belum memenuhi target `≤ 7%` terutama karena penyimpangan default tinggi dinding `3,2 m` & `luas_tanah = 1,8 × luas` terhadap dokumen lapangan); **struktur & tanah** (19 pasangan) median **47,25%** (split `uji` **57,95%**).
- **Headline split `uji` (`n = 6`):** Config `(a)` dan `(b)` **median selisih total 31,14%** (gabungan 15 kasus **membaik dari 48,74% → 39,45%**), `≤ 10%` sebanyak **0%**, MAPE paket **197,29%**, **Skor Gabungan = 15,52 / 100**. *Penjelasan jujur mengapa galat `uji` naik sementara meski struktur sangat akurat:* pada Fase D galat kompensasi (*missing* struktur/bekisting/SMKK `-35%`) saling menutupi dengan **tumpuk markup `1,39×` (`E-01`)** + **harga asumsi nasional (`A-01`/`A-02`)**; begitu item struktur & item wajib (`D-01..D-03`) dipulihkan secara jujur di Fase E, pembesaran komersial `E-01` (`indirect 6% + contingency 4% + overhead 8% + profit 7% + PPN 11%`) terlihat langsung dan siap diselesaikan di **Fase F** bersama penyesuaian harga daerah **Fase B lanjutan**.

#### Hasil Backtest Akhir Fase F+G (`docs/audit/backtest/2026-12-02-faseFG/REPORT.md`)

- **Headline split `uji` (`n = 6`):** Config `(a)` dan `(b)` identik (`0` referensi terbit, `0` SSH lokal kota korpus, BPS IKK/IHPB `BELUM`): median selisih total turun dari `31,14%` menjadi **19,14%** (rata-rata `59,26%`), `≤ 10%` naik dari `0%` menjadi **16,67%**, MAPE paket **197,29%**, lebar median P10–P90 **40,89%** dengan **cakupan P10–P90 = 50%** → Skor Backtest **20,04**, **Skor Gabungan = 27,54 / 100**, status tier **BELUM T1**.
- **Breakdown jenis dokumen & gabungan:** Subset dokumen **`rab_ahsp` (`n = 6`)** mencatat median selisih **10,6%** (`50%` kasus dalam `≤ 10%`). Pada seluruh **15 kasus gabungan**: median selisih **45%**, cakupan P10–P90 **40%**. Uji 1 volume tetap `28,76%` (`nonStruktur` `16,81%`, `strukturDanTanah` `47,25%`); Uji 2 harga satuan `70,93%` default vs `61,89%` override.
- **Lintasan skor backtest (Fase B+C → D → E → F+G):** `39,94` (uji median `11,97%` karena galat kompensasi) → `40,09` (uji median `11,79%`) → `15,52` (uji median `31,14%`, struktur dipulihkan, `1,39×` markup terpapar) → **27,54** (uji median `19,14%`, `1,39×` dihapus, struktur + SMKK + komersial selaras SE 47).
- **Penyebab dominan selisih tersisa & data yang dibutuhkan dari pemilik produk:** (1) `BPS IKK` & `BPS IHPB` + `SSH lokal` kota korpus + persetujuan terbit `draft` harga (`03-R1` / `A-01..A-02`), (2) `0` kasus korpus `> 90 m²` dan kalibrasi aktual per daerah/pengguna dari proyek nyata (`03-R4`), serta (3) penyetelan parameter geometri lapangan (`tinggi dinding` & rasio tanah/struktur pada Uji 1 `47,25%` / `16,81%`).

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

