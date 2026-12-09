# Laporan Final Perbaikan Keuangan Bisnis, Kas Proyek & Hutang Piutang (Single-Ledger Wiring)

- **Tanggal Laporan:** 2026-12-09
- **Cabang Kerja:** `fix/keuangan-wiring` (isolated worktree, berasal dari `origin/main` `8b12de6b`; **belum** di-merge ke `main`)
- **Database Produksi:** `zzwqfmdyncxbolestkqp` — **READ-ONLY**, 0 penulisan/migrasi ke produksi dilakukan.
- **Database Lokal:** PostgreSQL `16.14` (`froyek_local`, `127.0.0.1:54329`) berisi snapshot *read-only* lengkap tenant **Intero** (`org_id = 072144fe-05e4-45c4-9138-61a62cdb18f8`) + tenant uji isolasi `Org B`.
- **Dokumen Pendahulu:** [`docs/audit/KEUANGAN-AKAR-MASALAH-2026-12-09.md`](KEUANGAN-AKAR-MASALAH-2026-12-09.md)

---

## 1. Akar Masalah Ketidakcocokan (`Rp 21.572.526` vs `Rp 10.742.526`)

1. **Sumber Ganda (Dual Source of Truth):** Halaman Proyek (`TabV2Keuangan.tsx:196` & `planner-mapper.ts:353`) menghitung kas dari tabel operasional (`received - spent - extraPiutang` / `incomes - costs`), sedangkan Keuangan Bisnis (`dbAdapter.ts`) membaca buku besar (`planner_finance_accounts.current_balance`).
2. **Jurnal Yatim Pra-Immutability & Baris Belum Terjurnal:**
   - Pada kasus uji **`Kitchen set Ghifari Purnama 2`** (`b09cf1a4-a795-4ed1-bc45-18b225248348`), selisih tepat `+Rp 10.830.000` berasal dari `3` jurnal yatim yang baris operasionalnya sudah dihapus: `1` jurnal DP duplikat (`+Rp 13.000.000`, `4baa94c0...`) dan `2` jurnal biaya ACP dihapus (`-Rp 2.170.000`, `405af6c4...` & `55ab187f...`).
   - Di seluruh tenant Intero (`19` proyek), ditemukan `7` pemasukan `received` belum terjurnal (`Rp 198.200.000`), `1` realisasi biaya bernilai `Rp 0`, `1` jurnal dengan baris ganda (`0a8fd573...` pada `PRJ-07` selisih `-Rp 495.000`), serta puluhan jurnal yatim di akun kas proyek & `66` jurnal yatim historis non-kas-proyek.
3. **Hutang Piutang Masih Teks Bebas & Menulis ke Akun Legacy `'laba'`:**
   - `planner_parties` kosong (`0` baris), `planner_payables` (`1`) & `planner_receivables` (`56`) seluruhnya ber-`party_id = NULL`.
   - `payableService.ts:101` & `receivableService.ts:91` masih mengarah ke akun legacy `'laba'` dan memakai `referenceId = payableId` pada pembayaran, berisiko kolisi idempotensi pada pembayaran sebagian.

---

## 2. Desain Single Ledger, Tutup Kas Proyek & Counterparty

### A. Single Source of Truth (`v_project_cash_ledger` & RPC)
- View `public.v_project_cash_ledger` menghitung `live_cash_rupiah = SUM(jl.debit - jl.credit)` langsung dari `planner_journal_lines` pada akun `kas` proyek (`project_id IS NOT NULL`).
- View lama `planner_v_project_cash` dialihkan membaca langsung dari `v_project_cash_ledger` (tidak bergantung kolom cache `current_balance`).
- **Halaman Proyek** (`ProjectDetailV2.tsx`, `planner-mapper.ts`, `TabV2Keuangan.tsx`, `projectCashLedgerService.ts`) dan **Keuangan Bisnis** (`repository.ts`, `Dashboard.tsx`, `Kas.tsx`, `projectCloseService.ts`) keduanya membaca dari `get_project_cash_balance` / `v_project_cash_ledger`.
- **Tutup & Buka Kembali Proyek (`planner_close_project_cash` / `planner_reopen_project_cash`):**
  - Tutup proyek memindahkan sisa kas hidup (`Dr Kas Bisnis / Cr Kas Proyek` jika surplus, atau sebaliknya jika defisit) dengan `reference_type = 'project_close'`, `reference_id = p_project_id`, lalu menandai `finance_status = 'finance_closed'`, `status = 'completed'`. Guard idempoten menolak penutupan ganda (`proyek_sudah_ditutup`).
  - Buka kembali proyek (`planner_reopen_project_cash`) memposting jurnal pembalik (`reference_type = 'reversal'`) tanpa menghapus histori.

