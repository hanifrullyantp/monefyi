# 05 · Eksekusi Proyek, RAP Control, Gantt & HR/SDM

- **Route / Permukaan:** `/app/projects` · `/app?tab=hr` · Portal Worker
- **Lokasi Kode:** `apps/web/src/pages/Projects.tsx`, `apps/web/src/pages/HrEmployees.tsx`, `apps/web/src/pages/WorkerDashboard.tsx`, `apps/web/src/components/projects/`
- **Bobot Ekosistem:** `15%`
- **Skor Terkini:** **74 / 100** (raw `75`, dibatasi `1` blocker KRITIS deploy) · Target: `90 / 100`
- **Status:** `SIAP_TERBATAS`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `docs/migration/orch/FINAL.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 80 |
| Akurasi Data | 78 |
| Kelengkapan Fitur | 80 |
| Keamanan & Deploy | 48 |
| Pengujian Otomatis | 82 |

## Sudah Selesai & Terbukti
- **`05-D1` Perbaikan P0 Stabilitas Proyek:** Crash `NotificationPanel`, infinite loop `TabV2Rap` & Wizard Step 3, dan Worker logout sudah diperbaiki (`FIX_FINAL_REPORT.md` Fase 1).
- **`05-D2` Engine CPM (`criticalPath.ts`), sub-tugas, hapus/duplikat `work_item`, optimistic lock, & List-First Gantt 375px:** Terverifikasi live desktop & mobile (`FIX_FINAL_REPORT.md` Fase 3 & 5).

## Belum Selesai / Blocker Terbuka
- **`05-R1` [KRITIS] Migrasi SQL `work_item` CPM/assignee & `planner_audit_logs` belum dijalankan di Supabase produksi:** File lokal `20261116120000_work_item_cpm_assignee_priority.sql` dan `20261121120000_planner_audit_logs_insert.sql` baru tersedia di repo (`FIX_FINAL_REPORT.md` §6).
- **`05-R2` [TINGGI] Deploy Edge Function `planner-push-notify` + tabel `froyek_fcm_tokens` & perbaiki error TS Build Android APK di `main`:** Workflow Build APK terbaru `#46566799989` gagal karena error TS di `main` (`docs/migration/orch/FINAL.md`).

## Riwayat Update Agent
- **2026-12-01 — Audit Ekosistem Awal (`74/100`):** Kode lokal perbaikan sudah lulus; status tetap `SIAP_TERBATAS` hingga migrasi DB produksi dieksekusi & diverifikasi.

