---
id: struktur-biaya-se47
judul: "Struktur Biaya Komersial RAB Berdasarkan SE 47/SE/Dk/2026"
modul: estimator
jenis: kebijakan_batas
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/audit/SE47-STRUKTUR-KOMERSIAL.md"
status: aktif
pemilik: tim-produk
rute:
  - "/app/estimator"
kata_kunci:
  - "se 47"
  - "overhead profit"
  - "biaya tidak langsung"
  - "hps pemerintah"
  - "kontraktor swasta"
  - "borongan tukang"
  - "smkk"
  - "ppn"
---

## Dasar Struktur Harga Satuan Pekerjaan Menurut SE 47/SE/Dk/2026

Perhitungan RAB komersial di Froyek mengacu pada struktur biaya resmi agar tidak terjadi penghitungan ganda atas biaya umum dan keuntungan:

1. **Biaya Langsung**: Penjumlahan dari harga **Tenaga Kerja**, harga **Bahan**, dan harga **Peralatan**.
2. **Biaya Umum dan Keuntungan (Overhead & Profit)**: Ditentukan dalam rentang **10% sampai maksimum 15%** dari jumlah Biaya Langsung. Karena biaya umum konstruksi sudah masuk di komponen ini, biaya tidak langsung tidak boleh ditambahkan terpisah dua kali.
3. **Pengecualian SMKK**: Biaya Umum dan Keuntungan tidak boleh disertakan pada mata pembayaran penerapan Sistem Manajemen Keselamatan Konstruksi (SMKK).
4. **PPN**: Harga Perkiraan Sendiri (HPS) atau nilai penawaran kena pajak adalah jumlah seluruh mata pembayaran ditambah Pajak Pertambahan Nilai (PPN) sesuai ketentuan.

## Tiga Profil Komersial Resmi di Engine RAB

Pengguna dapat memilih profil komersial sesuai jenis pekerjaan dan status perpajakan agar basis markup tampil jelas di rekapitulasi:

1. **HPS / Pemerintah (SE 47)**: Biaya tidak langsung terpisah 0%, kontingensi 0%, gabungan overhead dan profit total 10% (opsi sampai maksimum 15%) dihitung dari biaya langsung bersih, mata pembayaran SMKK bebas overhead dan profit, serta PPN 11% aktif.
2. **Kontraktor Swasta / Turnkey**: Biaya tidak langsung terpisah 0%, kontingensi risiko 3%, overhead 7%, dan profit 8% (total overhead dan profit 15% dari biaya langsung), dengan PPN nonaktif secara default (dapat diaktifkan jika PKP).
3. **Borongan Jasa / Tukang Lokal**: Biaya tidak langsung terpisah 0%, kontingensi 0%, overhead 0%, profit 5% dari biaya langsung, dan PPN nonaktif — cocok untuk perbandingan RAB tukang atau pengawasan minimal pada rumah sederhana.