### B. Desain Jurnal Hutang & Piutang Berbasis Counterparty
- **Master Subjek (`planner_parties`):** Jenis terkunci `('karyawan', 'proyek', 'pelanggan', 'vendor', 'pemilik', 'pihak_luar')` dengan kolom `source_table`, `source_id`, `needs_review`. Tidak ada lagi input nama bebas di API, UI (`<CounterpartySelect>`), maupun DB (`party_id NOT NULL`).
- **Jurnal Ganda per Kejadian (Tanpa Akun Legacy `'laba'`):**
  - **Hutang timbul:** `Dr Beban / HPP / Kas` ↔ `Cr Hutang Usaha / Hutang Gaji / Hutang Lain` (`reference_type = 'payable_accrual'`, `reference_id = payable.id`).
  - **Bayar hutang (sebagian/penuh):** Insert `planner_payable_payments` dulu (`payment.id`), lalu `Dr Hutang` ↔ `Cr Kas` (`reference_type = 'payable_payment'`, `reference_id = payment.id`). Pembayaran melebihi sisa ditolak di UI, service, dan DB constraint (`paid_amount <= amount`).
  - **Piutang timbul:** `Dr Piutang` ↔ `Cr Pendapatan Proyek` (tagihan) atau `Cr Kas` (kasbon karyawan/pihak) (`reference_type = 'receivable_accrual'`, `reference_id = receivable.id`).
  - **Terima pembayaran piutang (sebagian/penuh):** Insert `planner_receivable_payments` (`payment.id`), lalu `Dr Kas` ↔ `Cr Piutang` (`reference_type = 'receivable_receipt'`, `reference_id = payment.id`).
- **Tampilan Per Subjek & Aging:** View `v_party_debt_summary` mengelompokkan per `(org_id, party_id, debt_type)` lengkap dengan bucket umur (`current`, `1_30`, `31_60`, `61_90`, `over_90`) dan status turunan otomatis via trigger DB (`open`, `partial`, `overdue`, `paid`).

---

## 3. Daftar Migrasi Baru (Hanya di Lokal / Belum Ke Produksi)

1. [`my-supabase-project/supabase/migrations/20261209150000_keuangan_wiring_single_ledger.sql`](../../my-supabase-project/supabase/migrations/20261209150000_keuangan_wiring_single_ledger.sql)
   - View `v_project_cash_ledger`, refresh `planner_v_project_cash`, RPC `get_project_cash_balance`, `get_project_cash_mutations`, `planner_close_project_cash`, `planner_reopen_project_cash`, tabel `planner_finance_review_queue` (+ RLS), serta constraint/trigger penegak (jurnal seimbang tertunda `DEFERRABLE`, baris kas wajib ber-`reference_type`, validasi `project_id`).
2. [`my-supabase-project/supabase/migrations/20261209151000_keuangan_wiring_backfill_orphans.sql`](../../my-supabase-project/supabase/migrations/20261209151000_keuangan_wiring_backfill_orphans.sql)
   - Fungsi *append-only* `planner_run_orphan_reconciliation_backfill(p_org_id, p_dry_run)` yang menyinkronkan `7` pemasukan belum terjurnal, membalik jurnal yatim di akun kas proyek, memperbaiki baris ganda `PRJ-07` (`495k`), serta memindahkan `66` jurnal yatim ambigu non-proyek + `29` catatan transfer lama + `1` biaya `Rp 0` (`96` item) ke `planner_finance_review_queue`.
3. [`my-supabase-project/supabase/migrations/20261209152000_counterparty_payables_receivables.sql`](../../my-supabase-project/supabase/migrations/20261209152000_counterparty_payables_receivables.sql)
   - Ekstensi `planner_parties`, tabel `planner_payable_payments` & `planner_receivable_payments` (+ RLS), backfill counterparty untuk `1` hutang & `56` piutang (`49` subjek terbentuk, `0` NULL), `party_id NOT NULL`, constraint `paid_amount <= amount`, trigger status turunan, dan view `v_party_debt_summary`.

---

## 4. Tabel Rekonsiliasi Seluruh 19 Proyek: Sebelum vs Sesudah Backfill (Lokal)

- **Kasus Uji `Kitchen set Ghifari Purnama 2` (`b09cf1a4-a795-4ed1-bc45-18b225248348`):**
  - **Sebelum:** Halaman Proyek `Rp 10.742.526` vs Keuangan Bisnis/Ledger `Rp 21.572.526` (**selisih `+Rp 10.830.000`**).
  - **Sesudah:** Halaman Proyek (`v_project_cash_ledger`) = **`Rp 10.742.526`** == Keuangan Bisnis = **`Rp 10.742.526`** == Operasional = **`Rp 10.742.526`** (**selisih `Rp 0`**).

