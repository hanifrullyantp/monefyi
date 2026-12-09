---
id: catat-transaksi-dan-kas
judul: "Cara Mencatat Transaksi, Mengelola Kas, Impor Mutasi CSV/Excel, dan Jurnal Pembalik"
modul: keuangan
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/finance/BIZFINANCE-WIRING.md"
  - "docs/finance/USER-GUIDE-ROLES.md"
  - "docs/finance/ACCOUNTING-MODEL.md"
  - "agent-core/src/appKnowledgeBase.generated.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/finance-v2"
  - "/app/finance-v2/bisnis/transaksi"
  - "/app/finance-v2/bisnis/kas"
  - "/app/finance-v2/bisnis/aset"
kata_kunci:
  - "catat transaksi"
  - "pengeluaran"
  - "pemasukan"
  - "kas bisnis"
  - "kas proyek"
  - "transfer kas"
  - "impor csv"
  - "jurnal pembalik"
---

## Cara Mencatat Pemasukan, Pengeluaran, dan Foto Nota

Seluruh pencatatan uang masuk dan keluar di Froyek langsung terhubung ke buku besar agar saldo kas dan laporan laba rugi selalu konsisten.

1. Buka menu **Keuangan Bisnis**, lalu pilih tab **Transaksi** untuk menambah baris cepat, membuka formulir detail, atau mencatat transaksi baru.
2. Untuk mencatat biaya lewat **Chat AI**, ketik kalimat alami dengan menyebut barang, nominal, proyek, dan akun kas (misalnya *"catat beli semen 10 sak Rp 650.000 untuk proyek Villa Ubud bayar Kas Bisnis"*), atau gunakan perintah `/catat` dan `/foto` untuk melampirkan foto struk/nota.
3. Hasil pembacaan foto nota atau usulan dari Chat AI selalu dibuat sebagai pratinjau draf agar Anda periksa kesesuaian nama pemasok, nominal, dan proyeknya sebelum menekan **Setujui & jalankan**.
4. Pengeluaran yang sudah masuk ke pos proyek akan otomatis memperbarui realisasi anggaran proyek terkait.

## Cara Menggunakan Grid Transaksi, Posting Draft, Impor Excel/CSV, dan Jurnal Pembalik

Demi menjaga keutuhan riwayat pembukuan, baris transaksi yang sudah terposting ke buku besar bersifat final dan tidak bisa diedit sembarangan.

1. Di halaman **Keuangan Bisnis > Transaksi**, transaksi baru atau hasil impor file Excel (`.xlsx` / `.csv`) masuk terlebih dahulu sebagai **Draft**.
2. Periksa atau ubah data langsung pada tabel saat masih berstatus **Draft**, lalu klik **Posting Draft** untuk memasukkannya secara resmi ke buku besar.
3. Untuk mengimpor mutasi rekening dari Internet Banking (BCA, Mandiri, BRI, BNI, atau format CSV umum), unggah file CSV mutasi; baris yang sudah pernah diimpor otomatis ditolak duplikasinya.
4. Jika ada transaksi manual atau transfer antar kas yang sudah terposting dan perlu dibatalkan atau dikoreksi, pilih baris tersebut lalu klik **Balik Jurnal** (Jurnal Pembalik), kemudian catat transaksi penggantinya yang benar.

## Cara Mengelola Kas Bisnis, Kas Proyek, Transfer Antar Kas, dan Tutup Keuangan Proyek

Froyek memisahkan **Kas Bisnis** (operasional perusahaan) dan **Kas Proyek** (khusus per proyek) agar dana tiap proyek tidak tercampur.

1. Buka **Keuangan Bisnis > Kas** untuk membuat akun kas atau bank baru beserta saldo awalnya, memantau mutasi masuk/keluar, atau melakukan **Transfer Antar Kas**.
2. Setiap pemasukan termin atau belanja proyek akan mengalir melalui **Kas Proyek** masing-masing proyek sehingga arus kas per proyek mudah diawasi.
3. Apabila satu proyek mengalami kekurangan kas sementara dan meminjam dari proyek lain, gunakan pencatatan pinjaman antar proyek agar tidak dianggap biaya proyek maupun laba rugi.
4. Setelah proyek selesai dan seluruh piutang, hutang, serta retensi proyek beres, tutup keuangan proyek dari tab **Kas** untuk memindahkan sisa kas proyek kembali ke Kas Bisnis.

## Cara Mengelola Stok Bahan, Aset Tetap, dan Biaya Pra-Bayar

Pemantauan persediaan material, peralatan kerja, dan biaya dibayar di muka tersedia di satu tempat pada menu **Keuangan Bisnis > Aset**.

1. Buka **Keuangan Bisnis > Aset**, lalu pilih tab **Stok Bahan**, **Properti & Peralatan**, atau **Pra Bayar**.
2. Pada tab **Stok Bahan**, catat pembelian baru atau pemakaian material ke proyek agar nilai persediaan di neraca terbarui dan sistem memberi tanda saat jumlah menyentuh stok minimum.
3. Pada tab **Properti & Peralatan**, catat pembelian alat atau aset bernilai besar dengan masa manfaat lebih dari 12 bulan agar penyusutan garis lurus dapat dipantau.
4. Pada tab **Pra Bayar**, catat biaya seperti sewa workshop tahunan atau asuransi yang diamortisasi bertahap per periode. Untuk penyusutan atau amortisasi berkala penuh, buka juga **Suite Klasik** melalui tab **Lanjutan**.
