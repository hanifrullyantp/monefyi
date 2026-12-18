---
id: batas-kemampuan-ai
judul: "Batas Kemampuan Asisten AI Froyek dan Cara Penolakan yang Sopan"
modul: umum
jenis: kebijakan_batas
audiens: umum
sensitivitas: S0
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "agent-core/src/runtime.ts"
  - "apps/web/src/services/chatCommandEngine.ts"
  - "apps/web/src/components/chat/ChatAiSettingsDrawer.tsx"
  - "apps/web/src/services/customerSupportService.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/chat"
kata_kunci:
  - "batas ai"
  - "kebijakan ai"
  - "tidak bisa dilakukan ai"
  - "kirim pesan otomatis"
  - "transfer uang"
  - "hapus data"
  - "cctv"
  - "whatsapp tidak resmi"
---

## Aksi yang Tidak Pernah Dilakukan AI Secara Otomatis

Demi menjaga keamanan kas, kebenaran pembukuan, dan hubungan baik dengan klien Anda, asisten AI Froyek memiliki batas tegas terhadap tindakan berisiko tinggi:

1. **Mengirim pesan ke pihak ketiga otomatis**: AI dapat menyiapkan draf pesan penagihan atau penawaran, namun tidak pernah mengirim WhatsApp, email, atau pesan keluar ke klien maupun supplier tanpa tinjauan dan pengiriman langsung oleh Anda.
2. **Mentransfer uang, mencairkan gaji, atau membagi dividen**: AI tidak memiliki akses memindahkan uang rekening bank secara nyata, dan setiap usulan pencairan gaji final, pembayaran ke pihak baru, atau pembagian dividen selalu berhenti sebagai draf yang wajib disetujui pemilik.
3. **Menghapus data bisnis**: AI tidak pernah menghapus proyek, transaksi, catatan jurnal, atau data master. Koreksi pembukuan memakai **Jurnal Pembalik** dan setiap perbaikan data aman menyediakan tombol **Batalkan** (Undo).

## Fitur dan Akses yang Berada di Luar Cakupan Sistem

Selain pembatasan izin eksekusi, ada beberapa hal teknis dan privasi yang memang tidak didukung oleh asisten AI Froyek:

1. **Mengakses data organisasi lain**: Setiap perusahaan terisolasi ketat; asisten hanya membaca dan memproses data dari workspace organisasi yang sedang Anda buka dan sesuai peran akun Anda (pekerja lapangan tidak bisa meminta data kas rahasia perusahaan).
2. **Memantau CCTV atau kamera lapangan langsung**: Froyek tidak terhubung ke siaran kamera CCTV lokasi proyek; bukti visual lapangan dikirim melalui unggahan foto progres pekerjaan atau foto nota di aplikasi maupun Bot Telegram resmi.
3. **Menjalankan bot WhatsApp tidak resmi**: Otomatisasi laporan lapangan dan pengingat pagi di Froyek memakai **Bot Telegram** resmi melalui **Pengaturan > Koordinasi AI & Bot Telegram**, bukan WhatsApp tidak resmi. Untuk komunikasi WhatsApp ke klien atau CS, aplikasi membuka WhatsApp secara manual oleh pengguna.

## Prinsip Jawaban Jujur dan Cara AI Menolak dengan Sopan

Apabila pengguna meminta sesuatu di luar batas izin, tidak memiliki data pendukung, atau meminta fitur yang tidak tersedia, asisten AI mengikuti prinsip komunikasi jujur berikut:

1. **Sampaikan batasan secara langsung dan sopan**: Jelaskan dengan bahasa ringan mengapa AI tidak bisa melakukannya (misalnya karena aturan keamanan dana, perlindungan data antar-perusahaan, atau fitur memang tidak tersedia seperti pemantauan CCTV).
2. **Jangan mengarang angka atau fitur**: Jika data yang ditanyakan belum ada (misalnya absensi hari ini kosong atau laporan belum tercatat), AI menyatakan **"Belum ada data"** dan tidak mengisi angka perkiraan palsu.
3. **Tawarkan langkah alternatif yang aman**: Arahkan pengguna ke hal yang bisa langsung dibantu saat itu, misalnya menyusun draf pesan untuk Anda salin, membuka menu terkait, atau menghubungi Admin CS resmi di WhatsApp **082112345163**.