| Alias Proyek | Sebelum: Op Cash | Sebelum: Ledger | Sebelum: Selisih | Sesudah: Op + Transfer JE | Sesudah: Ledger & Web (`v_project_cash_ledger`) | Sesudah: Selisih | Status Sesudah |
|---|---:|---:|---:|---:|---:|---:|---|
| `PRJ-01 (f7f5016b)` | 24.981.920 | -27.218.080 | -52.200.000 | 24.981.920 | 24.981.920 | **0** | Cocok (`Rp 0`) |
| `PRJ-02 (548a2938)` | 12.801.800 | -34.198.200 | -47.000.000 | 12.801.800 | 12.801.800 | **0** | Cocok (`Rp 0`) |
| `PRJ-03 (af94ce22)` | 1.931.650 | -23.068.350 | -25.000.000 | 1.931.650 | 1.931.650 | **0** | Cocok (`Rp 0`) |
| `PRJ-04 (4c785961)` | 549.028,57 | -10.950.971 | -11.499.999,57 | 549.028,57 | 549.029 | **0,43** | Cocok (pembulatan Rp) |
| `PRJ-05 (65e010fa)` | 12.423.214,29 | -45.076.786 | -57.500.000,29 | 12.423.214,29 | 12.423.214 | **-0,29** | Cocok (pembulatan Rp) |
| **Kitchen set Ghifari Purnama 2** | **10.742.526** | **21.572.526** | **+10.830.000** | **10.742.526** | **10.742.526** | **0** | **Cocok (`Rp 0`)** |
| `PRJ-07 (7eeab235)` | 14.913.313 | 11.598.313 | -3.315.000 | 14.913.313 | 14.913.313 | **0** | Cocok (`Rp 0`) |
| `PRJ-08 (2c7ab272)` | 2.698.700 | 0 | -2.698.700 | 7.338.000 | 7.338.000 | **0** | Cocok (`Rp 0`, trf `+4.639.300`) |
| `PRJ-09 (c450e276)` | 0 | 0 | 0 | 0 | 0 | **0** | Cocok (`Rp 0`) |
| `PRJ-10 (b2c8eab8)` | -73.448.696 | -80.337.696 | -6.889.000 | -73.448.696 | -73.448.696 | **0** | Cocok (`Rp 0`) |
| `PRJ-11 (287006f9)` | 13.239.520 | 8.377.540 | -4.861.980 | 13.239.520 | 13.239.520 | **0** | Cocok (`Rp 0`) |
| `PRJ-12 (09926f4d)` | 8.241.430 | 8.241.430 | 0 | 8.241.430 | 8.241.430 | **0** | Cocok (`Rp 0`) |
| `PRJ-13 (b1094a7b)` | 6.594.635 | 12.009.635 | +5.415.000 | 6.594.635 | 6.594.635 | **0** | Cocok (`Rp 0`) |
| `PRJ-14 (16c28b29)` | -5.081.000 | -5.296.000 | -215.000 | -5.081.000 | -5.081.000 | **0** | Cocok (`Rp 0`) |
| `PRJ-15 (5d780d27)` | -17.876.100 | -17.876.100 | 0 | -17.876.100 | -17.876.100 | **0** | Cocok (`Rp 0`) |
| `PRJ-16 (5fac4469)` | 0 | 0 | 0 | 0 | 0 | **0** | Cocok (`Rp 0`) |
| `PRJ-17 (c39b169b)` | 8.160.890 | 8.160.890 | 0 | 8.160.890 | 8.160.890 | **0** | Cocok (`Rp 0`) |
| `PRJ-18 (434dc3f9)` | 0 | 0 | 0 | 0 | 0 | **0** | Cocok (`Rp 0`) |
| `PRJ-19 (11df7ffd)` | 0 | 0 | 0 | 0 | 0 | **0** | Cocok (`Rp 0`) |

*(Catatan: `96` item lama ambigu non-proyek/transfer lama/`Rp 0` masuk daftar **Perlu Ditinjau Pemilik** pada `planner_finance_review_queue` tanpa ditebak.)*

---

## 5. Hasil Verifikasi & Tes Nyata

