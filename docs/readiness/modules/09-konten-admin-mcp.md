# 09 · Pusat Konten Admin, Google Drive & Otomasi MCP

- **Route / Permukaan:** `froyek.com/admin/konten-sosmed` · `/api/admin/content/*` · `/api/cron/content-tick` · `mcp/froyek-content-mcp`
- **Lokasi Kode:** `apps/landing/src/components/admin/content-hub/`, `apps/landing/src/lib/content-hub/`, `apps/landing/src/app/api/admin/content/`, `mcp/froyek-content-mcp/`
- **Bobot Ekosistem:** `7%`
- **Skor Terkini:** **85 / 100** (`SIAP_TERBATAS` sesuai aturan Anti-Penggelembungan Nilai menunggu deploy ke `froyek.com` & pengisian kredensial produksi di Vault) · Target: `92 / 100`
- **Sumber Bukti:** `docs/audit/AUDIT-KONTEN-ADMIN-2026-12-14.md` · `docs/content/PANDUAN-MCP-KONTEN-ADMIN.md` · `apps/landing/src/lib/content-hub/__tests__/contentHub.test.ts`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 86 |
| Akurasi Data | 90 |
| Kelengkapan Fitur | 88 |
| Keamanan & Deploy | 70 |
| Pengujian Otomatis | 88 |

## Sudah Selesai & Terbukti
- **`09-D1` Perbaikan migrasi SQL K + Migrasi K2 Vault & Pengaturan Global terpasang di Supabase Cloud (`zzwqfmdyncxbolestkqp`):** Menghapus bug referensi kolom `sa.user_id` di `20261213130000`, mengeraskan `public.is_super_admin()` (`SET search_path = public`), menambah `admin_content_settings`, `admin_content_vault`, kolom sinkron Drive pada `admin_content_items`, serta 5 RPC `SECURITY DEFINER` berpenjaga Super Admin (`get_advisors` security = `0 ERROR`, `anon` privilege = `false`).
- **`09-D2` Engine Deterministik Google Drive v3, Server Vault AES-256-GCM & Signed Stream:** `googleDriveClient.ts` membuat JWT RS256 Service Account tanpa dependensi berat, auto-membuat 5 folder baku (`01_INBOX_RAW`..`05_NEEDS_FIX`), validasi `.mp4` + `.froyek.json` + guardrail anti-overclaim, karantina + `.error.txt`, serta proxy video `Range` streaming untuk preview Studio dan URL ber-HMAC untuk Instagram Reels.
- **`09-D3` OAuth2, Token Refresh, Auto-Upload 4 Platform, Kill Switch & Cron:** Route API `/api/admin/content/*` (state, settings, drive/sync, drive/stream, oauth start/callback YT/TT/IG/FB, accounts, items, schedule, research, analytics/sync, mcp-exec, worker) dan `/api/cron/content-tick` (menghormati `queue_paused` & SHA-256 idempotensi).
- **`09-D4` Upgrade `@froyek/content-mcp` v1.1.0 & Playwright Studio:** 6 tool kanonik + 3 alias, `--daemon` heartbeat/worker, dan Playwright QR capture/upload (`tsc --noEmit` & `4/4` tes lulus).
- **`09-D5` Redesign UI `/admin/konten-sosmed` Bebas Data Dummy:** 4 tab bersih (`Jadwal & Antrean`, `Studio & Drive`, `Akun & Otomasi`, `Riset & Analitik`) terhubung penuh ke Supabase tanpa mock state, kalender dinamis lintas bulan, player video `<video>` nyata, dan tes unit/integrasi `contentHub.test.ts` + `next build` lulus.

## Belum Selesai / Blocker Terbuka
- **`09-R1` [TINGGI] Deploy `apps/landing` ke produksi `froyek.com` & set `CONTENT_VAULT_SECRET` di Vercel:** Kode backend, Vault, dan UI baru masih di workspace/branch lokal dan belum di-deploy ke Vercel produksi `froyek.com`.
- **`09-R2` [SEDANG] Pengisian kredensial produksi Google Drive Service Account JSON & OAuth App (YouTube/TikTok/Meta) oleh Pemilik:** Setelah deploy aktif, pemilik perlu mengunggah JSON Service Account & Client ID/Secret platform di `/admin/konten-sosmed` tab **3. Akun & Otomasi** lalu menjalankan uji upload live pertama.

