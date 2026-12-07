> **DRAF — WAJIB DITINJAU PIHAK HUKUM sebelum rilis (rujukan: UU No. 27 Tahun 2022). Dokumen ini BUKAN nasihat hukum dan belum dinyatakan sesuai hukum.**

# Draf Naskah Persetujuan Kontribusi Korpus RAB (Opt-In Sukarela)

- **Versi Teks Persetujuan:** `v1.0-draf-uupdp-2026-12-07`
- **Status Tinjauan Hukum:** `DRAFT_BELUM_DITINJAU_HUKUM`
- **Rujukan Regulasi Bahan Tinjauan:** Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (**UU PDP**) — khususnya bahan tinjauan terkait **Pasal 8**, **Pasal 11**, dan **Pasal 20**.

---

## 1. Prinsip Dasar & Pemisahan dari Syarat Layanan

1. **Tidak Wajib & Terpisah dari Syarat Layanan:** Persetujuan kontribusi data teknis RAB ke korpus Froyek bersifat **100% sukarela** dan **terpisah sepenuhnya** dari Syarat dan Ketentuan Layanan (*Terms of Service*).
2. **Fitur Utama Tetap Berfungsi Penuh:** Jika Anda memilih **tidak ikut serta** (*default*: `private_only`), seluruh fitur analisis unggahan RAB (F-U1: parsing CSV/XLSX/PDF, pemetaan katalog AHSP, dan pembandingan selisih terhadap engine RAB Froyek) **tetap berfungsi penuh tanpa pembatasan apa pun**.
3. **Kotak Persetujuan Tidak Tercentang Bawaan:** Pilihan bawaan sistem adalah `private_only` (`optedIn: false`). Kontribusi korpus hanya aktif apabila Anda secara sadar mencentang persetujuan opt-in, mengonfirmasi pemisahan dari Syarat Layanan, dan menyetujui pratinjau payload teranonimisasi.

---

## 2. Pemisahan Berkas Asli (Privat) vs. Data Teknis Teranonimisasi

| Jenis Data | Tempat Penyimpanan & Akses | Masuk ke Korpus? |
|---|---|---|
| **Berkas RAB Asli** (`.csv`, `.xlsx`, `.pdf`) & metadata pribadi | Bucket privat terisolasi `rab-uploads-private` (kebijakan RLS *owner-only*: **hanya pemilik akun**, tidak dapat diakses publik maupun *super admin*) | **TIDAK PERNAH** |
| **Data Teknis Teranonimisasi** (setelah lulus gerbang Zero-PII) | Tabel kandidat korpus (`rab_corpus_candidate`), hanya jika Anda memilih Tingkat 2 atau Tingkat 3 | **YA** (hanya sesuai tingkat yang dipilih) |

Sebelum Anda menekan tombol persetujuan, sistem wajib menjalankan **Anonimisasi Otomatis & Gerbang Zero-PII** untuk menghapus seluruh data pribadi dan pengenal proyek:
- Nama orang, jabatan, gelar (`Ir.`, `S.T.`, `S.Ars`, `M.T.`, `Bpk.`, `Ibu`, `H.`, `Hj.`), pemilik/klien/kontraktor/konsultan, serta blok tanda tangan/materai/kop surat;
- Nama badan usaha/perusahaan (`PT`, `CV`, `UD`, `Firma`, `KSO`);
- Nomor telepon/HP/WA/fax, alamat email, URL internal, dan akun media sosial;
- NIK, NPWP, nomor rekening bank, serta nomor kontrak/SPK/PO/surat/BAST;
- Alamat rinci (nama jalan, gang, komplek/perumahan/cluster, blok/kavling, nomor rumah, RT/RW, kelurahan/desa, kecamatan, kode pos, nama proyek) yang dikasarkan menjadi **tingkat Kabupaten/Kota dan Provinsi saja**.

Apabila gerbang Zero-PII masih mendeteksi sisa data pribadi (`leakCount > 0`), sistem **menolak** pengiriman ke korpus secara otomatis.

