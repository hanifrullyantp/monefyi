> **DRAF — WAJIB DITINJAU PIHAK HUKUM sebelum rilis (rujukan: UU No. 27 Tahun 2022). Dokumen ini BUKAN nasihat hukum dan belum dinyatakan sesuai hukum.**

# Draf Kebijakan Privasi & Tata Kelola Data Unggahan RAB Pengguna

- **Versi Dokumen:** `v1.0-draf-uupdp-2026-12-07`
- **Status Tinjauan Hukum:** `DRAFT_BELUM_DITINJAU_HUKUM`
- **Rujukan Regulasi Bahan Tinjauan:** Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (**UU PDP**).

---

## 1. Ruang Lingkup

Kebijakan privasi draf ini menjelaskan bagaimana modul unggahan Rencana Anggaran Biaya (RAB) pada platform Froyek memproses, menyimpan, melindungi, menganonimkan, dan menghapus data yang Anda unggah (berkas CSV, XLSX, PDF, maupun hasil OCR).

---

## 2. Data yang Diunggah dan Pemisahan Penyimpanan

1. **Berkas Asli Pengguna (`rab-uploads-private`):**
   - Berkas asli disimpan secara privat di bucket penyimpanan terisolasi `rab-uploads-private` dengan batas akses Row-Level Security (RLS) berbasis kepemilikan (`owner_id = auth.uid()`).
   - **Super admin dan pengguna lain tidak memiliki akses baca maupun tulis ke berkas asli Anda.**
   - Berkas asli hanya digunakan untuk kebutuhan parsing, pemetaan katalog, dan analisis selisih RAB pribadi Anda (F-U1).
2. **Data Analisis Pribadi (`rab_upload`, `rab_upload_item`, `rab_upload_analysis`):**
   - Berisi hasil parsing baris, pemetaan ke item kerja AHSP, dan perbandingan terhadap engine RAB indikatif Froyek.
   - Bersifat privat milik pengunggah saja (*owner-only*).
3. **Kandidat Korpus Teranonimisasi (`rab_corpus_candidate` — Hanya Jika Opt-In):**
   - Hanya dibuat apabila pengguna memberikan persetujuan eksplisit opt-in (`internal_calibration` atau `internal_plus_aggregate`).
   - Tidak menyimpan `fileName` asli, `userId`, nama proyek, catatan pribadi, metadata klien/kontraktor, maupun alamat lengkap.

---

## 3. Standar Penghapusan Data Pribadi (Zero-PII Gate)

Sebelum kandidat korpus dapat dibentuk dan ditinjau oleh pemilik data pada layar pratinjau:
1. **Pengkasaran Lokasi:** Alamat rinci (nama jalan, gang, komplek/perumahan/cluster, blok, kavling, nomor rumah, RT/RW, kelurahan/desa, kecamatan, kode pos, nama proyek) dihapus dan hanya menyisakan **Kabupaten/Kota dan Provinsi** mengacu pada daftar wilayah resmi BPS IKK.
2. **Redaksi Teks Bebas:** Seluruh kategori informasi pengenal pribadi dibersihkan dari uraian item dan teks:
   - Alamat email (`[EMAIL_DIHAPUS]`)
   - Nomor telepon, ponsel, WhatsApp, dan faksimile Indonesia (`[TELEPON_DIHAPUS]`)
   - NIK dan NPWP (`[IDENTITAS_DIHAPUS]`) serta nomor rekening bank (`[REKENING_DIHAPUS]`)
   - Nomor kontrak, SPK, PO, surat, dan BAST (`[KONTRAK_DIHAPUS]`)
   - Nama badan usaha (`PT`, `CV`, `UD`, `Firma`, `KSO`, `[PERUSAHAAN_DIHAPUS]`)
   - Nama orang, peran (`Pemilik`, `Klien`, `Owner`, `Kontraktor`, `Konsultan`), dan gelar akademik/profesi (`[NAMA_DIHAPUS]`)
   - Alamat rinci (`[ALAMAT_DIHAPUS]`), kop surat dan blok tanda tangan/materai (`[KOP_TTD_DIHAPUS]`), serta URL dan akun media sosial (`[URL_DIHAPUS]`, `[AKUN_DIHAPUS]`).
