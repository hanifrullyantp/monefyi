# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-02T07:53:00+07:00 (RAB Engine Akurasi — Fase E (C-01..C-04, D-01..D-03))
- **Skor Keseluruhan Jujur:** **71 / 100** (skor mentah tertimbang sebelum pembatasan blocker: 76/100)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 7 modul · 11 relasi · 21 selesai · 16 belum selesai (**6 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 3 ✅ / 3 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 15% | **86/100** (raw 86) | `SIAP_PAKAI` | 4 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 20% | **52/100** (raw 65) | `INDIKATIF_BETA` | 5 ✅ / 3 ⚠️ (3 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 16% | **82/100** (raw 82) | `SIAP_PAKAI` | 3 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 15% | **74/100** (raw 75) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 10% | **52/100** (raw 70) | `INDIKATIF_BETA` | 2 ✅ / 3 ⚠️ (2 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |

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

## Blocker Kritis & Tinggi Terbuka Saat Ini

- **[TINGGI] 01 · Akuisisi & Onboarding (01-R1)**: OwnerWizard langkah 2 & 3 masih berupa placeholder tanpa form input langsung — _Tambahkan form cepat proyek pertama & undang tim pada apps/web/src/pages/onboarding/OwnerWizard.tsx_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R1)**: A-01 & A-02: Riset Harga Nasional (HSD Daerah) & Integrasi IKK BPS Resmi — _Selesaikan Fase B lanjutan: unduh BPS IKK & IHPB, terapkan migrasi SQL live, dan terbitkan referensi SSH daerah_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R3)**: E-01 & E-02: Struktur Komersial SE 47, Profil Komersial, & Penghapusan Hitung Ganda Biaya (1,39x) — _Jalankan Fase F: selaraskan DEFAULT_RAP_CONFIG & basis markup (direct vs rap) sesuai SE 47 hlm. 5137 / 6441 serta sediakan profil HPS Pemerintah / Kontraktor / Borongan_
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Fase C & G: Kumpulkan Korpus >=15 RAB Nyata & Jalankan Backtest + Kalibrasi Aktual — _Jalankan kalibrasi per paket/daerah/pengguna & backtest akhir di Fase G_
- **[KRITIS] 05 · Proyek & SDM Lapangan (05-R1)**: Migrasi SQL work_item CPM/assignee & planner_audit_logs belum dijalankan di Supabase produksi — _Review & eksekusi migrasi SQL lokal (20261116120000 & 20261121120000) pada staging/produksi dengan persetujuan owner_
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens & perbaiki error TS Build Android APK di main — _Deploy draft FCM & bersihkan error TypeScript implicit any di workflow APK main_
- **[TINGGI] 06 · Finance V2 & CFO (06-R1)**: Rekonsiliasi jurnal otomatis antara realisasi belanja proyek dan mutasi rekening Finance V2 — _Tambahkan parser mutasi bank + tes integrasi E2E arus kas proyek -> laporan laba rugi_
- **[KRITIS] 07 · Database, RLS & Infra (07-R1)**: Deploy migrasi SQL 20261121130000_phase6_rls_and_secrets_hardening.sql & Edge Function planner-ai-proxy ke produksi — _Uji di staging Supabase lalu push migrasi Fase 6, deploy planner-ai-proxy, & set VITE_AI_PROXY_ENABLED=true_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah validasi seluruh klien — _Audit log penggunaan API lalu nonaktifkan legacy keys lewat Management API_
- **[TINGGI] 07 · Database, RLS & Infra (07-R3)**: Perbaiki 1 tes gagal bawaan g10ChannelsAndProactiveSim.test.ts & merge sisa branch ke main — _Perbaiki tes g10, selesaikan PR review bertahap, & merge ke main_
