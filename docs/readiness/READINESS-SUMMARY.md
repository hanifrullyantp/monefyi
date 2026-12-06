# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-06T18:15:00+07:00 (Agent-DOKUMEN — Fase F7 Produksi, Kejujuran UI, Seed/Verifikator SQL & CI Gate [MENUNGGU EKSEKUSI PEMILIK] (feat/rab-92-jujur): generate-supabase-seed.ts & SOURCES.md 64-hex sinkron (10 sumber, 552 IKK, 253 terbit + 15 draft), verify-rab-supabase-seed.sql + EKSEKUSI-SEED-PEMILIK.md siap (SEED-LIVE-VERIFIED.json belum ada -> 5 poin tertunda), flag isRabEnabled() default false & banner/ekspor/WA [PERINGATAN INDIKATIF RAB]+P10-P90 lulus (modul-rab-arena 34/34 303/303, apps/web 4/4 23/23, both builds OK), SCORE.json 66,54 -> 71,54/100 (plafon 85/100), 03-R4 tetap KRITIS (64/100))
- **Skor Keseluruhan Jujur:** **80 / 100** (skor mentah tertimbang sebelum pembatasan blocker: 80/100)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 8 modul · 16 relasi · 45 selesai · 13 belum selesai (**2 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 3 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 15% | **92/100** (raw 92) | `SIAP_PAKAI` | 7 ✅ / 0 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 20% | **64/100** (raw 64) | `SIAP_TERBATAS` | 9 ✅ / 2 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 16% | **92/100** (raw 92) | `SIAP_PAKAI` | 5 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 15% | **80/100** (raw 80) | `SIAP_PAKAI` | 3 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 10% | **74/100** (raw 82) | `SIAP_TERBATAS` | 4 ✅ / 1 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |
| 08 | **Agen Manajer Otonom** | 12% | **84/100** (raw 84) | `SIAP_PAKAI` | 12 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/08-agen-manajer-otonom.md) |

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
- **[TINGGI] 03 · Engine RAB & AHSP (03-R1-DB)**: Eksekusi Seed SQL Live Supabase & Verifikasi Pemilik (MENUNGGU EKSEKUSI PEMILIK) — _Pemilik menjalankan scripts/supabase-seed-rab-prices.sql (atau supabase db push) di Supabase live, memverifikasi gate_seed_live_passed = true lewat scripts/verify-rab-supabase-seed.sql, lalu membuat docs/audit/rab-92/SEED-LIVE-VERIFIED.json sesuai EKSEKUSI-SEED-PEMILIK.md_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Akurasi Held-Out Raw, Takeoff Struktur Uji & Kalibrasi Realisasi Lapangan Belum Terpenuhi (BELUM T1 — F6 MENUNGGU DATA USER) — _Tindak lanjuti PERMINTAAN-DATA-USER.md & EKSEKUSI-SEED-PEMILIK.md: kumpulkan >=5 realisasi proyek non-sintetik di >=1 daerah pada data/kalibrasi/realisasi-terverifikasi.json dan >=13 berkas RAB rumah tinggal (termasuk >90 m2 2 lantai independen), serta verifikasi seed live sebelum menutup 03-R4._
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens untuk push notifikasi native Android APK — _Tambahkan migrasi froyek_fcm_tokens & deploy Edge Function planner-push-notify ke Supabase produksi_
- **[TINGGI] 06 · Finance V2 & CFO (06-R1)**: Rekonsiliasi jurnal otomatis antara realisasi belanja proyek dan mutasi rekening Finance V2 — _Tambahkan parser mutasi bank + tes integrasi E2E arus kas proyek -> laporan laba rugi_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah audit log klien pasca-rollout 21196f0a — _Audit log penggunaan API pasca-rollout 21196f0a, lalu nonaktifkan legacy keys lewat Supabase Dashboard / Management API_
- **[TINGGI] 08 · Agen Manajer Otonom (08-R4)**: A11–A12 Keselamatan, Mode Bayangan & Pilot: Suite eval CI + LLM-as-judge, mode bayangan (>=30 keputusan, >=98% sepakat) untuk tangga otonomi per intent, & pilot 1–3 org nyata — _Jalankan Fase A11 (peninjau independen) lalu pilot Fase A12 setelah persetujuan pemilik_
