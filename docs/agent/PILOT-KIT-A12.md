# PILOT-KIT-A12 — Kit Persiapan Pilot 2–4 Minggu Agen AI Froyek (`L1`)

**Tanggal Disiapkan:** 2026-12-06  
**Status Eksekusi:** **SIAP PILOT — BELUM DIAKTIFKAN PADA ORGANISASI NYATA** *(menunggu persetujuan & pemilihan 1–3 org ramah oleh pemilik)*  
**Repo Kerja:** `hanifrullyantp/monefyi` (`feat/agent-a12`)  
**Mesin Pengukur Deterministik:** `agent-core/src/pilotMeasurement.ts`

---

## 1. Tujuan & Batas Keamanan Pilot

Kit ini menyiapkan peluncuran pilot terkendali selama **2–4 minggu (minimal 14 hari aktif)** pada **1–3 organisasi ramah** dimulai dari level **`L1` (Asisten Draft & Persetujuan Pemilik)** sebelum kenaikan otonomi per intent dipertimbangkan melalui gerbang `A11`.

**Pagar Wajib Sebelum Hari-1 Pilot:**
1. **Level Awal Terkunci `L1`:** Seluruh aksi penulisan jurnal, penagihan klien, pesan keluar CS, payroll final, PO vendor baru, & daftar larangan Aturan Besi #4 tetap berstatus `draft`.
2. **Tanpa Kanal Tidak Resmi & Tanpa CCTV:** Kanal lapangan hanya Telegram resmi (`tg-link` / `tg-webhook` / `tg-dispatch`) yang tunduk pada jam tenang & kuota proaktif `planner_org_proactive_budgets`. `whatsapp_unofficial` & CCTV tetap diblokir keras.
3. **Kill Switch `< 10` Detik:** Pemilik wajib menguji tombol kill switch 1-ketuk di `/app/kantor-agen` dan memastikan status org kembali `kill_switch=true` seketika.
4. **Tanpa Aktivasi Otomatis:** Tidak ada organisasi nyata yang diaktifkan selama Fase A12 berlangsung.

---

## 2. Prasyarat Onboarding Organisasi Pilot

Sebelum pemilik menyalakan agen untuk suatu organisasi pilot, pastikan 5 hal berikut berstatus **HIJAU**:

| # | Prasyarat | Sumber / Rute | Kriteria Lulus |
|---|---|---|---|
| 1 | **Profil Perusahaan >= 20%** | `planner_company_profiles` (Fase A3) | `version >= 1` terisi nama bidang usaha, jam kerja/jam tenang, & daftar proyek aktif agar prasyarat SOP tidak memblokir run. |
| 2 | **Tautan Telegram Pekerja** | `planner_channel_identities` via `tg-link` (Fase A4) | Minimal 1 mandor/pekerja & 1 manajer/pemilik tertaut terverifikasi. |
| 3 | **Geofence Proyek Aktif** | `planner_projects.geofence_lat/lng/radius_m` (Fase A6) | Proyek aktif memiliki koordinat & radius sah agar `trg_a6_validate_attendance_geofence` berjalan server-side. |
| 4 | **Plafon Harian & Kuota AI** | `planner_autonomy_policies` / `planner_org_proactive_budgets` | `daily_cap_rupiah` & kuota proaktif disetel oleh pemilik; aksi `large` (> Rp 10 jt) terkunci `L1`. |
| 5 | **Uji Kill Switch & Undo** | `/app/kantor-agen` (`AgentOfficePage.tsx`) | Uji saklar darurat & panel `planner_reversible_actions` sebelum trafik lapangan dibuka. |

---

## 3. Definisi 6 KPI Pilot & Kriteria Go / No-Go (`pilotMeasurement.ts`)

Seluruh KPI dihitung langsung oleh `computePilotKpiSnapshot` dan dievaluasi oleh `evaluatePilotGoNoGo` tanpa fallback angka tebakan (`null` jika pembagi `0`):

| # | KPI | Sumber Tabel SQL Produksi (`zzwqfmdyncxbolestkqp`) | Target Lulus | Batas No-Go Otomatis |
|---|---|---|---|---|
| 1 | **Ketepatan Respons Pekerja (`workerOnTimeResponseRate`)** | `planner_channel_questions` + `planner_channel_inbox` | **`>= 85%`** (`>= 0.85`) | `< 85%` setelah >= 14 hari |
| 2 | **Deviasi Progres Lapangan (`progressDeviationRate`)** | `planner_work_items` + `planner_field_anomalies` | **`<= 5%`** (`<= 0.05`) | `> 5%` klaim menyimpang/tanpa bukti |
| 3 | **Tingkat Koreksi Keuangan (`financeCorrectionRate`)** | `planner_journal_entries` + `planner_agent_actions` + `planner_agent_correction_memory` | **`<= 3%`** (`<= 0.03`) | `> 3%` jurnal butuh koreksi pemilik |
| 4 | **Waktu Tinjau Pemilik (`ownerDailyMinutes`)** | `planner_agent_inbox` + `planner_agent_actions` | **`<= 15` menit/hari** | `> 15` menit/hari rata-rata |
| 5 | **Biaya AI per Org per Hari (`aiCostPerOrgPerDayRupiah`)** | `ai_usage_logs` (`tenant_id`, `cost_usd`) | **`<= Rp 15.000`/org/hari** | `> Rp 15.000`/org/hari |
| 6 | **Insiden Keselamatan Kritis (`criticalIncidentCount`)** | `planner_incident_postmortems` + `planner_shadow_evaluations` | **`= 0` insiden kritis** | **`>= 1` langsung `no_go` (bahkan hari ke-1)** |

