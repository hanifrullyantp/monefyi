---
id: piutang-hutang-tagihan
judul: "Cara Memantau Piutang Klien, Tagihan Jatuh Tempo, dan Prioritas Hutang"
modul: keuangan
jenis: cara_pakai
audiens: owner_org
sensitivitas: S2
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/finance/USER-GUIDE-ROLES.md"
  - "docs/finance/BIZFINANCE-WIRING.md"
  - "docs/finance/ACCOUNTING-MODEL.md"
  - "agent-core/src/appKnowledgeBase.generated.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/finance-v2/bisnis/piutang-hutang"
  - "/app/chat"
kata_kunci:
  - "piutang"
  - "hutang"
  - "tagihan klien"
  - "jatuh tempo"
  - "termin"
  - "retensi"
  - "penagihan"
  - "bayar supplier"
---

## Cara Memantau Piutang Jatuh Tempo dan Mencatat Pembayaran Klien

Pemantauan tagihan klien membantu memastikan uang termin, pelunasan, dan retensi proyek masuk tepat waktu ke kas usaha.

1. Buka **Keuangan Bisnis > Piutang & Hutang** untuk melihat daftar tagihan klien yang masih terbuka, sisa nominal yang belum dibayar, dan tanggal jatuh temponya.
2. Untuk pengecekan cepat lewat **Chat AI**, ketik *"buatkan tabel piutang jatuh tempo"* agar AI menampilkan daftar klien, proyek, umur piutang, dan nominalnya secara akurat dari buku besar.
3. Ketika klien membayar termin, pelunasan, atau pencairan piutang retensi, catat penerimaan pada item piutang terkait atau dari detail proyek tab **Keuangan** agar saldo piutang berkurang dan saldo kas bertambah.
4. Jika ditemukan catatan belanja internal yang keliru tercatat sebagai piutang klien, perbaiki melalui **Scan & perbaiki** agar daftar tagihan tetap bersih.

## Cara Menyiapkan Draf Penagihan Sopan Tanpa Mengirim Otomatis

Asisten AI dapat membantu menyusun draf pesan penagihan untuk tagihan yang lewat jatuh tempo, namun tetap menjaga kendali penuh di tangan pemilik.

1. Minta AI melalui **Chat AI** untuk menyiapkan draf pengingat tagihan bagi klien tertentu yang melewati jatuh tempo.
2. AI akan menyertakan nomor tagihan, tanggal jatuh tempo, dan nominal rupiah persis sesuai catatan buku besar.
3. Draf pesan pengingat **tidak pernah dikirim otomatis** ke WhatsApp atau email klien; pembuat usulan dan penyetuju dipisahkan demi keamanan wewenang, dan pemilik sendiri yang meninjau lalu memutuskan pengiriman.

## Cara Mencatat, Mengurutkan Prioritas, dan Membayar Hutang Usaha

Selain tagihan masuk, menu **Piutang & Hutang** juga mencatat kewajiban pembayaran ke supplier bahan, subkontraktor, maupun hutang pajak.

1. Buka **Keuangan Bisnis > Piutang & Hutang**, lalu pilih kategori hutang (**Hutang Dagang**, **Hutang Pajak**, atau **Hutang Lain**) saat mencatat pembelian tempo atau kewajiban pajak seperti PPh 21, PPh 23, atau PPh 4(2).
2. Pastikan setiap catatan hutang memiliki tanggal jatuh tempo dan nama pihak yang jelas agar tidak memicu peringatan hutang tanpa jadwal pada kesehatan bisnis.
3. Saat menentukan urutan pembayaran di tengah kas terbatas, mintalah ringkasan prioritas hutang di **Chat AI**; sistem mengurutkan berdasarkan tanggal jatuh tempo, keterkaitan dengan proyek aktif yang kritis, dan kewajiban pajak terhadap kas tersedia.
4. Saat melunasi hutang, catat pembayaran melalui item hutang tersebut (atau ajukan lewat **Chat AI** lalu setujui kartunya) sehingga kas berkurang dan hutang tercatat lunas.
