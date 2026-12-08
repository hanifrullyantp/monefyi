# E-AUDIT-KEBENARAN-DATA — Audit Kebenaran Angka, Nilai Cadangan & Reproduksi `Intero` (Fase E0)

**Tanggal Audit:** 2026-12-08  
**Orkestrator:** Fase E0 (`feat/fase-e-kebenaran-dan-panduan`, read-only SQL pada `zzwqfmdyncxbolestkqp` + inspeksi kode)  
**Organisasi Rujukan Audit:** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`), Rencana v1 `168cc974-218a-4a9f-b99a-ec6fcad8bdef`

---

## 1. Reproduksi Poin KONTEKS Audit (Terbukti dari Database & Kode)

| Poin KONTEKS | Status Verifikasi | Bukti Nyata di Supabase / Kode |
|---|---|---|
| **Rencana `168cc974` (`v1`) macet di `akar_masalah` dengan `request_count = 0`** | **TERBUKTI** | SQL `planner_agent_plans`: `status='menyusun'`, `current_stage='akar_masalah'`, `request_count=0`, `request_budget=60`, `health_before=29`, `health_after=null`, `created_at='2026-12-07 14:26:43.261284+00'`, `updated_at='2026-12-07 14:26:43.261284+00'`. `summary`: *"Dampak terukur Rp 924.303.701 pada domain Keuangan, Proyek & Lapangan, SDM & Absensi. Klik Susun rencana perbaikan untuk analisa berurutan oleh General Manager."* |
| **Kronologi macet di `planner_agent_plan_events`** | **TERBUKTI** | 3 event tercatat: (1) `14:26:45Z` `pindai` sukses (694 temuan, skor 29); (2) `14:27:30Z` `proyek` selesai ~45 detik oleh `nvidia/nemotron-3-ultra-550b-a55b:free`; (3) `14:29:04Z` `keuangan` gagal setelah ~94 detik → saat memproses `sdm`, Edge Function melewati batas timeout wall-clock ~150s dan mati **sebelum** `UPDATE planner_agent_plans` (baris 625) berjalan, sehingga `request_count` tetap `0`. |
| **Snapshot `analysis->'findings'` = 694 vs `planner_agent_findings` = 252** | **TERBUKTI** | Query `jsonb_array_elements(analysis->'findings')` = `694` (`keuangan` `571` / `Rp 737.896.654`; `proyek` `80` / `Rp 186.407.047`; `sdm` `43` / `Rp 0`), `clusters` = `16`. Sedangkan `planner_agent_findings` = `252` baris (`keuangan` `170` dengan `transaksi_tanpa_bukti_atau_ref` hanya `61`, `proyek` `80`, `kandidat_detektor` `2`, `sdm` `0`). Penyebab persis: `planner-agent-plan/index.ts:194` memotong `audit.findings.slice(0, 250)`. |
| **Skor Domain Awal `0 / 0 / 30 / 100 / 100 / Perlu data` & Proyeksi `0→0`** | **TERBUKTI** | `analysis->'health_before_breakdown'`: `Keuangan=0` (1.164 baris, 571 temuan, penalti 172.3), `Proyek=0` (815 baris, 80 temuan, penalti 196.7), `SDM=30` (86 baris, 43 temuan, penalti 70.1), `Kualitas Data=100` (823 baris, 0 temuan karena `pihak_master_kosong` dkk ditaruh di domain lain), `Purchasing=null` (`perlu_data`, 0 baris), `CS=100` (65 baris, 0 temuan). Karena `domain_targets` baru ditulis saat `finalisasi`, rencana yang macet mengirim proyeksi kosong → UI menyalin skor awal (`0→0`, `30→30`). Selain itu di `planOrchestrator.ts:805`, target dihitung dengan pengali karangan `* 0.65`, bukan simulasi langkah. |
| **Total Dampak `Rp 924.303.701` menjumlahkan jenis berbeda + transaksi berjurnal** | **TERBUKTI** | `Rp 737.896.654 + Rp 186.407.047 = Rp 924.303.701`: menjumlahkan uang tanpa struk (`Rp 454,7 jt`), saldo negatif (`Rp 249 jt`), nilai proyek terlambat (`Rp 140,8 jt`), piutang (`Rp 13,8 jt`), dan `pihak_master_kosong` (`Rp 14,1 jt`) ke 1 angka tunggal tanpa membedakan jenis dampak. |

---

## 2. Tabel Audit Kebenaran Setiap Angka, Persentase & Label UI

| Lokasi & Elemen | Apa Artinya | Rumus & Sumber Data Saat Ini | Periode | Klasifikasi | Perbaikan Fase E |
|---|---|---|---|---|---|
| **Hero: `Proyek aktif X/Y` & `Progres: Z%`** | Jumlah proyek aktif dari total proyek non-arsip; rata-rata progres | `activeProjects / totalProjects`; `avg(progress_percentage)` khusus proyek berstatus `active` (`getProjectStats`) | Saat ini | **BENAR (tapi kurang konteks)** | Tambah tanda `ⓘ` menjelaskan bahwa progres hanya menghitung proyek aktif dengan bobot merata per proyek & contoh perhitungan. |
| **Hero: `Kas masuk` & `Keluar`** | Agregasi pemasukan dan pengeluaran bisnis | `getOrgFinanceTotals`: `project_incomes` + `journal` vs `cost_realizations` + `opex_realizations` | Sejak awal (`all-time`) | **KURANG KONTEKS** | Tambah label periode eksplisit `"Sejak awal"` dan popover `ⓘ` membedakannya dari grafik `30 hari terakhir`. |
| **Hero: `SDM hadir X/Y`** | Kehadiran anggota tim vs anggota aktif terjadwal | `attendanceToday`: hadir unik hari ini / `planner_org_members` aktif; jika absensi kosong tampil `Belum ada data` | Hari ini | **BENAR (tapi butuh teks lengkap saat 0)** | Tampilkan `"X dari Y anggota aktif hari ini"` + status `"Belum ada data absensi hari ini"` di popover `ⓘ`. |
| **Hero: `Menunggu Anda (SOP / Draf)`** | Antrean draft aksi agen & pengingat keuangan yang menunggu izin pemilik | `inboxDecisions.length` (`planner_agent_inbox`) + `extraQueueDecisions.length` (`financeReminders`, `bonRequests`, `projectRisks`) | Saat ini | **KURANG KONTEKS** | Ganti kata `"SOP"` ke `"Prosedur"` + jelaskan sumber & batas dampak di popover `ⓘ`. |
| **Kartu Proyek: `"Akurasi X%"`** (`ProjectPortfolioCard.tsx`) | Kelengkapan 4 dokumen proyek (Anggaran RAP, Biaya keluar, Log harian, Absensi) | `(completed / 4) * 100`. **BUG:** `hasDailyLog` jatuh ke `progress_percentage > 0`, `hasAttendance` jatuh ke `att.present > 0` global (`hqAgentOfficeService.ts:572-573` & `futuristicAdapter.ts:958-959`) | Saat ini | **MENYESATKAN & CADANGAN PALSU** | Ubah nama jadi **`Kelengkapan data X%`**, hapus fallback palsu (`log` wajib dari baris `planner_daily_logs`, `absensi` wajib dari `planner_attendance_records` proyek itu), tampilkan daftar yang kurang & tombol **`Lengkapi`**. |
| **Kartu Proyek: `milestone` (`"Jadwal berjalan"`) & `crew` (`"N kru aktif"`)** (`futuristicAdapter.ts:975-976`) | Target selesai proyek & tim proyek | Jika `end_date` kosong → `"Jadwal berjalan"`; jika `client_name` kosong → `${raw.attendance.present} kru aktif` global | Saat ini | **KARANGAN / MENYESATKAN** | Ganti ke `"Belum ada tanggal target"` dan `"Belum ada catatan klien/PIC"`. |
| **Kartu Proyek: `dev` (`-8/-4/2`) & `risk` (`58/32/12`)** (`futuristicAdapter.ts:951, 978`) | Indikator risiko jadwal | Angka konstanta tetap berdasarkan enum `health_status` | Saat ini | **KARANGAN** | Hapus konstanta `risk` & `dev` tetap; turunkan langsung dari selisih jadwal/progres nyata atau sembunyikan jika tidak ada target. |
| **6 Kartu Agen (`AtomOffice.tsx`) & `AgentDrawer` (`compare`, `riskScore`, `lastActive`)** | Status 6 asisten AI & progres bidang | `lastActive` hard-code `'Sinkron'`, `compare.delta` hard-code `-6/-2/3` & `-7/-3/2`, `riskScore` konstanta `42/26/8`, pemetaan `purchasing -> cs` & `estimator -> manager` (`futuristicAdapter.ts:241-252, 669, 678, 725, 753`) | Saat ini | **MENYESATKAN & KARANGAN** | Ganti `'Sinkron'` dengan timestamp `fetchedAt` atau `'Terakhir dicek'`; hapus `delta`/`risk` palsu; beri label jujur pada agen yang memakai mesin GM/Pendamping dan tampilkan `"Belum ada mesin otomatis"` bila relevan. |
| **Kartu Laporan `reports` (`delta`, `series`)** (`futuristicAdapter.ts:796, 804` & `hqAgentOfficeService.ts:224-234`) | Tren 6 modul & grafik arus kas cadangan | `delta: '+6,2%'` pada laporan indeks 2; `series: [42, 48, 45, 53, 58, 61, 64]` saat transaksi < 7 hari; `cashflowSeries90d` disintesis dari `[0.08..0.15]` di `hqAgentOfficeService.ts:225`; semua 6 laporan memakai `trendSeries` milik arus kas! | 30 hari | **KARANGAN** | Hapus total `'+6,2%'`, `[42, 48, ...]`, dan sintesis `weights = [0.08, ...]`. Laporan memakai deret datanya masing-masing atau `"Belum ada data tren"`. |
| **Skor Kerapian Bisnis (`29/100`, domain `0/0/30/100`) & Proyeksinya** (`businessAuditor.ts`, `planOrchestrator.ts`) | Kesehatan/kerapian administrasi & manajemen | Penalti `1/sqrt(k)` jenuh ke `0` pada Keuangan & Proyek; Kualitas Data `100` meski 73 temuan master ada di domain lain; proyeksi pakai `* 0.65` atau salin skor awal | Saat ini | **MENYESATKAN / JENUH** | Rumus rasio berbasis jumlah rekaman diperiksa vs bermasalah (`100 / (1 + 2.6 * rate)`), domain kosong = `"Belum dipindai"`, pindah temuan master ke Kualitas Data, proyeksi dari simulasi langkah atau `"Belum bisa diperkirakan"`. |
| **`Data Kerapian Bisnis` -> `Catatan Perlu Dicek` (`Rp ...`)** | Nilai uang terkait temuan | Sebelumnya penjumlahan total (`Rp 924 jt`), di PR 1 didedupe per entitas, tapi masih menggabungkan jenis dampak berbeda tanpa rincian | Saat ini | **KURANG KONTEKS** | Pisahkan jelas menurut `impact_kind` + keterangan `"ini bukan otomatis kerugian"`. |
| **Developer Admin: `AdminAgentAiPanel.tsx` Sub-skor Modul 08 (`82/100`)** | Skor kesiapan aplikasi teknik (berbeda dari Skor Kerapian Bisnis) | Rubrik 5 dimensi manual terikat bukti di `froyek-readiness.json` | Rilis berjalan | **BENAR (dijaga Anti-Penggelembungan)** | Tambah bagian rekonsiliasi Fase E, daftar nilai karangan yang dihapus, hasil tes awam, dan risiko terbuka. |

---

## 3. Daftar Lengkap `file:baris` Nilai Cadangan / Karangan (Baseline Grep E0)

1. `apps/web/src/lib/dashboard/futuristicAdapter.ts:241-252` & `:357-359` — pemetaan silang menyesatkan `estimator -> manager` & `purchasing -> cs`.
2. `apps/web/src/lib/dashboard/futuristicAdapter.ts:669` — `delta: row.tone === 'red' ? -6 : row.tone === 'amber' ? -2 : 3` (konstanta tetap).
3. `apps/web/src/lib/dashboard/futuristicAdapter.ts:678` — `dev = p.health_status === 'behind' ? -7 : p.health_status === 'at_risk' ? -3 : 2` (konstanta tetap).
4. `apps/web/src/lib/dashboard/futuristicAdapter.ts:725-730` — `riskScore = 42 / 26 / Math.max(8, ...)` (konstanta tetap).
5. `apps/web/src/lib/dashboard/futuristicAdapter.ts:753` — `lastActive: raw.demoActive ? 'Simulasi live' : 'Sinkron'` (klaim sinkron statis).
6. `apps/web/src/lib/dashboard/futuristicAdapter.ts:796` — `delta: idx === 2 ? '+6,2%' : idx === 1 ? 'Live' : 'Terpantau'` (angka karangan `'+6,2%'`).
7. `apps/web/src/lib/dashboard/futuristicAdapter.ts:804` — `series: cashflowSeries.length >= 7 ? cashflowSeries : [42, 48, 45, 53, 58, 61, 64]` (deret karangan).
8. `apps/web/src/lib/dashboard/futuristicAdapter.ts:951` — `dev = p.health_status === 'behind' ? -8 : p.health_status === 'at_risk' ? -4 : 2`.
9. `apps/web/src/lib/dashboard/futuristicAdapter.ts:958-959` — `hasDailyLog: prog > 0`, `hasAttendance: raw.attendance.present > 0` (fallback palsu).
10. `apps/web/src/lib/dashboard/futuristicAdapter.ts:975-976` — `'Jadwal berjalan'` dan `${raw.attendance.present} kru aktif` per proyek.
11. `apps/web/src/lib/dashboard/futuristicAdapter.ts:978` — `risk: status === 'kritis' ? 58 : status === 'waspada' ? 32 : 12`.
12. `apps/web/src/lib/dashboard/futuristicAdapter.ts:996-997` — `reports` memakai `trendSeries` arus kas untuk seluruh 6 modul.
13. `apps/web/src/services/hqAgentOfficeService.ts:224-234` — sintesis arus kas 90 hari menggunakan bobot tetap `weights = [0.08, 0.12, 0.14, 0.16, 0.18, 0.17, 0.15]`.
14. `apps/web/src/services/hqAgentOfficeService.ts:242-243` & `:572-573` — fallback kelengkapan proyek `hasDailyLog` dari `progress_percentage > 0` dan `hasAttendance` dari `att.present > 0`.
15. `apps/web/src/components/dashboard/futuristic/ProjectPortfolioCard.tsx:118, 156, 251` & `apps/web/src/pages/Dashboard.tsx:510, 687` — label menyesatkan `"Akurasi"`.
16. `apps/web/src/lib/dashboard/__tests__/futuristicAdapter.test.ts:16` & `agent-core/src/faseBScenarioSuite.ts:56` — residu nama `'Intero Studio'` di data fixture/test.
