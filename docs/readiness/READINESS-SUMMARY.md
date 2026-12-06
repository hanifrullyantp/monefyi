# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-06T16:30:00+07:00 (Orchestrator Agen Froyek — Fase A0 Baseline (feat/agent-a0))
- **Skor Keseluruhan Jujur:** **71 / 100** (skor mentah tertimbang sebelum pembatasan blocker: 76/100)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 8 modul · 16 relasi · 33 selesai · 15 belum selesai (**6 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 3 ✅ / 4 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 15% | **92/100** (raw 92) | `SIAP_PAKAI` | 7 ✅ / 0 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 20% | **52/100** (raw 80) | `INDIKATIF_BETA` | 8 ✅ / 2 ⚠️ (2 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 16% | **88/100** (raw 88) | `SIAP_PAKAI` | 4 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 15% | **80/100** (raw 80) | `SIAP_PAKAI` | 3 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 10% | **74/100** (raw 82) | `SIAP_TERBATAS` | 4 ✅ / 1 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |
| 08 | **Agen Manajer Otonom** | 12% | **25/100** (raw 25) | `BELUM_LAYAK` | 2 ✅ / 4 ⚠️ (3 KRITIS) | [Doc](../../docs/readiness/modules/08-agen-manajer-otonom.md) |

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
- **[KRITIS] 03 · Engine RAB & AHSP (03-R1)**: A-01 & A-02: Riset Harga Nasional (HSD Daerah) & Integrasi IKK BPS Resmi — _Unduh manual BPS IKK 2025 + IHPB lalu tinjau & terbitkan referensi SSH daerah (termasuk Pontianak & Banjarmasin) dari Admin Harga_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Fase C & G: Kumpulkan Korpus >=15 RAB Nyata (>90 m2) & Kalibrasi Realisasi Proyek — _Tambahkan proyek nyata >90 m2 & data realisasi proyek per daerah/pengguna lalu jalankan ulang backtest & kalibrasi_
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens untuk push notifikasi native Android APK — _Tambahkan migrasi froyek_fcm_tokens & deploy Edge Function planner-push-notify ke Supabase produksi_
- **[TINGGI] 06 · Finance V2 & CFO (06-R1)**: Rekonsiliasi jurnal otomatis antara realisasi belanja proyek dan mutasi rekening Finance V2 — _Tambahkan parser mutasi bank + tes integrasi E2E arus kas proyek -> laporan laba rugi_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah audit log klien pasca-rollout 21196f0a — _Audit log penggunaan API pasca-rollout 21196f0a, lalu nonaktifkan legacy keys lewat Supabase Dashboard / Management API_
- **[KRITIS] 08 · Agen Manajer Otonom (08-R1)**: A1 Fondasi: Perbaiki 4 bug planner-agent-run, satukan & perbaiki decideActionStatus (plafon nominal, daily_cap_rupiah, daftar tidak-pernah-otonom), daftarkan prepare/commit_progress_update, hentikan laporan pagi statis 775 baris, & tutup 6 tabel non-RLS — _Jalankan Fase A1 dengan peninjau independen setelah konfirmasi pemilik atas laporan statis & RLS 6 tabel presentasi_
- **[KRITIS] 08 · Agen Manajer Otonom (08-R2)**: A2–A3 Kernel & Profil: Bangun AgentSpec, loop eksekusi SOP nyata, router bertingkat, blackboard (planner_agent_tasks/events/messages/inbox), & wizard profil perusahaan 20% — _Jalankan Fase A2 & A3 hingga 3 SOP lulus E2E di org uji dengan kill switch & kuota terverifikasi_
- **[KRITIS] 08 · Agen Manajer Otonom (08-R3)**: A4–A10 Tim Spesialis, Manajer & Dashboard: Bangun 5 spesialis (08b Proyek, 08c Keuangan, 08d SDM geofence, 08e Purchasing, 08f CS bukti-terikat), Manajer (antrean <=5 keputusan & brief nyata), dan Dashboard Kantor Agen 3D/2D data riil — _Eksekusi berurutan Fase A4–A10 beserta gerbang SQL/E2E Playwright masing-masing_
- **[TINGGI] 08 · Agen Manajer Otonom (08-R4)**: A11–A12 Keselamatan, Mode Bayangan & Pilot: Suite eval CI + LLM-as-judge, mode bayangan (>=30 keputusan, >=98% sepakat) untuk tangga otonomi per intent, & pilot 1–3 org nyata — _Jalankan Fase A11 (peninjau independen) lalu pilot Fase A12 setelah persetujuan pemilik_
