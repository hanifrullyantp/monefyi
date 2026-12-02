# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs) dari [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** 2026-12-02T18:35:00+07:00 (Orkestrator Stabilisasi Produksi (Hardening Supabase RLS/RPC `0 ERROR`, Disk I/O Sync, & Perbaikan CI/Test `g10`))
- **Skor Keseluruhan Jujur:** **75 / 100** (skor mentah tertimbang sebelum pembatasan blocker: 80/100)
- **Verdict:** **BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh**
- **Statistik:** 7 modul · 11 relasi · 28 selesai · 12 belum selesai (**3 blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
| 01 | **Akuisisi & Onboarding** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 3 ✅ / 3 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/01-akuisisi-onboarding.md) |
| 02 | **Studio 3D & AI** | 15% | **90/100** (raw 90) | `SIAP_PAKAI` | 6 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/02-studio-3d-ai.md) |
| 03 | **Engine RAB & AHSP** | 20% | **52/100** (raw 71) | `INDIKATIF_BETA` | 7 ✅ / 2 ⚠️ (2 KRITIS) | [Doc](../../docs/readiness/modules/03-engine-rab-ahsp.md) |
| 04 | **Estimator & Sales** | 16% | **82/100** (raw 82) | `SIAP_PAKAI` | 3 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/04-estimator-penawaran.md) |
| 05 | **Proyek & SDM Lapangan** | 15% | **80/100** (raw 80) | `SIAP_PAKAI` | 3 ✅ / 1 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| 06 | **Finance V2 & CFO** | 12% | **77/100** (raw 77) | `SIAP_TERBATAS` | 2 ✅ / 2 ⚠️ (0 KRITIS) | [Doc](../../docs/readiness/modules/06-keuangan-cfo.md) |
| 07 | **Database, RLS & Infra** | 10% | **74/100** (raw 82) | `SIAP_TERBATAS` | 4 ✅ / 1 ⚠️ (1 KRITIS) | [Doc](../../docs/readiness/modules/07-fondasi-data-infrastruktur.md) |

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
- **[KRITIS] 03 · Engine RAB & AHSP (03-R4)**: Fase C & G: Kumpulkan Korpus >=15 RAB Nyata (>90 m2) & Kalibrasi Realisasi Proyek — _Tambahkan proyek nyata >90 m2 & data realisasi proyek per daerah/pengguna lalu jalankan ulang backtest & kalibrasi_
- **[TINGGI] 05 · Proyek & SDM Lapangan (05-R2)**: Deploy Edge Function planner-push-notify + tabel froyek_fcm_tokens untuk push notifikasi native Android APK — _Tambahkan migrasi froyek_fcm_tokens & deploy Edge Function planner-push-notify ke Supabase produksi_
- **[TINGGI] 06 · Finance V2 & CFO (06-R1)**: Rekonsiliasi jurnal otomatis antara realisasi belanja proyek dan mutasi rekening Finance V2 — _Tambahkan parser mutasi bank + tes integrasi E2E arus kas proyek -> laporan laba rugi_
- **[KRITIS] 07 · Database, RLS & Infra (07-R2)**: Nonaktifkan legacy JWT anon & service_role keys setelah validasi seluruh klien (termasuk deploy frontend 00:37 WIB) — _Tunggu rollout Vercel 00:37 WIB selesai, audit log penggunaan API, lalu nonaktifkan legacy keys lewat Management API_
