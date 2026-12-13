# Panduan Pusat Konten Multi-Platform, Google Drive & MCP Froyek

Halaman Admin tersedia di: **`froyek.com/admin/konten-sosmed`** (Menu Sidebar: **Konten**).
Halaman CMS Landing Page lama di `/admin/konten` (**Landing Froyek**) tetap utuh dan tidak tersentuh.

## 1. Koneksi Google Drive (5 Menit, 0 Token AI)
1. Buat **Service Account** di Google Cloud Console dan aktifkan **Google Drive API**.
2. Buat folder Google Drive `Froyek_Content_Hub_2026` dengan 5 sub-folder baku:
   - `/01_INBOX_RAW/`
   - `/02_READY_VALIDATED/`
   - `/03_SCHEDULED_QUEUE/`
   - `/04_PUBLISHED_ARCHIVE/`
   - `/05_NEEDS_FIX/`
3. Klik **Share** pada folder `Froyek_Content_Hub_2026` ke email Service Account sebagai **Editor**.
4. Gunakan tab **2. Google Drive & Format AI** di `/admin/konten-sosmed` untuk menyalin prompt AI pembuat file `.froyek.json`.

## 2. Menjalankan MCP Server di Lokal / VPS Contabo
```bash
cd mcp/froyek-content-mcp
npm install
npx playwright install chromium
npm start
```
