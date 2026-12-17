# Audit Forensik & Remediasi Pusat Konten Admin (`/admin/konten-sosmed`)

**Tanggal:** 14 Desember 2026  
**Status Sebelum Remediasi:** `18 / 100` (`BELUM_LAYAK` — UI mock `useState` murni tanpa backend, 7 tabel Supabase 0 baris, bug SQL `sa.user_id`).  
**Status Pasca-Remediasi (Lokal & DB Cloud Terverifikasi):** **`85 / 100` (`SIAP_TERBATAS`)** menunggu deploy ke `froyek.com` (`09-R1`) dan pengisian kredensial produksi di Server Vault (`09-R2`).

## Ringkasan Perbaikan
1. **Database & Keamanan (`zzwqfmdyncxbolestkqp`):**
   - Memperbaiki [20261213130000_k_admin_content_mcp_hub.sql](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/migrations/20261213130000_k_admin_content_mcp_hub.sql) agar menggunakan `public.is_super_admin()`.
   - Menerapkan migrasi aditif [20261214070000_k2_admin_content_vault_settings_and_rpcs.sql](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/migrations/20261214070000_k2_admin_content_vault_settings_and_rpcs.sql) (`admin_content_settings`, `admin_content_vault`, kolom sinkron Drive di `admin_content_items`, hardening `SET search_path = public` pada `is_super_admin()`, serta 5 RPC berpenjaga Super Admin).
   - Verifikasi Supabase Advisor Security: `0 ERROR` dan `0` lint pada `is_super_admin`.

2. **Backend Deterministik & Integrasi Nyata (`apps/landing/src/lib/content-hub/` + `/api/admin/content/*`):**
   - **Vault Enkripsi AES-256-GCM (`vaultCrypto.ts`):** Menyimpan Service Account JSON, YouTube/TikTok/Meta Client Secrets, Apify Token, dan MCP Worker Token terenkripsi di server; hanya mengirim masked hint ke UI.
   - **Google Drive API v3 (`googleDriveClient.ts`):** Autentikasi JWT `RS256` murni via `node:crypto` + `fetch`, pembuatan otomatis 5 folder baku (`01_INBOX_RAW` s.d. `05_NEEDS_FIX`), validasi `.mp4` + `.froyek.json` + guardrail anti-overclaim, karantina ke `05_NEEDS_FIX` beserta `.error.txt`, serta proxy streaming `<video>` dengan dukungan `Range`.
   - **Login Akun & Auto-Upload (`socialPlatforms.ts`):** OAuth2 start/callback + token refresh (YouTube, TikTok PKCE, Meta IG/FB), verifikasi token manual, scheduler 5-slot WIB ber-SHA-256 idempotensi, eksekutor upload 4 platform + TikTok inbox fallback, penghormatan *Kill Switch* `queue_paused`, dan cron `/api/cron/content-tick`.

3. **MCP & Playwright Worker (`mcp/froyek-content-mcp/`):**
   - Melengkapi seluruh 6 tool kanonik + 3 alias + `content_studio_login_qr`, serta mode `--daemon` untuk heartbeat dan eksekusi sesi Playwright Studio.

4. **UI Ringkas & Cepat (`/admin/konten-sosmed`):**
   - Menghapus 100% angka dummy & `setTimeout` palsu; menyederhanakan ke 4 tab dengan *conditional lazy mount* (`Jadwal & Antrean`, `Studio & Drive`, `Akun & Otomasi`, `Riset & Analitik`), kalender dinamis lintas bulan, dan pemutar `<video>` stream Drive nyata.