3. **Pemindaian Rekursif Pasca-Anonimisasi:** Fungsi `detectPiiLeaks` memindai seluruh field objek kandidat secara rekursif. Apabila masih ditemukan potensi kebocoran (`leakCount > 0`), sistem memblokir pemberian persetujuan dan pengiriman kandidat ke korpus.

---

## 4. Tujuan Pemrosesan & Kontrol Opt-In

- **Pemrosesan Utama (Analisis RAB Pribadi — F-U1):** Berjalan sepenuhnya tanpa memerlukan persetujuan korpus. Penolakan kontribusi korpus tidak mengurangi akses atau akurasi fitur analisis pribadi Anda.
- **Pemrosesan Opsional (Kalibrasi / Agregat Korpus):** Hanya dijalankan berdasarkan persetujuan eksplisit terpisah dari Syarat Layanan melalui 3 tingkat pilihan (`private_only` bawaan, `internal_calibration`, atau `internal_plus_aggregate`).

---

## 5. Hak Subjek Data & Mekanisme Pencabutan (Bahan Tinjauan UU PDP)

Sebagai bahan tinjauan kesesuaian terhadap **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi**:
1. **Hak Transparansi & Pratinjau:** Sebelum menyetujui kontribusi korpus, Anda dapat memeriksa seluruh isi payload JSON teranonimisasi persis beserta hash SHA-256-nya (`previewPayloadSha256`).
2. **Hak Penarikan Persetujuan (rujukan Pasal 8 UU PDP):** Anda dapat mencabut persetujuan kapan saja. Begitu dicabut:
   - Catatan persetujuan diperbarui dengan stempel waktu `revokedAt`, `optedIn = false`, dan tingkat kembali ke `private_only`.
   - Kandidat korpus terkait berstatus `dicabut` dan **langsung dikeluarkan dari daftar korpus aktif** maupun evaluasi kalibrasi/agregat berikutnya.
   - Catatan audit log mencatat peristiwa pencabutan untuk akuntabilitas.
3. **Hak Penghapusan & Pemusnahan (rujukan Pasal 11 UU PDP):** Anda berhak menghapus berkas asli dari bucket privat `rab-uploads-private` serta menghapus catatan unggahan dan kandidat terkait.
4. **Dasar Pemrosesan Sah (rujukan Pasal 20 UU PDP):** Seluruh pemrosesan tambahan untuk korpus bertumpu pada persetujuan sah yang eksplisit, spesifik per tingkat, terdokumentasi versinya, dan tidak dipaksakan sebagai syarat penggunaan fitur dasar.

---

## 6. Retensi, Keamanan, dan Batasan Kejujuran

- **Retensi Berkas Asli:** Berkas asli di bucket privat dipertahankan hanya selama pengguna memerlukan akses atau hingga batas masa retensi/penghapusan oleh pengguna.
- **Audit Log:** Perubahan status persetujuan dan moderasi korpus dicatat pada log audit *append-only* tanpa menyimpan PII mentah.
- **Status Belum Rilis Produksi:** Sesuai prinsip kehati-hatian, fitur pengumpulan korpus dan naskah ini berstatus `DRAFT_BELUM_DITINJAU_HUKUM` dan **wajib ditinjau serta disahkan oleh pihak hukum** sebelum diaktifkan pada lingkungan produksi.

---

> **DRAF — WAJIB DITINJAU PIHAK HUKUM sebelum rilis (rujukan: UU No. 27 Tahun 2022). Dokumen ini BUKAN nasihat hukum dan belum dinyatakan sesuai hukum.**