---

## 3. Tiga Tingkat Persetujuan Opt-In

1. **Tingkat 1 — Simpan Privat Saja (`private_only` — Bawaan)**
   - Tidak ada data yang dikirim ke korpus kalibrasi maupun statistik agregat.
   - Berkas asli dan hasil analisis RAB hanya tersimpan untuk keperluan pribadi Anda.
2. **Tingkat 2 — Kalibrasi Internal Teranonimisasi (`internal_calibration`)**
   - Anda mengizinkan Froyek menyimpan salinan **payload teknis teranonimisasi** (item kerja bebas PII, satuan ternormalisasi, volume, harga satuan, jumlah, rekap paket, parameter bangunan seperti luas/lantai/finishing/atap, tahun harga, dan lokasi tingkat Kabupaten/Kota + Provinsi) untuk **kalibrasi internal** akurasi engine RAB dan evaluasi deterministik.
   - Data tidak dipublikasikan ke pengguna lain atau pihak ketiga sebagai statistik terbuka.
3. **Tingkat 3 — Kalibrasi Internal + Statistik Agregat Terbatas (`internal_plus_aggregate`)**
   - Mencakup seluruh izin pada Tingkat 2, ditambah izin menggabungkan data teknis teranonimisasi Anda ke dalam **statistik agregat regional/nasional** (misalnya rentang biaya per meter persegi di tingkat Kabupaten/Kota apabila kuorum sampel wilayah terpenuhi).
   - Rincian proyek individual, berkas asli, dan identitas Anda tidak pernah ditampilkan.

---

## 4. Pratinjau Payload Persis & Catatan Audit

Sebelum persetujuan dicatat:
- Sistem menampilkan **pratinjau JSON persis (`payloadJson`)** yang akan masuk sebagai kandidat korpus beserta jumlah item, total nilai teknis, lokasi kasar Kab/Kota, dan sidik jari kriptografis (`payloadSha256`).
- Sistem mencatat versi teks persetujuan (`v1.0-draf-uupdp-2026-12-07`), hash payload yang Anda setujui, waktu persetujuan, dan status tinjauan hukum pada log audit.

---

## 5. Hak Penarikan Persetujuan & Penghapusan Kapan Saja (Bahan Tinjauan UU PDP)

Sebagai bahan tinjauan kesesuaian terhadap **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi**:
- **Pasal 8 UU PDP (Penarikan Kembali Persetujuan):** Anda berhak menarik kembali persetujuan kontribusi korpus kapan saja melalui panel privasi unggahan. Pencabutan langsung mengubah status persetujuan (`revokedAt` terisi, `optedIn: false`, tingkat kembali ke `private_only`) dan **seketika mengeluarkan kandidat terkait dari korpus aktif**.
- **Pasal 11 UU PDP (Pengakhiran Pemrosesan & Penghapusan):** Anda berhak meminta pengakhiran pemrosesan serta penghapusan berkas asli dari bucket privat `rab-uploads-private` dan penghapusan rekaman kandidat teranonimisasi Anda.
- **Pasal 20 UU PDP (Dasar Pemrosesan Sah & Eksplisit):** Persetujuan ini dirancang sebagai persetujuan eksplisit opt-in untuk tujuan spesifik kalibrasi/agregasi yang terpisah dari penggunaan layanan utama.

> **Catatan Kejujuran:** Dokumen ini adalah draf awal teknis-hukum untuk proses pengembangan dan **belum ditinjau maupun disetujui oleh penasihat hukum profesional**. Kontribusi korpus produksi tidak boleh diaktifkan sebelum peninjauan hukum selesai dan disahkan oleh pemilik produk.

---

> **DRAF — WAJIB DITINJAU PIHAK HUKUM sebelum rilis (rujukan: UU No. 27 Tahun 2022). Dokumen ini BUKAN nasihat hukum dan belum dinyatakan sesuai hukum.**
