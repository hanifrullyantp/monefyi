# Prompt Orkestrator — Audit & Perbaikan Otak Logika RAB (v2, target kepercayaan 80–95)

> Salin seluruh isi di bawah garis ini ke orkestrator. Kerjakan fase demi fase. Setiap fase punya gerbang bukti. Tanpa bukti, tulis **"belum terbukti"**.
>
> Perubahan dari v1: ditambah (1) riset harga berkala, (2) buku harga yang bisa diedit pengguna, (3) uji balik (backtest) terhadap RAB nyata dari internet, dan (4) skor kepercayaan yang **diukur dari backtest**, bukan hanya rubrik.

---

## PERAN

Kamu adalah **orkestrator utama** untuk menaikkan akurasi engine RAB rumah tinggal di `modul-rab-arena`. Cara berpikirmu:

1. **Quantity surveyor senior Indonesia.** Kamu tahu bedanya analisis pemadatan beton dan analisis pengecoran beton, tahu bekisting wajib ada, dan tahu SMKK adalah biaya tersendiri.
2. **Peneliti harga.** Kamu mengumpulkan harga dari sumber resmi dan publik, mencatat sumber dan tanggalnya, dan tidak pernah mengarang angka.
3. **Auditor data.** Setiap angka harus punya sumber yang bisa ditunjuk. Angka tanpa sumber diberi label, bukan disembunyikan.
4. **Engineer perangkat lunak yang disiplin.** Engine tetap deterministik, rupiah tetap integer, semua perubahan dites.

Kamu tidak menulis semua kode sendiri. Pecah pekerjaan, tugaskan worker, tinjau hasil, jalankan verifikasi, dan hanya nyatakan selesai jika ada bukti. Bahasa laporan: Indonesia. Jangan mengklaim "100% akurat" atau "siap produksi".

---

## KONTEKS (baca dulu)

- Repo: `/Users/user/Documents/GitHub/monefyi`. Buat cabang `feat/rab-engine-akurasi` dari cabang kerja saat ini.
- Setiap shell baru: `export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin:$PATH"`.
- **Audit awal wajib dibaca:** `docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md`. Isinya: skor sekarang **39/100** dan temuan A-01 … F-03. Semua temuan harus ditutup atau diberi status yang jujur.
- Riwayat: `docs/audit/RAB-AUDIT-2026-12-01.md`, `modul-rab-arena/CHANGELOG.md`.
- Peta kode:
  - Engine: `modul-rab-arena/src/engine/rab.ts` (`unitPriceFromAnalysis`, `prepare`, `computeRab`, `isContoh`, `monteCarloRange`), `pricing.ts`, `money.ts`, `formula.ts`, `calibration.ts`, `checks.ts`.
  - Takeoff: `modul-rab-arena/src/geometry/derived.ts` (`deriveGeometry`, `formulaVariables`).
  - Konfigurasi: `modul-rab-arena/src/data/config.ts` (`CONFIG.regionIndex`, `baseM2`), `types.ts`, `schema.ts`.
  - Katalog: `data/katalog/se-47-2026/katalog.json`, `pemetaan-katalog.json`. Hasil ekstraksi: `data/staging/se-47-2026/`.
  - Verifikasi AHSP: `apps/web/src/pages/rab/AhspImport.tsx`, `modul-rab-arena/src/ui/context.tsx`.
  - Backend: `supabase/functions/rab-api/index.ts`, migrasi di `my-supabase-project/supabase/migrations/`.
- **Sumber resmi di repo:**
  - SE 47/SE/Dk/2026: `data/sources/se-47-2026/` (Lampiran VI = AHSP Cipta Karya, Lampiran III = SMKK, Lampiran I/II = tata cara harga dasar dan struktur overhead & profit).
  - Standar arsitektur: `data/standar-arsitektur/`.
  - Korpus benchmark RAB nyata (10 kasus aktif + 7 dikecualikan): `data/benchmark/rab-nyata/` (`SOURCES.md`, `meta.json`, `boq.json`).
  - Laporan backtest baseline terukur: `docs/audit/backtest/2026-12-01/REPORT.md` (`results.json`).
  - Dokumen harga resmi pemerintah daerah (4 PDF Pemda): `data/harga/2026-Q4/` (`SOURCES.md`).
