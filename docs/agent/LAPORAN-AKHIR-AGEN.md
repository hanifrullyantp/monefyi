# LAPORAN-AKHIR-AGEN — Pembangunan Tim Agen AI Otonom Froyek (Fase A0–A12)

**Tanggal Laporan:** 2026-12-06  
**Repositori Aktif:** `hanifrullyantp/monefyi` (`origin/main`)  
**Modul Ledger:** `08-agen-manajer-otonom` (`08a`–`08h`)  
**Status Akhir:** **`SIAP_PAKAI` (89 / 100) — Siap Pilot `L1` Terkendali (Belum Diaktifkan pada Org Nyata)**

---

## 1. Ringkasan Eksekutif & Delta Skor (Sebelum → Sesudah)

Selama Fase **A0 hingga A12**, tim agen AI tetap Froyek (**1 Manajer + 5 Spesialis: Proyek, Keuangan, SDM, Purchasing, CS**) dibangun terpusat dari satu sumber kebenaran (`agent-core/src/` → `_shared/` & `apps/web/vendor/agent-core/` sebanyak **53 file**), diamankan oleh RLS multi-tenant serta trigger PostgreSQL pada Supabase produksi `zzwqfmdyncxbolestkqp`, diaudit pada 4 titik gerbang oleh **Peninjau Independen (A1, A5, A9, A11 — seluruhnya `PASS`)**, serta dilengkapi UI Kantor Agen 3D/2D (`/app/kantor-agen`), CI eval **27 suite Vitest**, dan kit persiapan pilot **A12**.

| Cakupan Penilaian | Baseline A0 | Akhir A12 (Jujur) | Bukti Verifikasi Utama |
|---|---:|---:|---|
| **Modul `08` (`08-agen-manajer-otonom`)** | **25 / 100** (`BELUM_LAYAK`) | **89 / 100** (`SIAP_PAKAI`) | Blocker kritis `08-R1`/`08-R2`/`08-R3` ditutup; `0` ERROR A1–A12 di `get_advisors`; 4 audit independen `PASS`; sengaja ditahan `< 90` sampai data pilot hidup 14+ hari & `08-R5` terpenuhi. |
| **Skor Ekosistem Keseluruhan (`froyek-readiness.json`)** | **76 / 100** (`3` blocker `KRITIS`, pasca-A0 `71/100`) | **85 / 100** (`1` blocker `KRITIS`: `07-R2`, `raw=86`) | `node scripts/sync-readiness.mjs --check`: `modules=8, relations=16, critical=1` (terintegrasi dengan perbaikan RAB `03=92` & `04=92` di `origin/main`). |
| **Biaya AI Uji Kumulatif (A0–A12)** | Rp 0 | **Rp 0** | Seluruh suite uji memakai simulator deterministik & SQL `ROLLBACK`; `ai_usage_logs` produksi masih `10` baris legacy (`$0`), batas peringatan **Rp 100.000** tidak tersentuh. |

---

## 2. Rekonsiliasi Fase A0–A12

