# 06 · Keuangan Terpadu, Stok, Budget & Analitik CFO

- **Route / Permukaan:** `/app/finance-v2` (Keuangan Bisnis — BizFinance ERP), `/app/finance-v2/bisnis/:page`, suite klasik `/app/finance-v2/klasik`
- **Lokasi Kode:** `apps/web/src/pages/keuangan-bisnis/`, `apps/web/src/pages/finance-v2/`, `apps/web/src/services/financeV2/`, `apps/web/src/lib/financeV2/reports/`, `packages/domain/src/cfoAnalytics.ts`, `packages/domain/src/revenueRecognition.ts`, `packages/domain/src/ledgerReportEngine.ts`, `packages/domain/src/reportInvariants.ts`, `packages/domain/src/monthlyFinanceReport.ts`, `packages/domain/src/orphanDetector.ts`, `agent-core/src/financeHealthCheck.ts`
- **Bobot Ekosistem:** `12%`
- **Skor Terkini:** **93 / 100** (`SIAP_PAKAI`) · Target: `90 / 100`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md`, `docs/finance/PHASES/K0-diagnosis.md` s.d. `docs/finance/PHASES/K3-report.md`, `docs/finance/CHANGELOG.md`, deploy live Supabase `zzwqfmdyncxbolestkqp` & Vercel

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 94 |
| Akurasi Data | 88 |
| Kelengkapan Fitur | 94 |
| Keamanan & Deploy | 92 |
| Pengujian Otomatis | 96 |

## Sudah Selesai & Terbukti
- **`06-D1` Kejujuran metrik profitabilitas & Health Score proyek:** Clamping `Math.max(0, laba)` dihapus dan Health Score turun monotonik saat overbudget (`FIX_FINAL_REPORT.md` Fase 2).
- **`06-D2` Suite lengkap Kas, Opex, Budget, Stok, Aset, Pra-Bayar, Laporan & Revenue Recognition:** Terpasang rapi di `FinanceV2Routes.tsx`.
- **`06-D3` Penutupan `06-R1` — Rekonsiliasi mutasi bank CSV & tutup bulan atomik:** `BankReconciliationPanel.tsx` terpasang di `KasPage.tsx` (parser BCA/Mandiri/BRI/BNI/Generic CSV + matching 1-to-1 + selisih), terhubung ke gerbang tutup bulan (`periodCloseService.ts`), terbukti pada backtest rekonsiliasi 1 bulan selisih `Rp 0` (`k3SmartFinanceAndReconciliation.test.ts` 10/10 lulus).
- **`06-D4` Penutupan `06-R2` — Laporan Bulanan 1 halaman, ekspor & card view mobile `< 640px`:** `LaporanPage.tsx` dan `KasPage.tsx` dilengkapi tampilan kartu responsif mobile `< 640px`; Laporan Bulanan 1 halaman mencakup L/R, Arus Kas, Neraca, RAP vs Realisasi, Aging, status `Final`/`Sementara`, hash SHA-256 reproduksibel, serta ekspor PDF/XLSX (`k2MonthlyReportAndClose.test.ts` 13/13 lulus).
- **`06-D5` Program K0–K3 "Akurasi Nyata" (Single-Source Ledger Engine, 6 Invarian, WIB, >5.000 Entri, Orphan Detector & Agen 08c):**
  - Mesin laporan tunggal berbasis kategori akun F1 (`ledgerReportEngine.ts`), tanpa heuristik baris `'laba'` legacy; pagination penuh `.range()` (`> 5.200` entri / `10.400` baris); 6 cek invarian K1 otomatis + banner merah (`reportInvariants.ts`); zona waktu tunggal `Asia/Jakarta` (`dates.ts`, uji batas `23:30`/`00:30 WIB`); pembulatan `toRupiah`.
  - Kebijakan Q-05 konservatif (`progress_pct` untuk proyek dengan RAP/progres) + tampilan ganda **Laba Akuntansi** & **Posisi Kas Proyek** + penjelasan Uang Muka Klien (`FinanceOverviewThreeCards.tsx`, `LaporanPage.tsx`).
  - Orphan Detector harian 5 tabel (`orphanDetectorService.ts`) & Agen 08c intent `"cek kesehatan bulan ini"` dengan penjaga narasi dan penolakan kesimpulan saat invarian gagal (`financeHealthCheck.ts`). Verifikasi suite penuh: `typecheck:web` (0 error), `test:web` (126/126 file, 889/889 tes lulus termasuk K0/K1/K2/K3 & S1–S10), `gate:docs`, `gate:rebrand`, `build:web`.

## Belum Selesai / Blocker Terbuka
- **`06-R4` [SEDANG] Uji tulis E2E Keuangan Bisnis (BizFinance ERP) pada tenant pilot pasca-rilis ke `main`:** Modul `apps/web/src/pages/keuangan-bisnis/` (porting paket `bizfinance-erp-development-plan`, lihat [`BIZFINANCE-WIRING.md`](../../finance/BIZFINANCE-WIRING.md)) menjadi halaman utama `/app/finance-v2` (tanpa sidebar kanan maupun widget notif/AI duplikat, proporsi UI dinormalisasi, notifikasi terkelompok tersinkron ke `NotificationPanel` utama, dan pengetahuan + query deterministik teradaptasi ke Chat AI utama Froyek). Lulus typecheck/test/build lokal dan didorong ke `main`; tersisa uji tulis E2E di tenant pilot.
- **`06-R3` [SEDANG] Pembersihan data historis produksi pasca-audit SQL K0 (`diagnostic.sql`):** Migrasi K1 (`20261206153719`) & K2 (`20261206153739`) **sudah terpasang** di Supabase produksi `zzwqfmdyncxbolestkqp` (4 RPC `SECURITY INVOKER`, 0 security advisory, 0 jurnal tak seimbang, 0 akun invalid, 0 drift `current_balance`, 0 anomali UTC/WIB dari `1.721` jurnal / `3.444` baris). Tersisa data historis untuk persetujuan pemilik: 1 akun `'laba'` legacy (`Rp 26.732.291`), 2 biaya & 7 pemasukan proyek aktif tanpa `journal_entry_id`, 2 grup `hpp_uncategorized`, serta 10 akun kas bersaldo negatif.

## Riwayat Update Agent
- **2026-12-18 — Memori Pelajaran AI dari Koreksi (`93/100`, tetap):** AI belajar dari koreksi pengguna agar tidak mengulangi kesalahan: `apps/web/src/lib/chat/aiLessons.ts` menyimpan pelajaran per organisasi (localStorage + sinkron best-effort ke tabel baru `planner_ai_lessons`, migrasi `20261218120000_l_ai_lessons.sql` dengan RLS `worker`/`owner`), mendeteksi perintah koreksi eksplisit ("koreksi:", "ingat:", "jangan ulangi", "salah, seharusnya ...") di `chatCommandEngine.ts`, dan menyediakan input koreksi pada feedback 👎 di `FroyekChatWorkspace.tsx`. Pelajaran relevan dikirim sebagai `ai_lessons` (`kantorAiService.ts` → `planner-agent-run` → `buildLessonsPromptBlock` di `llmEngine.ts`, tersinkron ke `_shared/agent` & `vendor/agent-core`). Terverifikasi `faseGChatCore.test.ts` 12/12 lulus & typecheck; migrasi + Edge Function belum dideploy ke Supabase produksi sehingga skor modul tetap.
- **2026-12-18 — Konteks Multi-Giliran Chat AI (`93/100`, tetap):** Niat pencatatan yang belum lengkap ditahan per sesi (`pendingLedgerIntents` di `apps/web/src/services/chatCommandEngine.ts`, TTL 30 menit, dibatalkan dengan `batal`), sehingga jawaban seperti "Kc Karet Verita" atau "200rb" melanjutkan draf alih-alih menjawab ringkasan proyek. Parser shorthand menerima `belanja X untuk project A dari project B` tanpa nominal dan `catat 150rb` tanpa proyek (`parseWaShorthandDraft` di `apps/web/src/lib/waLedgerChat.ts`). Riwayat 10 pesan terakhir diteruskan ke agen (`FroyekChatWorkspace.tsx` → `kantorAiService.ts` `recent_history` → `planner-agent-run` → `llmEngine`). Salinan `_shared/agent` dan `vendor/agent-core` disinkronkan; Edge Function belum dideploy ke Supabase produksi sehingga skor modul tetap.
- **2026-12-18 — Parser Realisasi WhatsApp Chat AI (`93/100`, tetap):** Chat AI memahami pesan WhatsApp "Duit keluar/masuk" multi-baris (`apps/web/src/lib/costParser.ts`, `apps/web/src/lib/waLedgerChat.ts` + integrasi `apps/web/src/services/chatCommandEngine.ts`): nama proyek di keterangan = proyek tujuan realisasi, isi tanda kurung `(Fina)` = sumber dana proyek, alokasi `(Lisa 180 & Dewi 540)` dipecah per proyek dengan skala ribuan tervalidasi total. Ditampilkan sebagai ringkasan per proyek/sumber dana, tabel rincian, dan kartu persetujuan `record_expense_batch` (wajib manual & dapat di-undo), juga pola singkat `Dewi beli semen 500rb (fina)`. Terverifikasi `costParser.test.ts` (9/9) dan `faseGChatCore.test.ts` (9/9).
- **2026-12-09 — Agen BizFinance Wiring & UI Polish (`94/100`, tetap):** Normalisasi ukuran UI, hapus sidebar kanan & widget duplikat, bridge notif ke `NotificationPanel` utama, adaptasi 7 entri KB + handler deterministik ke Chat AI utama Froyek, unifikasi `main`, dan push deploy ke `main`; `06-R4` tetap terbuka untuk uji tulis E2E tenant pilot.
- **2026-12-01 — Audit Ekosistem Awal (`77/100`):** Bias analitik sudah diperbaiki; menunggu uji rekonsiliasi bank & akuntansi multi-proyek.
- **2026-12-06 — Orkestrator Argon — Program K0–K3 Akurasi Nyata (`93/100`, `SIAP_PAKAI`):** Seluruh temuan K0 diperbaiki end-to-end (K1 kebenaran angka, K2 laporan bulanan & tutup bulan atomik, K3 rekonsiliasi CSV Rp 0, orphan detector, & agen 08c).
- **2026-12-06 — Deploy Produksi Supabase K1–K2 & Vercel (`94/100`, `SIAP_PAKAI`):** Migrasi K1 & K2 terpasang di `zzwqfmdyncxbolestkqp`, audit live `diagnostic.sql` tuntas (`1.721` jurnal, `0` drift/unbalanced), dan aplikasi web & landing terdeploy ke Vercel produksi.


