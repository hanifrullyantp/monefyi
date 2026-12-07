# Fase K2 — Laporan Gerbang: Laporan Bulanan & Tutup Bulan Atomik

**Tanggal:** 2026-12-06  
**Orchestrator:** Argon (Mode Otonom)  
**Status Fase:** `DONE` (Migrasi SQL atomik + rollback `BLOCKED remote`, gerbang tutup bulan, Laporan Bulanan 1 halaman + PDF/Excel + SHA-256, cron akhir bulan, & uji independen `k2MonthlyReportAndClose.test.ts` lulus 13/13)

---

## Ringkasan Perubahan K2

1. **Tutup Bulan Atomik Satu Transaksi SQL ([`20261206110000_k2_atomic_period_close.sql`](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/migrations/20261206110000_k2_atomic_period_close.sql)):**
   - RPC `public.planner_finance_close_period_atomic` mengeksekusi penguncian `FOR UPDATE` / idempoten `UNIQUE(org_id, period_month)`, cek bulan sebelumnya ditutup (`bulan_sebelumnya_belum_ditutup`), validasi 0 jurnal tidak seimbang & 0 baris `needs_review`, replay saldo as-of `v_period_end` langsung dari `planner_journal_lines`, penyisipan `planner_finance_period_snapshots` + `planner_finance_report_runs`, dan posting jurnal penutup `period_close` (`Laba Periode -> Laba Ditahan`) dalam **satu transaksi DB** tanpa pernah memakai saldo live.
   - Rollback lengkap tersedia di [`my-supabase-project/supabase/rollbacks/20261206110000_k2_atomic_period_close.sql`](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/rollbacks/20261206110000_k2_atomic_period_close.sql). Status remote: `BLOCKED remote`.
2. **Gerbang Tutup Bulan & Snapshot As-Of ([`periodCloseService.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/financeV2/periodCloseService.ts)):**
   - Menambahkan `previewMonthCloseGate(orgId, periodMonth, opts?)` yang mengevaluasi wajib bulan sebelumnya tertutup, 6 butir `evaluateMonthCloseChecklist` (`G2`), & 6 invarian `K1` sebelum periode dapat ditutup.
   - Menghitung `totalKas`, `totalPiutang`, `totalHutang` murni secara **as-of `periodEnd`** dari `loadAllJournalLinesUpToWithDiagnostics` (bukan lagi saldo live dari `getFinanceV2Snapshot`/`loadPayables`), memanggil `planner_finance_close_period_atomic`, serta memiliki rollback kompensasi bila jalur non-RPC gagal.
3. **Laporan Bulanan Satu Halaman & Penjadwalan Cron Akhir Bulan:**
   - [`packages/domain/src/monthlyFinanceReport.ts`](file:///Users/user/Documents/GitHub/monefyi/packages/domain/src/monthlyFinanceReport.ts): `buildMonthlyFinanceReport` menyajikan L/R, Arus Kas, Neraca as-of, RAP vs Realisasi + Laba Akuntansi & Posisi Kas per proyek, Aging Hutang/Piutang, Anomali terdeteksi, Status Kesehatan (`SEHAT` | `WASPADA` | `KRITIS`) + alasan eksplisit, status **"Final (Periode Ditutup)"** vs **"Sementara (Periode Berjalan)"**, dan `deterministicHash` SHA-256.
   - [`packages/domain/src/monthlyCloseCron.ts`](file:///Users/user/Documents/GitHub/monefyi/packages/domain/src/monthlyCloseCron.ts): `runEndOfMonthDraftCronForOrg` per `orgId` menghasilkan draf Laporan Bulanan (`'sementara'`) + maksimal 5 keputusan pemilik terurut dengan jaminan keras `autoClosed: false`, `requiresOwnerApproval: true`.
   - [`LaporanPage.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/LaporanPage.tsx), [`exportPdf.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/exportPdf.ts), & [`exportXlsx.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/exportXlsx.ts): tab utama **Bulanan (1 Hal)** dengan month picker `YYYY-MM`, panel gerbang checklist, ekspor PDF/Excel lengkap SHA-256, dan tata letak kartu responsif `< 640px` (`06-R2`).

---

## Bukti Uji Independen K2 (`k2MonthlyReportAndClose.test.ts`)

- Perintah: `npm --prefix apps/web run test -- src/lib/financeV2/__tests__/k2MonthlyReportAndClose.test.ts`
- Hasil aktual: **1 file lulus, 13/13 tes PASS**:
  1. Uji struktural SQL K2 (`BLOCKED remote`, `SECURITY INVOKER`, `is_org_member`, `FOR UPDATE`, cek bulan N-1, `needs_review`, unbalanced, replay as-of, `REVOKE`, rollback aman, & 0 mutasi jurnal).
  2. Menolak tutup Bulan 2 (`2026-02`) ketika Bulan 1 (`2026-01`) memiliki transaksi tetapi belum ditutup.
  3. Menolak penutupan ulang bulan yang sama secara idempoten (`Periode ini sudah ditutup`).
  4. Gerbang checklist menolak `needs_review > 0`, menolak bank `needs_review` tanpa `bankReconciliationOverrideReason`, menerima bila ada `bankReconciliationOverrideReason` (>= 5 karakter) + mencatatnya di snapshot, dan menolak jadwal DP masih `'scheduled'`.
  5. Saldo snapshot `totalKasAsOf` tetap terkunci historis per `2026-01-31` meskipun ada transaksi kas masuk baru di `2026-02`.
  6. Fallback kompensasi menghapus snapshot bila posting jurnal penutup gagal saat RPC tidak tersedia (`PGRST202`).
  7. SHA-256 `deterministicHash` identik 100% pada input identik, berubah pada selisih `Rp 1`, status `'final'` vs `'sementara'`, Health Status (`SEHAT`/`WASPADA`/`KRITIS`) + alasan, & cron `runEndOfMonthDraftCronForOrg` menjaga `ownerDecisions.length <= 5` dan `autoClosed: false`.

---

## Penilaian Rubrik Setelah Fase K2

| Kriteria Rubrik | Bobot | Nilai K1 | Nilai K2 | Catatan |
|---|---:|---:|---:|---|
| 1. Kebenaran akuntansi & klasifikasi | 25 | 24 | 24 | Konsisten kategori + tutup bulan as-of. |
| 2. Integritas data & rekonsiliasi | 20 | 18 | 19 | Snapshot as-of + SHA-256 + checklist G2 aktif (UI CSV bank menyusul K3). |
| 3. Laporan bulanan lengkap & tutup bulan | 20 | 10 | 20 | **Nilai Penuh:** Tutup bulan atomik, gerbang N-1 + checklist, Laporan Bulanan 1 halaman PDF/XLSX, & cron draf. |
| 4. Kecerdasan & otomatisasi pencatatan | 15 | 9 | 11 | Cron draf + deteksi anomali bulanan terpasang; Agent 08c & Orphan Detector diselesaikan di K3. |
| 5. Waktu / pembulatan / skala data | 10 | 10 | 10 | Full WIB + `toRupiah` + >5.000 entri terverifikasi. |
| 6. UX keterbacaan & responsif | 5 | 4 | 5 | Dual Laba/Kas + badge Final/Sementara + mobile `<640px` di `LaporanPage`. |
| 7. Dokumentasi & audit trail | 5 | 4 | 5 | `K2-report.md`, SQL + rollback K2 lengkap. |
| **TOTAL NILAI K2** | **100** | **79** | **94** | **Target `>= 90` mulai tercapai — lanjut K3 untuk menutup UI Bank CSV (`06-R1`), Orphan Detector, & Agent 08c.** |

