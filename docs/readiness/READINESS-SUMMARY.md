# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-07T14:15:00+07:00 (Agent-DOKUMEN — Fase U7 Dokumentasi Akhir, Legal Disclaimer U8 & Sinkronisasi Readiness (feat/rab-upload-korpus): docs/audit/rab-upload/LAPORAN.md, PROGRESS.md, CHANGELOG.md & 6 dokumen kontekstual sinkron; SCORE.json tetap 76,54/100 (plafon 85/100, gerbang realisasi-lapangan 10 poin terbuka), migrasi 20261207120000 belum deploy Cloud, draf UU PDP WAJIB DITINJAU PIHAK HUKUM sebelum rilis, isRabEnabled() false, 03-R4 tetap KRITIS (Modul 03 64/100 SIAP_TERBATAS) + Orchestrator Fase C (2026-12-07): Unifikasi Kantor AI di Dashboard, Default Light Mode AA, Playwright C5 & Audit C8 PASS)
- **Skor Keseluruhan Jujur:** **79 / 100** (skor mentah tertimbang sebelum pembatasan blocker: 80/100)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 8 modul · 16 relasi · 53 selesai · 16 belum selesai (**2 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 3 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 15% | **92/100** (raw 92) | `SIAP_PAKAI` | 7 ✅ / 0 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 20% | **64/100** (raw 64) | `SIAP_TERBATAS` | 9 ✅ / 3 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 16% | **92/100** (raw 92) | `SIAP_PAKAI` | 5 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 15% | **80/100** (raw 80) | `SIAP_PAKAI` | 3 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 10% | **74/100** (raw 82) | `SIAP_TERBATAS` | 5 ✅ / 1 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |
| 08 | **Agen Manajer Otonom** | 12% | **79/100** (raw 79) | `SIAP_TERBATAS` | 19 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/08-agen-manajer-otonom.md) |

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

## Blocker Kritis & Tinggi Terbuka Saat Ini

- **[TINGGI] 01 · Akuisisi & Onboarding (01-R1)**: OwnerWizard langkah 2 & 3 masih berupa placeholder tanpa form input langsung — _Tambahkan form cepat proyek pertama & undang tim pada apps/web/src/pages/onboarding/OwnerWizard.tsx_
- **[TINGGI] 03 · Engine RAB & AHSP (03-R5-UPLOAD)**: Aktivasi Produksi Upload RAB & Korpus Berpersetujuan (MENUNGGU TINJAUAN HUKUM U8 & DEPLOY MIGRASI CLOUD) — _Selesaikan tinjauan hukum UU PDP atas draf naskah legal, eksekusi migrasi 20261207120000 di Supabase Cloud + verifikasi read-only scripts/verify-rab-upload-schema.sql (gate_u0_schema_passed = true), serta kumpulkan >=5 proyek realisasi nyata sebelum membuka isRabEnabled()_
- **[TINGGI] 03 · Engine RAB & AHSP (03-R1-DB)**: Eksekusi Seed SQL Live Supabase & Verifikasi Pemilik (MENUNGGU EKSEKUSI PEMILIK) — _Pemilik menjalankan scripts/supabase-seed-rab-prices.sql (atau supabase db push) di Supabase live, memverifikasi gate_seed_live_passed = true lewat scripts/verify-rab-supabase-seed.sql, lalu membuat docs/audit/rab-92/SEED-LIVE-VERIFIED.json sesuai EKSEKUSI-SEED-PEMILIK.md_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Akurasi Held-Out Raw, Takeoff Struktur Uji & Kalibrasi Realisasi Lapangan Belum Terpenuhi (BELUM T1 — F6 MENUNGGU DATA USER) — _Tindak lanjuti PERMINTAAN-DATA-USER.md & EKSEKUSI-SEED-PEMILIK.md: kumpulkan >=5 realisasi proyek non-sintetik di >=1 daerah pada data/kalibrasi/realisasi-terverifikasi.json dan >=13 berkas RAB rumah tinggal (termasuk >90 m2 2 lantai independen), serta verifikasi seed live sebelum menutup 03-R4._
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens untuk push notifikasi native Android APK — _Tambahkan migrasi froyek_fcm_tokens & deploy Edge Function planner-push-notify ke Supabase produksi_
- **[TINGGI] 06 · Finance V2 & CFO (06-R1)**: Rekonsiliasi jurnal otomatis antara realisasi belanja proyek dan mutasi rekening Finance V2 — _Tambahkan parser mutasi bank + tes integrasi E2E arus kas proyek -> laporan laba rugi_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah audit log klien pasca-rollout 21196f0a — _Audit log penggunaan API pasca-rollout 21196f0a, lalu nonaktifkan legacy keys lewat Supabase Dashboard / Management API_
- **[TINGGI] 08 · Agen Manajer Otonom (08-R6)**: Pengisian Kunci OpenRouter Pemilik & Uji Inferensi Live 5 Model :free + Sesi Intero — _Pemilik mengisi kunci OpenRouter terenkripsi melalui /app?tab=home&view=model lalu menjalankan uji langsung di Chat AI & /app/uji-agen_
