# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-20T13:29:58+07:00 (ML AI Code Agent — Developer Workspace, Penyelarasan Landing & Studio 3D Live (merge ke main))
- **Skor Keseluruhan Jujur:** **79 / 100** (skor sebelum cap global: 81/100 — Skor ekosistem dibatasi maks. 79/100 karena masih ada 2 blocker KRITIS terbuka (tidak boleh SIAP_PRODUKSI).)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 9 modul · 19 relasi · 77 selesai · 22 belum selesai (**2 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 10% | **77/100** (raw 77) | `SIAP_TERBATAS` | 4 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 13% | **91/100** (raw 91) | `SIAP_PAKAI` | 15 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 17% | **64/100** (raw 64) | `SIAP_TERBATAS` | 9 ✅ / 3 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 13% | **92/100** (raw 92) | `SIAP_PAKAI` | 5 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 12% | **80/100** (raw 80) | `SIAP_PAKAI` | 5 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 10% | **93/100** (raw 93) | `SIAP_PAKAI` | 5 ✅ / 3 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 8% | **74/100** (raw 82) | `SIAP_TERBATAS` | 5 ✅ / 1 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |
| 08 | **Agen Manajer Otonom** | 10% | **82/100** (raw 82) | `SIAP_TERBATAS` | 24 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/08-agen-manajer-otonom.md) |
| 09 | **Konten Admin & MCP** | 7% | **85/100** (raw 85) | `SIAP_TERBATAS` | 5 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/09-konten-admin-mcp.md) |

## Peta Hubungan Antar-Bagian (`relations[]`)

