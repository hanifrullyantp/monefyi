---
id: permintaan-dan-pesanan-pembelian
judul: "Panduan Permintaan Pembelian (PR), Perbandingan Vendor, PO, dan Penerimaan Barang"
modul: pembelian
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "agent-core/src/purchasingAgent.ts"
  - "apps/web/src/pages/DatabaseMaster.tsx"
  - "apps/web/src/pages/keuangan-bisnis/pages/Aset.tsx"
  - "apps/web/src/pages/keuangan-bisnis/pages/PiutangHutang.tsx"
status: aktif
pemilik: tim-produk
rute:
  - "/app/database"
  - "/app/finance-v2/bisnis/aset"
  - "/app/finance-v2/bisnis/piutang-hutang"
  - "/app/chat"
kata_kunci:
  - "pembelian"
  - "permintaan pembelian"
  - "pesanan pembelian"
  - "purchase order"
  - "vendor"
  - "supplier"
  - "penerimaan barang"
  - "retur barang"
---

## Cara Mengevaluasi Permintaan Pembelian (PR) Terhadap Stok dan RAP

Sebelum membeli material baru untuk proyek, Froyek membantu memeriksa kecukupan stok gudang dan plafon Rencana Anggaran Pelaksanaan (RAP) agar perusahaan tidak membeli barang yang sebenarnya masih tersedia.

1. Siapkan daftar kebutuhan barang dari proyek, lalu minta asisten melalui **Chat AI** atau catat pada data material di menu **Database** (`/app/database`) dan **Keuangan Bisnis > Aset** tab **Stok Bahan**.
2. Sistem membandingkan jumlah kebutuhan terhadap stok gudang bebas di atas batas stok minimum; jika stok cukup, sistem menyarankan memakai stok gudang tanpa perlu membeli baru, atau menyarankan pembelian selisihnya saja.
3. Sistem juga membandingkan perkiraan nilai pembelian terhadap pos RAP proyek terkait dan memberi tanda bila item belum tertaut ke pos RAP atau berpotensi melebihi anggaran.

## Cara Membandingkan Penawaran Vendor dan Menyusun Pesanan Pembelian (PO)

Agar pemilihan supplier lebih objektif dan tetap menjaga anggaran proyek, penawaran dari beberapa pemasok dapat dibandingkan sebelum membuat Pesanan Pembelian (PO).

1. Pastikan daftar kontak pemasok tercatat rapi di menu **Database** (`/app/database`) agar riwayat harga dan kewajiban hutangnya mudah dilacak.
2. Bandingkan penawaran dari para vendor berdasarkan total harga penawaran, kesesuaian dengan batas RAP proyek, dan lama waktu pengiriman (*lead time*).
3. Saat menyusun draf Pesanan Pembelian (PO), sistem memeriksa apakah vendor tersebut pemasok lama atau pemasok baru, serta apakah nilai PO melebihi anggaran RAP.
4. Pesanan pembelian kepada **vendor baru** atau pesanan yang **melebihi plafon RAP** selalu dibuat sebagai usulan draf dan wajib mendapat persetujuan manual pemilik sebelum dijalankan.

## Cara Mencatat Penerimaan Barang, Retur Supplier, dan Rekonsiliasi Tiga Arah

Setelah barang tiba di proyek atau gudang, pemeriksaan penerimaan barang memastikan jumlah yang masuk ke stok dan hutang ke pemasok cocok dengan pesanan.

1. Catat jumlah barang yang dikirim oleh supplier, jumlah barang yang diterima baik, serta jumlah barang yang ditolak apabila ada kerusakan atau ketidaksesuaian mutu.
2. Jika ada barang yang dikembalikan ke pemasok (retur), catat pengurangan nilai tagihan (kredit retur) agar hutang dagang ke pemasok hanya menghitung barang bersih yang diterima.
3. Sistem melakukan pencocokan tiga arah antara **Pesanan Pembelian (PO)**, **Penerimaan Barang**, dan **Retur** terhadap perubahan stok di **Keuangan Bisnis > Aset**, hutang dagang di **Piutang & Hutang**, dan plafon RAP proyek.
4. Sistem otomatis memberi peringatan bila terjadi pengiriman berlebih melebihi PO, tingkat penolakan barang di atas 10%, atau realisasi pembelian yang melampaui RAP.