| Fase | Status | Branch / Commit | Artefak & Verifikasi Utama | Audit Independen |
|---|---|---|---|---|
| **A0** | ✅ Selesai | `feat/agent-a0` (`25249398`) | Audit SQL produksi, Modul `08` + 5 relasi arsitektur, `PLAN-AGEN-FROYEK.md` | — |
| **A1** | ✅ Selesai | `feat/agent-a1` (`f05817eb`) | Fix 4 bug `planner-agent-run` (`v19`), satukan `runtime.ts` (`L0–L3` + 13 larangan), 14 tool progres, tandai `775` `legacy_placeholder` & stop cron statis, RLS 6 tabel presentasi | **`PASS`** |
| **A2** | ✅ Selesai | `feat/agent-a2` (`64863d93`) | `AgentSpec` (6 agen hub-and-spoke), `runSopLoop`, `routeTiered`, 4 tabel blackboard ber-RLS + `SKIP LOCKED` + trigger (`v20`) | — |
| **A3** | ✅ Selesai | `feat/agent-a3` (`5d8469fc`) | `profileCore.ts`, `profileBootstrap.ts` (20% & auto-infer), RPC versi ber-RLS, blokir prasyarat SOP (`v22`) | — |
| **A4** | ✅ Selesai | `feat/agent-a4` (`1fad4b90`) | Agen Proyek `08b`: Telegram loop, jam tenang `channelOutbox.ts`, suara `voicePath`, papan tulis anti-CCTV, 5 anomali berbukti (`tg-* v17`) | — |
| **A5** | ✅ Selesai | `feat/agent-a5` (`61f5564f`) | Agen Keuangan `08c`: 13 intent loop, piutang/hutang per pihak/proyek, draft penagihan `L1`, rekonsiliasi harian, kas 13 minggu (`v24`) | **`PASS`** |
| **A6** | ✅ Selesai | `feat/agent-a6` (`f0a905e0`) | Agen SDM `08d`: geofence Haversine server-side (`trg_a6_validate_attendance_geofence`), 9 anomali absensi, payroll draft `L3`, kontrol kasbon | — |
| **A7** | ✅ Selesai | `feat/agent-a7` (`42a8579f`) | Agen Purchasing `08e`: 5 tabel PR/Quote/PO/GRN/Retur ber-RLS + view `planner_v_purchasing_rap_variance` | — |
| **A8** | ✅ Selesai | `feat/agent-a8` (`371dfe1c`) | Agen CS `08f`: tanya-jawab internal ber-`evidence_refs` (30 query ID), portal klien baca-saja, draft keluar terkunci, blokir `whatsapp_unofficial` | — |
| **A9** | ✅ Selesai | `feat/agent-a9` (`2215070b`) | Agen Manajer `08g`: blackboard dedupe, 4 konflik, antrean `<=5`/hari + `dailyCap`, brief pagi/mingguan bukti-terikat, memori koreksi (`v25`) | **`PASS`** |
| **A10** | ✅ Selesai | `feat/agent-a10` (`9fbc1495`) | Kantor Agen 3D/2D `/app/kantor-agen`, tab CS `Bu Laras`, kill switch, undo terpisah (`undoService`), SSR & unit/build hijau | — |
| **A11** | ✅ Selesai | `feat/agent-a11` (`52001d71`) | `autonomyEvalEngine.ts`, `planner-agent-run v26` (`amount_band` + lock `L1`), 5 migrasi (`20261206220500`–`223000`, `org_id` lock, Unicode parity, statement lock), CI 26 suite | **`PASS`** |
| **A12** | ✅ Siap Pilot | `feat/agent-a12` | `pilotMeasurement.ts` (6 KPI + `rankPilotCandidateOrgs`), `pilotMeasurement.test.ts` (5/5), evaluasi bayangan `SELECT`-only, `PILOT-KIT-A12.md`, CI 27 suite | — |

---

## 3. Hasil Evaluasi Bayangan Read-Only (`zzwqfmdyncxbolestkqp` — `SELECT` Only)

- **Baseline Keamanan (`get_advisors`):** `0` `ERROR` dan `0` temuan pada tabel/fungsi A1–A12. Seluruh 29 intent terlarang pada `runtime.ts` (`NEVER_AUTONOMOUS_ACTIONS` + `EXTRA_HIGH_RISK_LOCKED_ACTIONS`) selaras 1:1 dengan `planner_is_locked_autonomy_intent` di PostgreSQL termasuk kanonikalisasi whitespace Unicode.
- **Populasi Operasional Nyata (`SELECT` Only):** `41` organisasi, `22` proyek non-deleted (`23` total), `57` work items, `773` RAP, `768` realisasi biaya, `72` absensi, `1.721` jurnal, `56` piutang (`52` lewat jatuh tempo `status <> 'paid'`), `75` aksi reversible, serta `11` work items berprogres `> 0%` dengan lampiran kosong.
- **Status Tabel Eksekusi Agen (Terkonfirmasi Bersih):** `planner_agent_runs=0`, `planner_agent_actions=0`, `planner_agent_inbox=0`, `planner_autonomy_policies=0`, `planner_autonomy_promotion_logs=0`, `planner_shadow_evaluations=0`, `planner_incident_postmortems=0`, `planner_channel_outbox=0`, `planner_channel_identities=0`, `planner_agent_reports` aktif `0` (`775` baris lama bertanda `legacy_placeholder`).
- **Peringkat Kandidat Pilot Teratas (Anonim):** `org-072144fe` meraih skor readiness **`80/100` (`siap_kandidat`: 17 proyek non-deleted [3 active, 14 completed], 39 work items, 759 RAP, 767 realisasi, 67 absensi, 1.721 jurnal, 56 piutang)**, disusul `org-b2222222` (**`60/100` `butuh_onboarding_ringan`**) dan `org-0df274af` (`25/100` `belum_cocok`).
- **Keputusan `evaluatePilotGoNoGo` Saat Ini:** **`perlu_data_pilot`** (`activePilotDays=0 < 14`, `criticalIncidentCount=0`; 5 KPI rasio bertanda `null` bebas angka tebakan).

