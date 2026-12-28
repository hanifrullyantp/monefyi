# Panduan Pusat Konten Multi-Platform, Google Drive & MCP Froyek

Halaman Admin tersedia di: **`froyek.com/admin/konten-sosmed`** (Menu Sidebar: **Konten**).  
Halaman CMS Landing Page di `/admin/konten` (**Landing Froyek**) tetap utuh dan terpisah.

## 0. Scheduler Content Hub
`/api/cron/content-tick` menerima `Authorization: Bearer ...` dari `CONTENT_CRON_SECRET`.
`CONTENT_CRON_SECRET` adalah secret khusus route ini dan wajib berupa nilai acak minimal 32 karakter.
`CRON_SECRET` lama tetap dipertahankan untuk native Vercel Cron dan menjadi fallback kompatibilitas pada route ini.
Secret khusus Content Hub tidak dipakai oleh endpoint lain. Jika secret tidak tersedia atau bearer salah, route menolak permintaan dengan `401`.

Untuk dispatcher Supabase, simpan nilai yang sama di Vault dengan nama `froyek_content_cron_secret` lalu jalankan `scripts/setup-content-autopilot-cron.sql` setelah deployment aktif. SQL tersebut hanya membuat atau memperbarui job `froyek-content-tick` setiap 10 menit dan tidak menyentuh job lain.

## 1. Setup Google Drive Service Account (0 Token AI)
1. Buat **Service Account** di Google Cloud Console dan aktifkan **Google Drive API**.
2. Unduh file kunci `.json` Service Account tersebut.
3. Buat folder Google Drive `Froyek_Content_Hub_2026` lalu klik **Bagikan (Share)** ke email `client_email` Service Account sebagai **Editor**.
4. Salin **Folder ID** dari URL Google Drive (`https://drive.google.com/drive/folders/<FOLDER_ID>`), atau langsung salin URL lengkapnya (Froyek mengekstrak ID otomatis).
5. Buka `/admin/konten-sosmed`:
   - Di tab **3. Akun & Otomasi -> Server Vault**, unggah atau tempel file `.json` Service Account dan klik **Simpan ke Server Vault** (dienkripsi AES-256-GCM di tabel `admin_content_vault`).
   - Di tab **2. Studio & Drive -> Atur Folder ID**, tempel Folder ID **atau URL folder lengkap** (`https://drive.google.com/drive/folders/<FOLDER_ID>`) lalu klik **Simpan Folder** -> **Sync Drive**.
   - 5 sub-folder baku (`01_INBOX_RAW`, `02_READY_VALIDATED`, `03_SCHEDULED_QUEUE`, `04_PUBLISHED_ARCHIVE`, `05_NEEDS_FIX`) akan dibuat otomatis jika folder belum punya `01_INBOX_RAW`.

### Folder Video Final Langsung (Siap Upload Tanpa Sidecar)
Untuk folder yang sudah berisi video final `.mp4` (mis. folder `froyek - 150 Video Final V6.4 (@vitoraffy)`):
1. Klik kanan folder di Google Drive -> **Bagikan** ke email Service Account (cukup **Viewer**, karena Froyek tidak memindahkan/mengubah file di folder ini).
2. Buka `/admin/konten-sosmed` -> tab **2. Studio & Drive** -> blok **Atur Folder ID** -> kolom **Cari folder di Google Drive**, ketik nama folder (mis. `froyek - 150 Video Final`) -> **Cari Folder**.
3. Klik **Pakai & Sync** pada folder yang benar. Semua file `.mp4` (termasuk di subfolder, hingga 4 level) otomatis masuk database dengan status **`ready` (siap upload)** dan metadata lengkap: judul, angle Froyek 7 (bergilir), hook, caption 4 platform (TikTok/YouTube/Instagram/Facebook) berisi hook–isi–CTA–hashtag, headline cover, kartu UI, 3 beat teks, nomor gelombang (dari nama subfolder `Gelombang NN` atau urutan 15 video/gelombang), serta **slot jam terbaik** (`preferred_slot_wib`: 07:30 / 11:30 / 15:30 / 18:30 / 20:30 WIB bergilir). Sinkron ulang tidak menimpa item yang sudah ada, dan **Isi Otomatis** di tab Jadwal akan menempatkan tiap video di slot jam terbaiknya sesuai urutan gelombang.
4. Bila folder memiliki subfolder `01_INBOX_RAW`, Froyek tetap memakai alur hub sidecar `.froyek.json` seperti sebelumnya.

## 2. Login Akun 4 Platform (OAuth2, Token Manual, atau Playwright Studio)
Di tab **3. Akun & Otomasi**:
- **OAuth2 Resmi:** Isi Client ID / Client Secret platform di **Server Vault** dengan Redirect URI:
  - TikTok: `https://froyek.com/api/admin/content/oauth/tiktok/callback`
  - YouTube: `https://froyek.com/api/admin/content/oauth/youtube/callback`
  - Instagram: `https://froyek.com/api/admin/content/oauth/instagram/callback`
  - Facebook: `https://froyek.com/api/admin/content/oauth/facebook/callback`
  Lalu klik **Hubungkan OAuth** pada kartu platform.
- **Token Manual:** Gunakan tombol **Token** untuk menempel Access Token / Refresh Token langsung (diverifikasi ke API platform).
- **Playwright Browser Studio:** Ubah Mode Upload akun menjadi `Playwright Studio` dan jalankan worker MCP untuk login QR tanpa menunggu review Developer App.

## 3. Menjalankan MCP Server & Worker Daemon (Lokal / VPS Contabo)
```bash
cd mcp/froyek-content-mcp
npm install
npx playwright install chromium

# Mode MCP stdio untuk AI Client:
npm start

# Mode Worker Daemon (heartbeat, QR session & eksekusi antrean studio_session):
MCP_WORKER_TOKEN="<samakan_dengan_vault>" npm run worker
```
