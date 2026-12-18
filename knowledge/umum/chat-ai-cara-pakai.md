---
id: chat-ai-cara-pakai
judul: "Cara Menggunakan Pusat Chat AI, @Mention, Perintah Garis Miring, dan Undo"
modul: umum
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "apps/web/src/components/chat/ChatComposer.tsx"
  - "apps/web/src/components/chat/ChatMessageBlocks.tsx"
  - "apps/web/src/components/chat/ChatAiSettingsDrawer.tsx"
  - "apps/web/src/services/chatMentionSearchService.ts"
  - "apps/web/src/services/chatCommandEngine.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/chat"
kata_kunci:
  - "chat ai"
  - "asisten ai"
  - "mention @"
  - "perintah slash"
  - "kartu persetujuan"
  - "undo"
  - "batalkan"
  - "hanya menjawab"
  - "scan dan perbaiki"
---

## Cara Mengobrol dan Memberi Perintah di Pusat Chat AI

Pusat Chat AI di Froyek membantu Anda mengecek laporan, mencatat biaya, memantau progres proyek, hingga merapikan data dengan bahasa sehari-hari.

1. Buka halaman **Chat AI** dari menu aplikasi atau tekan tombol tanya asisten yang tersedia di layar proyek dan keuangan.
2. Ketik pertanyaan atau perintah singkat dengan bahasa biasa, misalnya menanyakan sisa anggaran proyek, grafik arus kas bulan ini, atau meminta AI menyiapkan draf catatan belanja.
3. Jika perintah Anda belum menyebut apakah ingin membuat estimasi penawaran atau proyek baru, AI akan memunculkan dua tombol pilihan tujuan agar draf dibuat di menu yang tepat.
4. Anda dapat memulai percakapan baru kapan saja tanpa menghapus riwayat obrolan lama.

## Cara Menunjuk Data Spesifik dengan @Mention

Agar AI langsung merujuk ke proyek, material, atau pihak yang tepat tanpa salah tebak, gunakan fitur `@mention` di kotak ketik Chat AI.

1. Ketik tanda `@` di kotak pesan Chat AI, lalu ketik beberapa huruf nama yang ingin dicari.
2. Pilih item dari daftar delapan kategori yang muncul: **Proyek**, **Estimasi / RAB**, **Barang & Material**, **Transaksi Kas**, **Karyawan**, **Klien / Supplier**, **Dokumen / Panduan**, atau **Halaman Aplikasi**.
3. Setelah dipilih, chip penanda akan menempel di pesan Anda sehingga jawaban dan perhitungan AI terikat langsung pada data tersebut.
4. Jika Anda membuka Chat AI dari dalam halaman proyek atau keuangan tertentu, chip konteks halaman aktif otomatis terpasang dan bisa dilepas jika ingin bertanya hal umum.

## Daftar Perintah Cepat Garis Miring (Slash Commands)

Untuk mempercepat pekerjaan rutin di kotak pesan Chat AI, Anda dapat mengetik tanda garis miring `/` untuk memunculkan empat perintah cepat berikut:

1. Ketik `/catat` untuk membuka formulir input singkat guna mencatat pengeluaran atau progres lapangan tanpa mengetik kalimat panjang.
2. Ketik `/scan` untuk langsung menjalankan **Scan Kesehatan Bisnis** dan memeriksa potensi masalah proyek, kas, master data, atau karyawan pada periode berjalan.
3. Ketik `/foto` untuk melampirkan foto struk, nota belanja, atau foto bukti progres pekerjaan dari perangkat Anda.
4. Ketik `/baru` untuk membuka utas obrolan baru yang bersih tanpa menghapus riwayat percakapan sebelumnya.

## Cara Menggunakan Kartu Persetujuan, Selalu Setuju, dan Batalkan (Undo)

Froyek menjaga agar AI tidak mengubah catatan penting atau uang usaha secara sepihak tanpa kendali pemilik.

1. Saat meminta AI mencatat transaksi atau membuat proyek, AI menampilkan kartu pratinjau tindakan beserta tombol **Setujui & jalankan** dan **Batal**. Periksa ringkasan nominal dan proyeknya sebelum menyetujui.
2. Pada hasil **Scan Kesehatan Bisnis**, kartu keputusan memberi pilihan **Setuju**, **Tambah perintah**, atau **Tunda** (Besok atau Minggu depan).
3. Untuk perbaikan ringan non-uang yang aman dan bisa dikembalikan, tersedia opsi **Selalu setuju** yang dapat dicabut kembali kapan saja di panel **Pengaturan AI**. Aksi uang, dividen, perubahan data master, dan penghapusan data tetap wajib persetujuan manual setiap kali dijalankan.
4. Setelah perbaikan scan atau pembuatan draf dijalankan, muncul kartu hasil dengan tombol **Batalkan** (Undo) untuk mengembalikan data ke kondisi sebelum perubahan.

## Cara Mengaktifkan Mode AI Hanya Menjawab dan Scan & Perbaiki

Anda dapat mengatur batas perilaku asisten langsung dari dalam ruang Chat AI sesuai kebutuhan keamanan saat itu.

1. Buka panel **Pengaturan AI** di halaman Chat AI untuk mengecek status sambungan AI dan menjalankan tombol **Tes Koneksi**.
2. Aktifkan sakelar **AI hanya menjawab, jangan mengubah data** bila Anda hanya ingin AI membaca laporan, menghitung, dan menjawab pertanyaan tanpa membuat draf atau mengubah catatan bisnis apa pun.
3. Matikan kembali sakelar tersebut saat Anda siap menyuruh AI menyiapkan draf biaya, proyek, atau perbaikan data.
4. Untuk merapikan data secara menyeluruh, tekan **Scan & perbaiki** di Dashboard atau ketik `/scan` di Chat, jalankan perbaikan aman terlebih dahulu, lalu selesaikan kartu keputusan yang tersisa satu per satu.