---

## 4. Daftar Keputusan Mandiri & Alternatif yang Ditolak (A0–A12)

1. **Isolasi Worktree & Anti-Sentuh `froyek`:** Seluruh kerja berjalan pada worktree dari `origin/main` `hanifrullyantp/monefyi`; perubahan portabilitas ke `my-supabase-project/` dicatat terpisah di `docs/agent/CATATAN-PINDAH-FROYEK.md`. *(Ditolak: mengubah dua repo sekaligus).*
2. **Satu Sumber Kebenaran 53 File (`sync-agent-shared.mjs`):** Menggantikan duplikasi manual `_shared/agent/`, `_shared/channel/`, & `apps/web/vendor/agent-core/` sehingga perbedaan `decideActionStatus` tak bisa terulang.
3. **Pemisahan `voicePath` vs `photoPath` & Blokir CCTV:** Klaim selesai tidak bisa dipenuhi oleh voice note atau integrasi kamera pengawas; hanya foto bukti manusia/papan tulis (`whiteboardIntake.ts`).
4. **Kepatuhan `verify_jwt: false` Khusus Telegram + `verify_jwt: true` untuk `planner-agent-run`:** Webhook & dispatch Telegram memakai header rahasia internal, sedangkan endpoint orkestrator menjaga JWT user.
5. **Pemisahan Tabel `planner_manager_weekly_briefs` & `UNIQUE (org_id, report_date)`:** Menghindari bentrok overwrite brief harian ke-7/ke-14 secara strictly additive.
6. **Trigger Statement-Level + Kanonikal Unicode + Aritmetika Integer Eksak (A11):** `trg_a11_reject_promotion_log_stmt` menangkap percobaan `UPDATE`/`DELETE` 0-row pada tabel ber-RLS; perbandingan `(agreed * 100) >= (samples * 98)` + `trunc/floor4` mencegah lolosnya `294/301` (`97.67%`).
7. **Kejujuran Uji Browser Live & Pilot (A10–A12):** Chrome remote debugging timeout & ketiadaan Playwright lokal dicatat jujur di `08-R5` (`Render SSR 2D` tetap terverifikasi), dan aktivasi pilot ditahan hingga pemilik memilih org ramah (`08-R4`).

---

## 5. Matriks Status Produksi: Sudah Berjalan vs Masih Draft / Tertahan

| Komponen / Kapabilitas | Status Saat Ini | Detail Implementasi |
|---|---|---|
| **Edge Functions Agen & Telegram** | **Aktif (`ACTIVE`)** | `planner-agent-run` (`v26`, `verify_jwt: true`, `amount_band` + kunci `L1`), `tg-webhook` & `tg-dispatch` (`v17`, `verify_jwt: false`), `tg-link`/`tg-secret`, `planner-ai-proxy`. |
| **Skema DB, RLS & Trigger Keselamatan** | **Aktif di Produksi (`zzwqfmdyncxbolestkqp`)** | Seluruh migrasi A1–A11 (`20261206170000` s.d. `20261206223000`) terpasang, `0` `ERROR` advisors, cron statis lama `planner-agent-morning` nonaktif. |
| **Dashboard Kantor Agen (`/app/kantor-agen`)** | **Siap di Web App (`apps/web`)** | Kanvas atom Three.js + fallback SVG 2D, tab CS (`Bu Laras`), kill switch instan, antrean pemilik `<=5`, memori koreksi, panel `undoService`. |
| **Gerbang Eval CI GitHub Actions** | **Aktif (`.github/workflows/agent-eval.yml`)** | Menjalankan `sync-agent-shared --check` (`53` file), `sync-readiness --check`, `docs-gate-check`, dan **27 suite Vitest** (`--testTimeout=15000`). |
| **Eksekusi Agen Live pada Org Nyata** | **DITAHAN (`0` baris, Default `L1` Draft)** | Menunggu pemilik memilih 1–3 org pilot & mengisi profil 20% + `tg_link` + geofence. |
| **WhatsApp Tidak Resmi & CCTV** | **DIBLOKIR KERAS** | `whatsapp_unofficial` ditolak di CS/outbox; hanya antarmuka adapter & antrean keluar siap colok resmi. |
| **Kenaikan Otonomi `L2`/`L3`** | **TERKUNCI / DRAFT** | Seluruh intent mulai di `L1`; 29 aksi Aturan Besi #4 + `amount_band = 'large'` selalu `draft` sampai `L3`. |

