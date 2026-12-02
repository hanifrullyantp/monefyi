# 05 · Eksekusi Proyek, RAP Control, Gantt & HR/SDM

- **Route / Permukaan:** `/app/projects` · `/app?tab=hr` · Portal Worker
- **Lokasi Kode:** `apps/web/src/pages/Projects.tsx`, `apps/web/src/pages/HrEmployees.tsx`, `apps/web/src/pages/WorkerDashboard.tsx`, `apps/web/src/components/projects/`
- **Bobot Ekosistem:** `15%`
- **Skor Terkini:** **80 / 100** (raw `80`) · Target: `90 / 100`
- **Status:** `SIAP_TERBATAS`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `docs/migration/orch/FINAL.md` · Verifikasi `list_migrations` Supabase Produksi

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 80 |
| Akurasi Data | 78 |
| Kelengkapan Fitur | 80 |
| Keamanan & Deploy | 78 |
| Pengujian Otomatis | 82 |

## Sudah Selesai & Terbukti
- **`05-D1` Perbaikan P0 Stabilitas Proyek:** Crash `NotificationPanel`, infinite loop `TabV2Rap` & Wizard Step 3, dan Worker logout sudah diperbaiki (`FIX_FINAL_REPORT.md` Fase 1).
- **`05-D2` Engine CPM (`criticalPath.ts`), sub-tugas, hapus/duplikat `work_item`, optimistic lock, & List-First Gantt 375px:** Terverifikasi live desktop & mobile (`FIX_FINAL_REPORT.md` Fase 3 & 5).
- **`05-D3` Migrasi SQL `work_item` CPM/assignee & `planner_audit_logs` aktif di produksi + filter realtime Disk I/O:** Terverifikasi di `zzwqfmdyncxbolestkqp` (`20261116120000` & `20261121120000`) serta optimasi `useBootstrap.ts` & `useGanttRealtime.ts` di `main` (`823/823` tes `apps/web` lulus).

## Belum Selesai / Blocker Terbuka
- **`05-R2` [TINGGI] Deploy Edge Function `planner-push-notify` + tabel `froyek_fcm_tokens` untuk push notifikasi native Android APK:** Workflow `Build Android APK` di `main` sudah hijau (`d34feef8`, `e451c68b`, `218fc85f`), namun kanal push FCM native APK belum aktif.

## Riwayat Update Agent
- **2026-12-01 — Audit Ekosistem Awal (`74/100`):** Kode lokal perbaikan sudah lulus; status tetap `SIAP_TERBATAS` hingga migrasi DB produksi dieksekusi & diverifikasi.
- **2026-12-02 — Orkestrator Stabilisasi Produksi (`80/100`):** Verifikasi langsung Supabase produksi membuktikan `20261116120000` & `20261121120000` sudah aktif, `Build Android APK` di `main` hijau, dan filter realtime Disk I/O masuk `main`. Blocker `05-R1` ditutup menjadi `05-D3`.
