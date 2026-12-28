# 05 · Eksekusi Proyek, RAP Control, Gantt & HR/SDM

- **Route / Permukaan:** `/app/projects` · `/app?tab=hr` · Portal Worker
- **Lokasi Kode:** `apps/web/src/pages/Projects.tsx`, `apps/web/src/pages/HrEmployees.tsx`, `apps/web/src/pages/WorkerDashboard.tsx`, `apps/web/src/components/projects/`
- **Bobot Ekosistem:** `12%`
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
- **`05-D4` Upgrade UX tab Progress, Analisa, Laporan & Keuangan detail proyek:** Hero editorial hijau + grid blueprint, kartu `#F4F7F5`/`#E5EAE8`, navigasi antar-tab (Progress↔Analisa↔Laporan↔Keuangan, termasuk tautan balik dari Keuangan), tautan cepat di kartu daftar proyek ke tab Progress/Analisa/Laporan via `?tab=`, tautan cepat Progress ke `/app/hr`, rincian metrik EVM (CPI/SPI/EAC/ETC) di Analisa, serta unduh PDF laporan per jenis di Laporan. Terverifikasi typecheck `apps/web` exit 0 dan `vitest` `projectAnalysisMetrics` & `analyzeService` 25/25 lulus.

- **`05-D5` Absensi 3 mode & rombakan keterbacaan tab Absensi HR:** Tombol absen manual, auto-approve geofence radius default 100 m dengan syarat akurasi GPS ≤50 m, dan WiFi kantor dengan grace period 3 probe plus deteksi putus untuk checkout; check-in worker memakai sumber `geofence` saat sah otomatis. Tab Absensi HR: panel pengaturan absensi dipindah dari Payroll ke tab Absensi, tombol "Gunakan lokasi perangkat ini" mengisi koordinat dan radius, 5 kartu KPI, matriks kehadiran bulanan dengan legenda dan panel detail harian, daftar hari jam kerja kurang, filter karyawan dan status, ekspor CSV, pagination, serta kontras teks dinaikkan. Terverifikasi typecheck `apps/web` exit 0 dan vitest 12/12 (`readinessLedger` 4, `attendanceService` 6, `AdminAgentAiPanel` 2). Belum dideploy dan belum diverifikasi visual di browser.

## Belum Selesai / Blocker Terbuka
- **`05-R2` [TINGGI] Deploy Edge Function `planner-push-notify` + tabel `froyek_fcm_tokens` untuk push notifikasi native Android APK:** Workflow `Build Android APK` di `main` sudah hijau (`d34feef8`, `e451c68b`, `218fc85f`), namun kanal push FCM native APK belum aktif.
- **`05-R3` [SEDANG] Deploy perubahan absensi 3 mode & rombakan tab Absensi HR ke produksi lalu uji di perangkat nyata:** Perbaikan baru terverifikasi lokal (typecheck + vitest); absensi geofence/WiFi dan tombol "Gunakan lokasi perangkat ini" belum diuji di perangkat nyata dan belum dideploy.

## Riwayat Update Agent
- **2026-12-28 — Readiness Dev OS UI lokal (skor tetap):** Pipeline closing, RAP, SDM, payroll, Finance, dan kalibrasi ditampilkan dengan gap posting jurnal tetap terbuka. Perubahan lokal, belum deploy.
- **2026-12-23 — Normalisasi tanggal lokal proyek & log (`80/100`, tetap):** Perubahan lokal mempertahankan helper tanggal lokal untuk tanggal mulai/selesai proyek, item kerja demo, dan log progres agar tanggal WIB tidak bergeser akibat serialisasi UTC. Belum dideploy atau diverifikasi ulang terhadap gate produksi; skor tetap.
- **2026-12-22 — AUD-7D Tanggal Lokal Proyek, Log Harian & Progress (`80/100`, tetap):** Default tanggal UTC yang memotong hari di WIB diganti helper tanggal lokal pada `apps/web/src/pages/Projects.tsx` (tanggal mulai/selesai proyek + log harian), `apps/web/src/pages/WorkerDashboard.tsx` (item kerja demo), dan `apps/web/src/components/projects/v2/TabV2Progress.tsx` (log progres demo/nyata). Absensi HR, daily log service, work item, dan bon tidak diubah struktur maupun RLS-nya. Belum dideploy; skor tetap.
- **2026-12-01 — Audit Ekosistem Awal (`74/100`):** Kode lokal perbaikan sudah lulus; status tetap `SIAP_TERBATAS` hingga migrasi DB produksi dieksekusi & diverifikasi.
- **2026-12-20 — ML AI Code Agent (`80/100`):** Upgrade tab Progress, Analisa, dan Laporan (`05-D4`) dengan desain editorial hijau, navigasi antar-tab, metrik EVM, dan export PDF; skor tidak berubah.
- **2026-12-20 — ML AI Code Agent (`80/100`):** Absensi 3 mode (manual, geofence radius 100 m + akurasi ≤50 m, WiFi grace period 3 probe) dan rombakan tab Absensi HR (`05-D5`): pengaturan pindah ke tab Absensi, tombol "Gunakan lokasi perangkat ini", 5 KPI, matriks kehadiran bulanan, filter karyawan/status, ekspor CSV, pagination. Skor tetap 80 karena belum dideploy dan belum diverifikasi visual.
- **2026-12-02 — Orkestrator Stabilisasi Produksi (`80/100`):** Verifikasi langsung Supabase produksi membuktikan `20261116120000` & `20261121120000` sudah aktif, `Build Android APK` di `main` hijau, dan filter realtime Disk I/O masuk `main`. Blocker `05-R1` ditutup menjadi `05-D3`.