| Dari | Jenis | Ke | Label | Protokol / Mekanisme |
|---|---|---|---|---|
| `01-akuisisi-onboarding` | `flow` | `02-studio-3d-ai` | Brief & Proyek Baru | Workspace Tenant + Brief Klien -> HouseSceneV1 |
| `02-studio-3d-ai` | `sync_2way` | `03-engine-rab-ahsp` | HouseSceneV1 ⇄ RAB Live | postMessage + BroadcastChannel('froyek-3d-sync') (±180ms) |
| `02-studio-3d-ai` | `flow` | `04-estimator-penawaran` | 3D Launcher ⇄ Penawaran | Intero3DLaunchModal + Froyek3DStudioModal (#arch=) |
| `03-engine-rab-ahsp` | `flow` | `04-estimator-penawaran` | Buat Penawaran 1-Klik | host.onCreateQuotation -> rabProjectToEstimationDraft |
| `04-estimator-penawaran` | `flow` | `05-eksekusi-proyek-sdm` | Closing -> RAP Proyek | Status 'closing' -> Proyek Aktif + Modal RAP |
| `05-eksekusi-proyek-sdm` | `flow` | `06-keuangan-cfo` | Jurnal, Kas & Realisasi | Transaksi Proyek & Payroll -> Finance V2 Ledger |
| `06-keuangan-cfo` | `feedback` | `03-engine-rab-ahsp` | Kalibrasi Harga & Realisasi | ActualRecord -> calibration.ts & Pricelist Daerah |
| `07-fondasi-data-infrastruktur` | `foundation` | `03-engine-rab-ahsp` | Katalog AHSP & Harga | katalog.json (SE 47/2026) + /app/rab/ahsp-import |
| `07-fondasi-data-infrastruktur` | `foundation` | `04-estimator-penawaran` | Pricelist & Auth Tenant | DatabaseMaster + Supabase RLS |
| `07-fondasi-data-infrastruktur` | `foundation` | `05-eksekusi-proyek-sdm` | DB Proyek, Push & Offline | Supabase + IndexedDB Dexie + FCM |
| `07-fondasi-data-infrastruktur` | `foundation` | `06-keuangan-cfo` | Ledger Cloud & RLS | Supabase Financial RPCs + Audit Logs |
| `05-eksekusi-proyek-sdm` | `flow` | `08-agen-manajer-otonom` | Event Proyek, Progres & SDM | Trigger DB -> planner_agent_events + Telegram lapangan |
| `06-keuangan-cfo` | `flow` | `08-agen-manajer-otonom` | Event Kas, RAP & Piutang | Trigger DB -> planner_agent_events + financeEntryEngine |
| `08-agen-manajer-otonom` | `feedback` | `05-eksekusi-proyek-sdm` | Update Lapangan & Tugas SDM | prepare_progress_update / daily_assignments -> Projects & HR |
| `08-agen-manajer-otonom` | `feedback` | `06-keuangan-cfo` | Draft Jurnal, Tagihan & Audit | prepare_entry / commit_entry + collection_drafts |
| `07-fondasi-data-infrastruktur` | `foundation` | `08-agen-manajer-otonom` | RLS, AI Proxy, Edge & Cron | Supabase RLS + planner-ai-proxy + planner-agent-run + pg_cron |
| `06-keuangan-cfo` | `flow` | `05-eksekusi-proyek-sdm` | Termin, Biaya & Project dari Keuangan Bisnis | createProjectIncome / createCostRealization (RPC atomik + item RAP) / createProject |
| `07-fondasi-data-infrastruktur` | `foundation` | `09-konten-admin-mcp` | RLS Super Admin, Vault & Cron | is_super_admin() + admin_content_* + Vault AES-256-GCM + /api/cron/content-tick |
| `09-konten-admin-mcp` | `flow` | `01-akuisisi-onboarding` | Traffic Organik Multi-Platform -> froyek.com | TikTok + YT Shorts + IG Reels + FB Reels -> Landing & CRM Leads |

## Blocker Kritis & Tinggi Terbuka Saat Ini

- **[TINGGI] 01 · Akuisisi & Onboarding (01-R1)**: OwnerWizard langkah 2 & 3 masih berupa placeholder tanpa form input langsung — _Tambahkan form cepat proyek pertama & undang tim pada apps/web/src/pages/onboarding/OwnerWizard.tsx_
- **[TINGGI] 03 · Engine RAB & AHSP (03-R5-UPLOAD)**: Aktivasi Produksi Upload RAB & Korpus Berpersetujuan (MENUNGGU TINJAUAN HUKUM U8 & DATA NYATA) — _Selesaikan tinjauan hukum UU PDP atas draf naskah legal dan kumpulkan/moderasi >=5 proyek realisasi nyata sebelum membuka isRabEnabled()_
- **[TINGGI] 03 · Engine RAB & AHSP (03-R1-DB)**: Eksekusi Seed SQL Live Supabase & Verifikasi Pemilik (MENUNGGU EKSEKUSI PEMILIK) — _Pemilik menjalankan scripts/supabase-seed-rab-prices.sql (atau supabase db push) di Supabase live, memverifikasi gate_seed_live_passed = true lewat scripts/verify-rab-supabase-seed.sql, lalu membuat docs/audit/rab-92/SEED-LIVE-VERIFIED.json sesuai EKSEKUSI-SEED-PEMILIK.md_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Akurasi Held-Out Raw, Takeoff Struktur Uji & Kalibrasi Realisasi Lapangan Belum Terpenuhi (BELUM T1 — F6 MENUNGGU DATA USER) — _Tindak lanjuti PERMINTAAN-DATA-USER.md & EKSEKUSI-SEED-PEMILIK.md: kumpulkan >=5 realisasi proyek non-sintetik di >=1 daerah pada data/kalibrasi/realisasi-terverifikasi.json dan >=13 berkas RAB rumah tinggal (termasuk >90 m2 2 lantai independen), serta verifikasi seed live sebelum menutup 03-R4._
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens untuk push notifikasi native Android APK — _Tambahkan migrasi froyek_fcm_tokens & deploy Edge Function planner-push-notify ke Supabase produksi_
- **[TINGGI] 06 · Finance V2 & CFO (06-R5)**: Audit akurasi keuangan: verifikasi pasca-deploy & E2E UI perbaikan pengakuan pendapatan, neraca, pajak, dividen, dan data demo — _Setelah deploy Vercel dari main aktif dan migrasi RLS terpasang, verifikasi UI di lebar ponsel/desktop (termasuk sesi terautentikasi yang sebelumnya gagal memuat), lalu uji alur nyata pengakuan pendapatan akrual (DP + piutang) dan ekspor laporan sebelum memindahkan item ini ke doneItems_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah audit log klien pasca-rollout 21196f0a — _Audit log penggunaan API pasca-rollout 21196f0a, lalu nonaktifkan legacy keys lewat Supabase Dashboard / Management API_
- **[TINGGI] 08 · Agen Manajer Otonom (08-R6)**: Uji Inferensi Live 5 Model OpenRouter :free & Eksekusi Rencana Sesi Pemilik Terautentikasi di Intero — _Pemilik login di froyek.com/app?tab=home&view=chat atau /app/uji-agen lalu memicu chat/uji 5 model & peninjauan rencana pada Intero_
- **[TINGGI] 09 · Konten Admin & MCP (09-R1)**: Deploy apps/landing ke produksi froyek.com & pasang CONTENT_VAULT_SECRET di Vercel — _Gabungkan ke main / jalankan CI planner-lp2-deploy.yml dan pastikan CONTENT_VAULT_SECRET terpasang di Vercel_