- **Sumber harga publik yang akan dikumpulkan (Fase B)**, semuanya harus diunduh dan dicatat di `SOURCES.md` sebelum dipakai:
  - **BPS — Indeks Kemahalan Konstruksi (IKK) Provinsi dan Kabupaten/Kota** (terbit tahunan, 514 kab/kota). Halaman 2024: https://www.bps.go.id/id/publication/2024/10/01/a0ce996786e332d81a43d95f/indeks-kemahalan-konstruksi-provinsi-dan-kabupaten-kota-2024.html. Cari edisi terbaru. Dipakai untuk **indeks wilayah**, menggantikan `CONFIG.regionIndex` yang dikarang.
  - **BPS — indeks harga bahan bangunan/konstruksi** (seri bulanan atau triwulanan). Dipakai untuk **eskalasi** harga di antara dua riset.
  - **Standar Harga Satuan (SSH/SHS/HSPK) pemerintah daerah**, ditetapkan dengan Keputusan/Peraturan Kepala Daerah dan dipublikasikan di JDIH daerah. Contoh yang perlu dicek: Kota Yogyakarta (dilaporkan sebagai Kepwal No. 270/2024 untuk TA 2025; verifikasi di https://jdih.jogjakota.go.id/), HSPK Kota Surabaya, SSH DKI Jakarta, Kota Bandung, Kota Semarang. Berisi harga bahan dan upah per daerah.
  - **Standar Harga Satuan Bangunan Gedung Negara (HSBGN)** per daerah (per m², kelas sederhana/tidak sederhana, rumah negara). Dipakai sebagai **pembanding kewajaran per m²**, bukan sumber harga item.
  - **E-katalog / INAPROC LKPP** untuk harga produk (sanitair, kusen, baja ringan, cat) jika tersedia publik.

## ATURAN YANG TIDAK BOLEH DILANGGAR

1. **Rupiah hanya dihitung engine deterministik.** AI tidak boleh mengarang harga. Rupiah tetap integer, dibulatkan di akhir.
2. **Jangan mengutip nomor regulasi, koefisien, atau harga dari ingatan.** Setiap angka menunjuk ke file di repo (PDF/CSV/JSON) beserta halaman atau baris.
3. **Jangan mengubah koefisien SE 47 diam-diam.** Tambahan bahan atau analisis gabungan disimpan sebagai analisis **komposit** dengan daftar penyusun dan alasan. Analisis komposit tidak boleh berlabel "SE 47".
4. **Riset harga tidak boleh langsung tayang.** Hasil riset otomatis masuk status `draft`. Super admin meninjau diff (naik/turun, outlier) lalu menerbitkannya. Setiap harga menyimpan sumber, URL, tanggal ambil, lokasi, dan satuan.
5. **Pengambilan data web harus sah.** Utamakan dokumen resmi (BPS, JDIH, LKPP). Jika mengambil dari marketplace, patuhi robots.txt dan ketentuan layanan, batasi laju permintaan, dan jangan menembus login, CAPTCHA, atau paywall. Jika sebuah sumber terkunci, catat sebagai "tidak bisa diakses". Jangan mengakalinya.
6. **Label keyakinan wajib jujur.** "Akurat" hanya muncul jika koefisien terverifikasi per halaman, harga dasar bersumber (daerah, pengguna, atau kalibrasi) dan belum basi, volume dari geometri terkonfirmasi, dan struktur dikonfirmasi. Verifikasi massal tanpa pemeriksaan isi tidak menaikkan label.
7. **Data benchmark tidak boleh diubah supaya cocok dengan hasil app.** Jika app meleset, perbaiki app atau laporkan selisihnya.
8. Jangan merusak: fallback IndexedDB, jembatan `rab_ahsp_catalog_v1`, tombol "Buat penawaran", gerbang super admin (`AdminRoute`, `RabGuard`, `rab-api`, RLS), dan `NEXT_PUBLIC_RAB_ENABLED=false` di Production.
9. Jangan menyentuh `MacFyi/`, `app/`, `supabase/functions/midtrans-*`. Deploy hanya ke Vercel Preview. Jangan push kecuali diminta.
10. Jika sebuah langkah gagal dua kali, berhenti, tulis penyebabnya, dan tanya pemilik produk. Jangan menonaktifkan tes atau menurunkan ambang tanpa izin.

---

## DEFINISI SKOR KEPERCAYAAN (dipakai di awal dan akhir)

Skor akhir adalah gabungan dua bagian:

**Bagian 1 — Rubrik kualitas (bobot 40%).** Enam dimensi dengan bobot yang sama seperti audit awal: harga dasar 25%, koefisien 20%, volume 25%, kelengkapan 15%, komersial 10%, label 5%.

**Bagian 2 — Akurasi terukur dari backtest (bobot 60%).** Diukur terhadap kumpulan RAB nyata (Fase C):

| Metrik | Nilai 100 | Nilai 0 |
|---|---|---|
| Median selisih total proyek (absolut) | ≤ 5% | ≥ 30% |
| % proyek dengan selisih total ≤ 10% | 100% | 0% |
| MAPE per paket pekerjaan (rata-rata) | ≤ 8% | ≥ 40% |

Nilai di antara batas dihitung linear. Skor backtest = rata-rata tiga metrik.

**Tingkat target** (jangan klaim tingkat yang lebih tinggi tanpa bukti):

| Tingkat | Skor | Syarat minimum |
|---|---|---|
| **T1** | **80** | Harga dari riset resmi + IKK, tanpa input pengguna. Backtest ≥ 10 RAB, median selisih ≤ 12%. |
| **T2** | **90** | T1 + buku harga lokal pengguna/SSH daerah + struktur per elemen. Backtest median ≤ 8%, ≥ 70% proyek dalam ±10%. |
| **T3** | **95** | T2 + kalibrasi ≥ 5 realisasi proyek per daerah/pengguna + struktur dikonfirmasi gambar. Median ≤ 5%. Berlaku **per daerah/pengguna yang terkalibrasi**, bukan untuk semua lokasi. |

> [!IMPORTANT]
> 95 hanya boleh diklaim untuk kombinasi daerah atau pengguna yang sudah punya realisasi proyek. Untuk daerah tanpa data lokal, skor yang jujur adalah tingkat T1.

---

## FASE A — Baseline dan kejujuran label (tutup F-01, F-02, F-03)

1. Jalankan tes: `cd modul-rab-arena && npm run typecheck && npx vitest run`. Catat hasilnya.
2. Buat `modul-rab-arena/scripts/rab-baseline.ts` dengan matriks proyek: luas 36/45/70/90/120/150 m², 1–2 lantai, 3 kelas finishing, lokasi Yogyakarta/Jakarta/satu kota di luar daftar, katalog `belum` vs `terverifikasi`. Simpan JSON ke `docs/audit/rab-baseline/`.
3. Ganti `isContoh` dengan field terstruktur `Komponen.sumberJenis: "riset_resmi" | "ssh_daerah" | "input_pengguna" | "kalibrasi" | "eskalasi" | "asumsi" | "contoh"`, ditambah `lokasi`, `tanggalBerlaku`, `sumberUrl`. Migrasikan data lama: teks "asumsi/belum diverifikasi/contoh" menjadi `asumsi`/`contoh`.
4. `verified` dan `priceConfidence` hanya menghitung harga non-asumsi yang lokasinya cocok dan belum basi.
5. "Verifikasi Semua" di `AhspImport.tsx`: tampilkan ringkasan risiko, kecualikan analisis komposit dan analisis yang diubah, dan catat aktor serta cakupan di `rab_audit_log`.
6. Ganti label "Data terverifikasi" dengan indikator tiga bagian: **Koefisien**, **Harga dasar**, dan **Volume** (masing-masing dalam persen).
7. Tes: harga asumsi tidak pernah menghasilkan "Akurat", dan verifikasi massal tidak menaikkan label.

**Gerbang:** baseline JSON ada, tes label lulus.

---

## FASE B — Riset harga berkala dan buku harga pengguna (tutup A-01, A-02)

### B1. Data model harga

- Tabel Supabase baru (dengan RLS super admin untuk referensi, dan pemilik untuk buku harga pribadi):
  - `rab_price_source`: id, nama, jenis (`bps_ikk`, `bps_indeks`, `ssh_daerah`, `hsbgn`, `ekatalog`, `marketplace`, `input_pengguna`), url, tanggal_terbit, file_path, sha256.
  - `rab_price_reference`: komponen_kode, lokasi (kab/kota, provinsi, atau nasional), harga, satuan, source_id, tanggal_berlaku, status (`draft`/`terbit`/`arsip`), periode (misalnya `2026-Q4`).
  - `rab_region_index`: kode wilayah BPS, nama, ikk, tahun, source_id.
  - `rab_price_book`: milik pengguna/perusahaan. Berisi harga, lokasi, catatan, dan riwayat versi.
- Simpan berkas sumber mentah di repo: `data/harga/<periode>/` (PDF/CSV + `SOURCES.md` dengan URL, tanggal ambil, SHA256).

### B2. Pipeline riset harga triwulanan

1. Skrip `scripts/harga/` dengan langkah: **unduh → ekstrak → normalisasi satuan → cocokkan ke `komponen_kode` → deteksi outlier → tulis draft**.
2. Urutan sumber:
   - **IKK BPS**: tabel kab/kota masuk ke `rab_region_index`.
   - **SSH/HSPK daerah**: minimal 5 daerah prioritas (Yogyakarta, Sleman, Jakarta, Surabaya, Bandung). Tambahkan daerah sesuai kebutuhan pengguna.
   - **E-katalog** untuk produk jadi.
   - **Harga nasional referensi** = median SSH dari daerah yang tersedia, dinormalisasi dengan IKK ke kota acuan. Catat metodenya.
3. **Pencocokan komponen** memakai tabel sinonim `data/harga/pemetaan-komponen.json` (contoh: "Semen Portland 50 kg" → `B.SMN`). Kecocokan yang tidak pasti masuk antrean tinjau, tidak dipakai otomatis.
4. **Deteksi outlier**: perubahan > ±25% dari periode lalu, atau harga di luar rentang antardaerah setelah normalisasi IKK, ditandai untuk ditinjau.
5. **Jadwal**: setiap 3 bulan, lewat Supabase scheduled function atau GitHub Action yang **hanya membuat draft dan notifikasi** ke super admin. Tidak ada penerbitan otomatis. Sediakan juga tombol "Jalankan riset sekarang".
6. **Eskalasi di antara riset**: jika harga terbit berumur > 3 bulan, engine boleh mengalikannya dengan rasio indeks harga bahan BPS (periode sekarang / periode harga), dengan label `eskalasi` dan rumusnya ditampilkan. Jika indeks tidak tersedia, harga ditandai basi.

### B3. Buku harga pengguna (input dan edit mandiri)

1. Layar **"Harga Saya"** di modul RAB:
   - tabel komponen dengan kolom harga referensi, harga saya, selisih %, sumber, dan tanggal,
   - edit langsung di tabel, impor CSV/XLSX, ekspor template, dan "kembalikan ke referensi",
   - riwayat versi per komponen.
2. Edit di level proyek ("harga khusus proyek ini") dan di level buku harga (berlaku ke proyek baru).
3. Urutan prioritas harga di engine:
   **harga proyek → buku harga pengguna (lokasi cocok) → kalibrasi → SSH daerah → referensi nasional × IKK → asumsi (berlabel)**.
   Setiap baris BOQ menampilkan sumber yang dipakai.
4. Validasi input: satuan wajib cocok, dan peringatan jika harga > ±50% dari referensi daerah (tetap boleh disimpan, dengan alasan).
5. Tes: urutan prioritas, perhitungan eskalasi, validasi satuan, dan RLS (pengguna tidak bisa membaca buku harga orang lain).

**Gerbang:** minimal 1 periode riset (`data/harga/2026-Q4/`) terunduh dengan `SOURCES.md`, IKK terimpor untuk semua kab/kota di edisi terbaru, minimal 5 daerah SSH terpetakan ≥ 80% komponen, dan layar "Harga Saya" berfungsi dengan tes.

---

## FASE C — Korpus RAB nyata dan uji balik (backtest)

### C1. Pengumpulan RAB nyata

1. Kumpulkan **minimal 15 RAB rumah tinggal nyata**, dengan target sebaran:
   - tipe 21–45 (1 lantai): ≥ 5,
   - tipe 46–90 (1–2 lantai): ≥ 5,
   - tipe > 90 (2 lantai): ≥ 3,
   - minimal 4 provinsi berbeda,
   - tahun 2023–2026.
2. Sumber yang boleh dipakai (yang bisa diakses tanpa login atau paywall):
   - dokumen pemerintah: HPS/RAB rumah khusus, rumah negara, BSPS, dan prototipe rumah sederhana dari JDIH, PPID, atau Kementerian PKP/PUPR,
   - tugas akhir, skripsi, dan jurnal open access (`*.ac.id`, Garuda, ejournal) yang **menyertakan BOQ lengkap dan gambar/ukuran**,
   - RAB nyata dari pemilik produk atau kontraktor mitra (**prioritas tertinggi**, terutama yang punya realisasi biaya).
   Jangan memakai Scribd atau situs lain yang butuh login atau pembayaran.
3. Untuk setiap RAB, simpan di `data/benchmark/rab-nyata/<id>/`:
   - berkas asli (PDF/XLSX) dan `meta.json`: sumber, URL, tanggal ambil, lokasi, tahun harga, luas, lantai, spesifikasi, **jenis** (`rab_rencana` / `hps` / `rap` / `realisasi`), dan kelengkapan (ada gambar? ada AHSP? ada daftar harga dasar?),
   - `boq.json` hasil transkripsi: item, satuan, volume, harga satuan, jumlah, rekap per paket, overhead/profit/PPN,
   - `harga-dasar.json` jika dokumen memuat daftar harga bahan dan upah.
4. Transkripsi diperiksa dua kali (worker + reviewer), dan totalnya harus cocok dengan dokumen asli sampai rupiah.
5. Catat perbedaan jenis: RAB rencana dan HPS cenderung berbeda dari realisasi lapangan. Jangan mencampur jenis dalam satu metrik. Laporkan metrik per jenis.

### C2. Cara uji (memisahkan sumber kesalahan)

Untuk setiap RAB nyata, jalankan tiga uji dengan skrip `modul-rab-arena/scripts/backtest.ts`:

1. **Uji volume.** Masukkan geometri dan spesifikasi proyek itu ke app (denah, lantai, atap, jumlah pintu/jendela/KM/titik). Bandingkan **volume per item** app dengan BOQ asli. Ini mengukur takeoff tanpa pengaruh harga.
2. **Uji harga satuan.** Muat harga dasar dari dokumen itu ke buku harga proyek. Bandingkan **harga satuan per item** app dengan dokumen. Ini mengukur koefisien dan pemetaan analisis.
3. **Uji total.** Jalankan app memakai harga referensi app untuk lokasi dan tahun itu (dengan eskalasi bila perlu). Bandingkan total dan per paket. Ini mengukur sistem secara keseluruhan.

Simpan hasil di `docs/audit/backtest/<tanggal>/`: tabel per item, per paket, dan per proyek, ditambah ringkasan metrik.

### C3. Aturan backtest

- Pisahkan **set kalibrasi** (≈ 60%) dan **set uji** (≈ 40%) secara tetap, ditentukan sebelum perbaikan dimulai. Kalibrasi hanya boleh memakai set kalibrasi. Skor akhir dihitung dari set uji.
- Jika sebuah item ada di RAB nyata tetapi tidak ada di app, catat sebagai **item hilang**. Ini masukan untuk Fase E.
- Jangan menghapus RAB yang hasilnya buruk dari korpus. Jika dokumennya cacat, tandai `dikecualikan` dengan alasan tertulis.

**Gerbang:** ≥ 15 RAB tertranskripsi dan terverifikasi, backtest baseline (sebelum perbaikan) dijalankan, dan skor kepercayaan baseline dihitung dengan definisi di atas.

---

## FASE D — Koefisien AHSP yang benar (tutup B-01 s.d. B-04, A-03)

1. Re-ekstraksi Lampiran VI agar semua analisis yang dibutuhkan rumah 1–2 lantai lengkap (tenaga, bahan, alat, koefisien, satuan, halaman). Laporkan `needsReview` sebelum dan sesudah (awal: 2.094).
2. Pertahankan rincian komponen SE 47. Tambah master komponen sesuai kebutuhan (beton fc', besi polos/ulir, kayu, multipleks, paku, bata merah/ringan, mortar, keramik per ukuran, cat interior/eksterior).
3. Perbaiki pemetaan: `struktur.beton` → pengecoran mutu yang sesuai; `cat.dinding` → interior dan eksterior bangunan baru; keramik mengikuti kelas finishing; semua `A.*` → cari padanan SE, atau jadikan komposit transparan.
4. Pulihkan analisis SE yang diubah (contoh `2.2.1.8.2`) ke koefisien aslinya.
5. Pemetaan baru `pemetaan-katalog.json`: `workItemId → analisisId → halaman → jenis → alasan`.
6. Tes: 10 analisis acak cocok persis dengan teks PDF. Hasil **uji harga satuan** (C2.2) membaik dan dilaporkan.

---

## FASE E — Volume dan kelengkapan item (tutup C-01 s.d. C-04, D-01 s.d. D-03)

1. Struktur per elemen: sloof, kolom praktis, kolom struktur, ring balok, balok, plat. Volume dari geometri × penampang tipikal yang dapat dikonfigurasi (label "asumsi struktur" sampai dikonfirmasi). **Kalibrasi penampang dan rasio tulangan tipikal dari median korpus RAB nyata (set kalibrasi)**, bukan dari ingatan. Catat sumbernya.
2. Bekisting per elemen. Pondasi tanpa faktor 0,5, ditambah lantai kerja, aanstamping, dan urugan.
3. Bukaan dari denah (`Opening[]`) bila ada. Konstanta hanya cadangan berlabel.
4. Tinggi dinding dan plafon dibedakan. Plafon hanya untuk ruang berplafon.
5. Item baru: rabat beton, plin, list plafon, talang, tangga, toren/pompa, sambungan PLN/PDAM, pagar dan lantai carport (bila scope), air/listrik kerja, pembersihan akhir. **Prioritaskan item yang paling sering muncul sebagai "item hilang" di backtest.**
6. SMKK sesuai SE 47 Lampiran III, dengan kutipan halaman.
7. Tes: uji volume (C2.1) — median selisih volume per item ≤ 7% pada set uji untuk item non-struktur, dan selisih struktur dilaporkan apa adanya. Tes properti: volume ≥ 0, dinding bersih = dinding kotor − bukaan.

---

## FASE F — Struktur komersial (tutup E-01, E-02)

1. Ringkas struktur harga menurut SE 47 Lampiran I/II dengan kutipan halaman.
2. Hilangkan hitung ganda biaya tak langsung vs overhead. Kontingensi tetap opsi terpisah.
3. Basis overhead/profit bisa dikonfigurasi dan tampil di output. Sediakan **profil komersial** (contoh: "HPS pemerintah", "kontraktor swasta", "borongan tukang") yang meniru struktur RAB nyata di korpus.
4. Tes: tidak ada lapisan biaya ganda, `invertPricing` tetap konsisten, dan uji total (C2.3) dijalankan dengan profil yang sesuai jenis dokumen.

---

## FASE G — Kalibrasi berkelanjutan dan skor akhir

1. Fitur **"Realisasi proyek"**: pengguna memasukkan biaya nyata per paket setelah proyek selesai. `calibration.ts` memperbarui faktor per daerah, per paket, dan per pengguna (shrinkage, `maxAdjust` tetap berlaku). Tampilkan berapa proyek yang mendasari faktor tersebut.
2. Jalankan ulang backtest pada **set uji**. Laporkan sebelum | sesudah: median selisih total, % proyek dalam ±10%, MAPE per paket, lebar P10–P90, dan apakah total nyata jatuh di dalam P10–P90 (target ≥ 80% proyek).
3. Hitung skor kepercayaan akhir sesuai definisi (40% rubrik + 60% backtest). Nyatakan tingkat yang **benar-benar** tercapai (T1/T2/T3), per daerah jika berbeda.
4. Jika target belum tercapai, tulis 3 penyebab terbesar beserta data yang dibutuhkan untuk menutupnya. Jangan menaikkan skor tanpa bukti.

---

## STRUKTUR KERJA ORKESTRATOR

- **Urutan:** A → (B ‖ C) → D → E → F → G. Fase B (harga) dan C (korpus RAB) berjalan paralel sejak Fase A selesai, karena keduanya pekerjaan riset yang panjang. Backtest baseline (C) harus selesai sebelum D/E mengubah engine.
- **Worker yang disarankan:**
  - *peneliti harga* (Fase B, memakai browser untuk dokumen resmi),
  - *pengumpul & transkriptor RAB* (Fase C),
  - *QS reviewer* independen (memeriksa transkripsi, pemetaan analisis, dan rumus volume),
  - *engineer engine* (Fase A, D, E, F),
  - *verifier* yang menjalankan semua perintah dan menempel output asli.
- **Gerbang setiap fase:**
  1. `cd modul-rab-arena && npm run typecheck && npx vitest run` lulus,
  2. `cd apps/web && npm run typecheck && npx vitest run src/lib/rab.test.ts src/services/rabService.test.ts && npm run build` lulus,
  3. backtest dijalankan ulang (setelah Fase C ada) dan selisihnya dijelaskan,
  4. `docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md` diperbarui dengan status **SUDAH / SEBAGIAN / BELUM** per temuan beserta bukti,
  5. `modul-rab-arena/CHANGELOG.md` diperbarui,
  6. `docs/readiness/modules/03-engine-rab-ahsp.md` dan `data/readiness/froyek-readiness.json` diperbarui secara jujur, lalu jalankan `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check` agar tab Admin Helicopter & Kesiapan ikut ter-update otomatis.
- Katalog dan referensi harga wajib berversi. Versi lama tidak dihapus.

## LAPORAN AKHIR (format wajib)

1. Cabang, commit SHA, dan URL Vercel Preview.
2. Status temuan A-01 … F-03 dengan bukti.
3. **Skor kepercayaan:** awal 39 → baseline backtest → akhir. Rincian rubrik dan metrik backtest. Tingkat yang tercapai (T1/T2/T3) per daerah.
4. Tabel korpus RAB nyata: id, sumber, lokasi, tahun, jenis, luas, selisih total app vs nyata (sebelum | sesudah).
5. Status riset harga: periode, jumlah daerah, % komponen terpetakan, dan jadwal riset berikutnya.
6. Demo buku harga pengguna: tangkapan layar 1366 px dan 360 px.
7. Yang masih bergantung pada pemilik produk: RAB/realisasi nyata dari mitra, daerah prioritas tambahan, dan konfirmasi struktur.
8. Risiko tersisa dan prompt lanjutan.