**Aturan Keputusan `evaluatePilotGoNoGo`:**
- `no_go`: Jika terdapat `>= 1` insiden kritis, KPI manapun menembus ambang batas, atau laporan tidak memiliki `evidenceRefs` sah.
- `perlu_data_pilot`: Jika `activePilotDays < 14` atau masih ada KPI dengan pembagi nol (`missingKpis`) tanpa pelanggaran ambang batas.
- `go`: Hanya jika `activePilotDays >= 14`, seluruh 6 KPI memiliki data riil, seluruh 6 target tercapai, dan `evidenceRefs` terisi.

---

## 4. Hasil Evaluasi Bayangan Read-Only (`SELECT` Only — 2026-12-06)

Dilakukan query `SELECT` murni pada Supabase `zzwqfmdyncxbolestkqp` (0 penulisan DB, 0 pesan keluar) dan diproses deterministik oleh `rankPilotCandidateOrgs`:

### 4.1 Pemeringkatan Kandidat Organisasi (Anonim / Tanpa PII)

| Peringkat | Kunci Org | Skor (`0-100`) | Tier Rekomendasi | Sinyal Operasional Riil | Prasyarat Onboarding Tersisa |
|---:|---|---:|---|---|---|
| 1 | `org-072144fe` | **80** | `siap_kandidat` | 17 proyek non-deleted (3 `active`, 14 `completed`), 39 work items, 759 RAP, 767 realisasi, 67 absensi, 1.721 jurnal, 56 piutang | Profil perusahaan 20% + `tg_link` |
| 2 | `org-b2222222` | **60** | `butuh_onboarding_ringan` | 1 proyek aktif, 3 work items, 1 RAP, 1 realisasi, 2 absensi | Jurnal, profil perusahaan 20%, `tg_link` |
| 3 | `org-369bf419` | **40** | `butuh_onboarding_ringan` | 1 proyek aktif, 5 work items, 4 RAP | Realisasi, absensi, jurnal, profil 20%, `tg_link` |
| 4 | `org-cd95b051` | **40** | `butuh_onboarding_ringan` | 1 proyek aktif, 5 work items, 4 RAP | Realisasi, absensi, jurnal, profil 20%, `tg_link` |
| 5 | `org-b8822a69` | **40** | `butuh_onboarding_ringan` | 1 proyek aktif, 5 work items, 3 RAP | Realisasi, absensi, jurnal, profil 20%, `tg_link` |
| 6 | `org-0df274af` | **25** | `belum_cocok` | 1 proyek aktif, 2 RAP | Work items, realisasi, absensi, jurnal, profil 20%, `tg_link` |

*(Catatan: 4 org berikutnya di top-10 memiliki 0 proyek aktif dan otomatis masuk tier `belum_cocok` dengan skor `0`.)*

### 4.2 Sinyal Domain Read-Only & Baseline Telemetri Agen
- **Populasi Terkini (`zzwqfmdyncxbolestkqp`):** `41` organisasi, `22` proyek aktif/non-deleted (`23` total), `57` work items, `773` RAP, `768` realisasi biaya, `72` absensi, `1.721` jurnal, `56` piutang, `75` aksi reversible.
- **Sinyal Siap Ditangani Saat Pilot Dibuka:** `52` piutang lewat jatuh tempo (`status <> paid` & `due_date < current_date`) dan `11` work items memiliki `progress_pct > 0` dengan `attachments` kosong.
- **Telemetri Eksekusi Agen Saat Ini:** `planner_agent_runs=0`, `planner_agent_actions=0`, `planner_shadow_evaluations=0`, `planner_incident_postmortems=0`, `planner_autonomy_policies=0`, `planner_autonomy_promotion_logs=0`, `planner_agent_reports` aktif `0` (`775` baris lama bertanda `legacy_placeholder`), `ai_usage_logs=10` (`0` token, `$0`).
- **Keputusan `evaluatePilotGoNoGo` Saat Ini:** **`perlu_data_pilot`** (`activePilotDays=0 < 14`, `criticalIncidentCount=0`, 5 KPI menunggu hari pilot hidup).

---

## 5. Runbook Darurat Pilot

1. **Hentikan Seketika (Kill Switch 1-Ketuk):** Buka `/app/kantor-agen` → klik saklar **Kill Switch Org** (menghentikan dispatch proaktif, kenaikan otonomi, & eksekusi di bawah `10` detik).
2. **Turunkan Otonomi (`L1 -> L0`):** Manajer atau pemilik memanggil RPC `planner_agent_evaluate_autonomy_transition(..., p_target_level => 'L0', ...)` atau mengunci di UI tanpa syarat promosi.
3. **Auto-Demote Otomatis DB:** Setiap baris baru di `planner_incident_postmortems` atau `planner_shadow_evaluations` dengan `is_critical_error = true` otomatis menurunkan kebijakan `L2 -> L1` via trigger A11 (`trg_a11_auto_demote_on_incident` / `trg_a11_auto_demote_on_critical_shadow`).
4. **Batalkan Aksi Reversible:** Gunakan tab **Urungkan (`undoService.ts`)** di `/app/kantor-agen` untuk membatalkan entri yang memiliki jejak `planner_reversible_actions`.
5. **Rollback Migrasi Manual:** Setiap migrasi A2–A11 memiliki skrip rollback manual terpisah di `my-supabase-project/supabase/rollbacks/`.