| Pengujian | Cakupan | Hasil Nyata |
|---|---|---|
| `npm run typecheck:web` (`tsc --noEmit`) | Seluruh `apps/web` + `packages/domain` | **LULUS** (`0` error) |
| `npm run test:web` (`vitest run` dgn CI dummy Supabase env) | `168` file tes, termasuk `keuanganWiring.test.ts` (5 tes) & `partyAndInterprojectLoan.test.ts` (9 tes) | **LULUS** (`168/168` file, `1.138/1.138` tes lulus) |
| `npm run build:web` (`vite build`) | Bundle produksi `apps/web` | **LULUS** (`3.823` modul → `dist/index.html`) |
| Tes Integrasi PostgreSQL Lokal (`test_fase4_postgres.sql` pada `froyek_local:54329`) | `TEST1` paritas 19 proyek, `TEST2` tolak jurnal tak seimbang/tanpa sumber/project invalid, `TEST3` tutup & reopen proyek idempoten, `TEST4` tolak `NULL party_id` & overpayment, `TEST5` isolasi RLS Org A vs Org B, `TEST6` view `security_invoker` & penolakan `anon` | **LULUS** (`6/6 PASS`, `exit = 0`, `0` jurnal tak seimbang, `0` `party_id` NULL) |
| **Uji Mutasi** (`payableService.ts`) | Mematikan sementara guard `input.amount > outstanding + 0.01` lalu menjalankan `keuanganWiring.test.ts` | **TERBUKTI GAGAL SAAT KONTROL DIMATIKAN** (`AssertionError: promise resolved ... instead of rejecting` pada skenario overpayment), lalu lulus lagi setelah kontrol dipulihkan |
| Pemindaian Rahasia (`git diff` & file baru) | Pencarian token JWT, `postgres://`, `*.supabase.co` rahasia | **BERSIH** (`0` kredensial/URL rahasia) |

---

## 6. TIDAK DIPERIKSA

- **Uji Browser End-to-End Terautentikasi pada Database Lokal (Playwright terhadap `apps/web` + `froyek_local`):** **TIDAK DIPERIKSA** — Alasan: `docker` tidak terpasang di host lokal (`supabase start` membutuhkan Docker untuk menjalankan kontainer GoTrue Auth dan PostgREST lokal di atas PostgreSQL `froyek_local`). Database PostgreSQL `16.14` diuji langsung melalui `psql` (`test_fase4_postgres.sql`), sementara lapisan layanan & UI diuji melalui TypeScript compiler, `vite build`, dan Vitest suite penuh (`168` file, `1.138` tes).

---

## 7. Ringkasan Audit Independen

- Audit independen dilakukan oleh sub-agen terpisah (`Independent Finance Auditor`, bukan penulis perbaikan).
- Pada putaran audit awal, auditor mengidentifikasi 2 celah keamanan SQL (`[HIGH]` missing `WITH (security_invoker = true)` + grant view pada `v_project_cash_ledger`, `planner_v_project_cash`, `v_party_debt_summary`; `[MEDIUM]` missing `REVOKE ALL ... FROM PUBLIC, anon` pada fungsi `SECURITY DEFINER` baru serta tabel `planner_finance_review_queue`).
- Kedua celah tersebut langsung diperbaiki pada ketiga file migrasi (`20261209150000`, `20261209151000`, `20261209152000`), diuji ulang dari reset DB lokal bersih melalui `TEST6_PASS` (menguji isolasi `security_invoker` lintas org dan penolakan `anon`), dan divalidasi kembali bersama seluruh gerbang `sync-readiness`, `gate:docs`, dan `gate:rebrand`.

---

## 8. Langkah Deploy ke Produksi (Menunggu Persetujuan Pemilik)

1. **Backup Database Produksi:** Ambil snapshot penuh / `pg_dump` database produksi `zzwqfmdyncxbolestkqp` sebelum menjalankan migrasi apa pun.
2. **Dry-Run Backfill Dulu (Tanpa Mengubah Data):** Jalankan Migrasi 1 (`20261209150000`) terlebih dulu atau jalankan `SELECT public.planner_run_orphan_reconciliation_backfill('<ORG_ID>', true);` untuk meninjau jumlah item yang akan disinkronkan/dibalik/diantrekan ke `planner_finance_review_queue`.
3. **Terapkan Migrasi 1, 2, dan 3 Secara Berurutan:** Jalankan setelah dry-run disetujui pemilik (`supabase db push` / SQL migration terkelola), pastikan `sync_readiness` dan diagnostic tidak memburuk.
4. **Deploy Frontend (`fix/keuangan-wiring` → PR ke `main` → Vercel):** Merge hanya lewat PR ter-review ke `main` dan verifikasi ulang Halaman Proyek vs Keuangan Bisnis pada proyek `Kitchen set Ghifari Purnama 2` serta halaman Hutang Piutang.
5. **Rollback Plan:** Jika diagnostic memburuk, hentikan deploy frontend, pertahankan jurnal yang sudah diposting (append-only; gunakan jurnal pembalik jika ada koreksi), dan kembalikan frontend ke commit sebelumnya.
