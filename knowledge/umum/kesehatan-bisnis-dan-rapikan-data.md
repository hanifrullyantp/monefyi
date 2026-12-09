---
id: kesehatan-bisnis-dan-rapikan-data
judul: "Panduan Kesehatan Bisnis, Enam Jenis Dampak Uang, dan Rapikan Data"
modul: umum
jenis: panduan_fitur
audiens: owner_org
sensitivitas: S2
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/agent/DETEKTOR-DAN-DAMPAK.md"
  - "docs/ux/FLOW-ONBOARDING.md"
  - "apps/web/src/components/dashboard/cleanup/RapikanBisnisWizard.tsx"
  - "apps/web/src/components/dashboard/orchestrator/GuidedCleanupWizardModal.tsx"
status: aktif
pemilik: tim-produk
rute:
  - "/app?tab=home"
  - "/app/chat"
kata_kunci:
  - "kesehatan bisnis"
  - "skor kerapian"
  - "rapikan data"
  - "detektor"
  - "dampak uang"
  - "scan bisnis"
  - "perbaikan aman"
  - "undo"
---

## Cara Kerja Skor Kesehatan Bisnis dan Enam Jenis Dampak Uang

Skor Kesehatan Bisnis dihitung secara pasti dari data usaha Anda tanpa tebakan acak. Bidang yang belum memiliki data tampil **"Belum dipindai"** (tidak pernah diberi nilai 100 palsu). Setiap temuan dikelompokkan ke enam jenis dampak uang yang terpisah agar tidak digabung menjadi satu angka "kerugian":

1. **Uang yang bisa ditagih/masuk**: Piutang klien yang jatuh tempo atau penawaran terkirim lebih dari 14 hari yang masih bisa ditindaklanjuti.
2. **Uang keluar tanpa bukti/nota**: Pengeluaran yang sudah terjadi tetapi foto atau nomor notanya belum diunggah. Ini bukan otomatis kerugian, hanya perlu kelengkapan bukti.
3. **Selisih atau catatan saldo janggal**: Saldo kas negatif, jurnal tidak seimbang, dugaan transaksi ganda, atau total turunan yang tidak cocok.
4. **Nilai pekerjaan terlambat/terancam**: Sisa anggaran proyek aktif yang melewati tenggat atau lama tidak diperbarui progresnya.
5. **Perkiraan kelebihan biaya dari rencana**: Belanja atau pesanan pembelian yang melebihi plafon RAP, belanja tanpa pos RAP, atau hutang tanpa jadwal bayar.
6. **Tidak menyangkut uang langsung**: Kerapian data master, progres tanpa foto bukti, atau catatan absensi dan profil tim.

## Apa Saja yang Diperiksa Asisten di Setiap Bidang Usaha

Pemeriksaan kesehatan data berjalan otomatis di enam bidang usaha utama sesuai kondisi data masing-masing:

1. **Keuangan**: Memeriksa piutang jatuh tempo, transaksi keluar tanpa nota, saldo kas negatif, jurnal tidak seimbang, dugaan transaksi ganda, total yang tidak cocok, hutang tanpa jatuh tempo, serta nominal janggal (misalnya salah ketik nol berlebih).
2. **Proyek**: Memeriksa proyek lewat tenggat, proyek aktif yang stagnan atau lama tidak diperbarui, belanja melebihi plafon RAP, belanja yang belum ditautkan ke pos RAP, serta laporan progres tanpa foto bukti.
3. **SDM / Tim**: Memeriksa kejanggalan absensi, anggota belum aktivasi, peran akses yang tidak sesuai, kasbon menggantung, dan selisih gaji terhadap absensi.
4. **Pembelian & Layanan Klien**: Memeriksa permintaan pembelian (PR) yang menggantung, pesanan pembelian (PO) tanpa catatan penerimaan barang, selisih harga PO terhadap RAP, dan penawaran terkirim yang belum ditindaklanjuti.
5. **Kualitas Data**: Memeriksa kontak pihak yang kosong, metadata proyek atau karyawan yang belum lengkap, pekerjaan tanpa bobot, duplikat data master, referensi terputus, dan tanggal transaksi tidak wajar.

## Cara Menjalankan Scan & Perbaiki dan Wizard Rapikan Data

Pemilik usaha dapat membersihkan data lama maupun menjaga data harian melalui alur **Scan & perbaiki** di Dashboard atau Chat AI, serta pemandu **Rapikan Bisnis**.

1. Tekan **Scan & perbaiki** di kartu Skor Kesehatan Bisnis pada **Dashboard**, atau ketik `/scan` di **Chat AI**.
2. Untuk perbaikan kategori **aman otomatis** (seperti membagi rata bobot item pekerjaan yang masih kosong atau menandai tanggal/baris duplikat tanpa menghapus data), tinjau pratinjau *Sebelum → Sesudah* lalu klik terapkan. Perubahan langsung menaikkan skor dan menyediakan tombol **Batalkan** (Undo).
3. Untuk temuan yang **butuh izin Anda** (seperti memastikan status proyek selesai yang progresnya masih 0% atau membedakan catatan belanja internal dari tagihan klien), jawab kartu keputusan satu per satu dengan memilih **Setuju**, **Tambah perintah**, atau **Tunda**.
4. Pada operasional harian, **Ringkasan Pagi** muncul paling banyak satu kali sehari dengan maksimal tiga pertanyaan ringan (dilengkapi tombol **Ingatkan besok** dan **Jangan tanya lagi hari ini**).
