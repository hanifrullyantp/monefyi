# Panduan Pusat Konten Multi-Platform, Google Drive & MCP Froyek

Halaman Admin tersedia di: **`froyek.com/admin/konten-sosmed`** (Menu Sidebar: **Konten**).  
Halaman CMS Landing Page di `/admin/konten` (**Landing Froyek**) tetap utuh dan terpisah.

## 1. Setup Google Drive Service Account (0 Token AI)
1. Buat **Service Account** di Google Cloud Console dan aktifkan **Google Drive API**.
2. Unduh file kunci `.json` Service Account tersebut.
3. Buat folder Google Drive `Froyek_Content_Hub_2026` lalu klik **Bagikan (Share)** ke email `client_email` Service Account sebagai **Editor**.
4. Salin **Folder ID** dari URL Google Drive (`https://drive.google.com/drive/folders/<FOLDER_ID>`).
5. Buka `/admin/konten-sosmed`:
   - Di tab **3. Akun & Otomasi -> Server Vault**, unggah atau tempel file `.json` Service Account dan klik **Simpan ke Server Vault** (dienkripsi AES-256-GCM di tabel `admin_content_vault`).
   - Di tab **2. Studio & Drive -> Atur Folder ID**, isi Folder ID lalu klik **Simpan Folder** -> **Sync Drive**.
   - 5 sub-folder baku (`01_INBOX_RAW`, `02_READY_VALIDATED`, `03_SCHEDULED_QUEUE`, `04_PUBLISHED_ARCHIVE`, `05_NEEDS_FIX`) akan dibuat otomatis jika belum ada.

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