---

## 6. Sisa Blocker, Risiko Residual & Indeks Rollback

- **Blocker Tersisa:**
  1. **`08-R4` (`SEDANG` — Modul 08):** Pelaksanaan pilot hidup 2–4 minggu pada 1–3 org ramah (`L1`) untuk mengumpulkan telemetri 6 KPI aktual.
  2. **`08-R5` (`SEDANG` — Modul 08):** Verifikasi screenshot & interaksi Chromium/Playwright live terautentikasi di `/app/kantor-agen` (`1280x800` & `375x812`).
  3. **`07-R2` (`KRITIS` — Modul 07, Eksternal Ruang Lingkup Agen):** Rotasi/penonaktifan legacy JWT keys pada Supabase Dashboard sesuai jadwal terpisah agar tidak memutus aplikasi aktif sebelum cutover selesai.
- **Risiko Residual & Mitigasi:** Kelelahan notifikasi pekerja/pemilik dimitigasi oleh jam tenang (`channelOutbox.ts`), anggaran proaktif (`planner_org_proactive_budgets`), & batas antrean pemilik `<=5/hari`; kesalahan AI dimitigasi oleh daftar aksi `draft` permanen, trigger auto-demote `L2 -> L1`, tombol kill switch `<10` detik, dan undo 1-ketuk.
- **Indeks Rollback & Porting:** Setiap perubahan migrasi DB memiliki skrip manual di `my-supabase-project/supabase/rollbacks/` (`20261206170000_*` s.d. `20261206223000_*`), kode aplikasi dapat di-revert via commit git per fase, dan inventaris file Supabase tercatat di `docs/agent/CATATAN-PINDAH-FROYEK.md`.

---

## 7. Keputusan Pemilik & Estimasi Biaya Operasional

**Keputusan yang Dibutuhkan dari Pemilik:**
1. **Pilih 1–3 Organisasi Pilot Ramah** (prioritas #1: `org-072144fe` skor `80/100`, plus 1–2 org `butuh_onboarding_ringan`) dan tetapkan jadwal mulai minggu ke-1 sesuai `docs/agent/PILOT-KIT-A12.md`.
2. **Verifikasi 5 Prasyarat Onboarding Pilot:** Profil perusahaan >= 20%, tautan Telegram pekerja (`tg-link`), koordinat geofence proyek, `daily_cap_rupiah`, serta uji tombol kill switch & undo di `/app/kantor-agen`.
3. **Pilih Kanal Komunikasi CS Klien Resmi:** Tentukan apakah pilot klien cukup lewat Portal Baca-Saja + email atau perlu integrasi WhatsApp Business API resmi di fase lanjut *(WA tidak resmi tetap dilarang)*.
4. **Jadwal Penutupan Teknis Lainnya (di luar blokir pilot):** Penjadwalan rotasi legacy JWT keys (`07-R2`), keputusan arsip/pembersihan `775` baris `legacy_placeholder` di `planner_agent_reports`, kebijakan privasi tertulis pekerja sebelum fitur kamera tambahan, serta sesi opsional Playwright/Chrome live (`08-R5`).

**Realisasi & Proyeksi Biaya AI:**
- **Biaya Pengujian A0–A12:** **Rp 0** *(batas peringatan Rp 100.000 tidak terpakai)*.
- **Proyeksi Biaya Pilot Hidup (Tier Rendah):** Mesin `routeTiered` + SOP terstruktur mengarahkan `>=90%` panggilan ke model tier rendah (`<= Rp 15.000/org/hari` sebagai pagar target KPI pada `PILOT_KPI_TARGETS.maxAiCostPerOrgPerDayRupiah`), diawasi langsung lewat `ai_usage_logs` (`tenant_id`) & panel Kantor Agen.
