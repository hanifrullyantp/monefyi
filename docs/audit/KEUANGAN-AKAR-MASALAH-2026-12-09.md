# Audit Akar Masalah Keuangan: Ketidakcocokan Kas Proyek vs Keuangan Bisnis (Froyek / Monefyi)

- **Tanggal Audit:** 2026-12-09
- **Cabang Kerja:** `fix/keuangan-wiring` (isolated worktree)
- **Lingkungan Uji Lokal:** PostgreSQL `16.14` (`froyek_local`, `127.0.0.1:54329`) dipulihkan dari snapshot *read-only* tenant **Intero** (`org_id = 072144fe-05e4-45c4-9138-61a62cdb18f8`). Tidak ada penulisan ke database produksi.
- **Catatan Anonimisasi:** Seluruh nama klien/karyawan/proyek disamarkan menggunakan alias `PRJ-xx`, **kecuali** proyek uji `Kitchen set Ghifari Purnama 2`.

---

## 1. Ringkasan Eksekutif

Ditemukan **tiga akar masalah struktural** yang menyebabkan angka **Saldo Kas Proyek** di Halaman Proyek berbeda dari **Keuangan Bisnis**:

1. **Dua Rumus Berbeda (Dual Source of Truth):**
   - **Halaman Proyek** (`apps/web/src/components/projects/v2/TabV2Keuangan.tsx:196` & `apps/web/src/lib/migration/project-normalize.ts:95,124`) menghitung kas proyek secara *ad-hoc* dari tabel operasional:
     `Sisa = SUM(planner_project_incomes) - SUM(planner_cost_realizations)` (mengabaikan jurnal transfer, jurnal yatim, dan mutasi ledger).
   - **Keuangan Bisnis** (`apps/web/src/pages/keuangan-bisnis/data/dbAdapter.ts:78-80,167-180` & `planner_v_project_cash`) membaca `planner_finance_accounts.current_balance` yang digerakkan oleh baris jurnal (`planner_journal_lines`).
2. **126 Jurnal Yatim (*Orphan Journals*) Akibat Hard Delete Pra-Immutability + 8 Baris Operasional Belum Terjurnal (`journal_entry_id IS NULL`):**
   - Total `126` entri jurnal (`57` `project_expense` = `Rp 61.996.730`; `69` `project_income` = `Rp 68.167.271`, termasuk `65` piutang lama tanpa akun kas proyek = `Rp 33.424.271`) tetap hidup di buku besar setelah baris asalnya dihapus dari `planner_project_incomes` / `planner_cost_realizations`.
   - Sebanyak `8` transaksi operasional lama (`7` pemasukan `received` = `Rp 198.200.000`, `1` realisasi biaya = `Rp 0`) belum memiliki `journal_entry_id`.
3. **Transfer Antar-Proyek Tidak Terjurnal & Proyek Selesai Masih `finance_status = 'active'`:**
   - Terdapat `29` baris di `planner_project_transfers` tanpa jurnal di akun kas proyek, dan **seluruh 14 proyek berstatus `completed`** masih memiliki `finance_status = 'active'` sehingga saldo kasnya tidak pernah ditutup ke Kas Bisnis.

---

## 2. Investigasi Kasus Uji: `Kitchen set Ghifari Purnama 2` (`Rp 21.572.526` vs `Rp 10.742.526`)

- **ID Proyek:** `b09cf1a4-a795-4ed1-bc45-18b225248348`
- **Akun Kas Proyek:** `96f449e1-649b-4a61-b240-a5cad617993b` (`type = 'kas'`, `category = 'aktiva'`)

| Sumber Tampilan | Rumus / Query | Pemasukan | Biaya | Saldo Kas |
|---|---|---:|---:|---:|
| **Halaman Proyek** (`TabV2Keuangan.tsx:196`) | `SUM(planner_project_incomes active) - SUM(planner_cost_realizations active)` (`2` pemasukan, `33` biaya) | `Rp 26.064.000` | `Rp 15.321.474` | **`Rp 10.742.526`** (`~Rp 10,7 jt`) |
| **Keuangan Bisnis & Ledger** (`dbAdapter.ts` / `planner_v_project_cash`) | `planner_finance_accounts.current_balance` = replay `SUM(debit - credit)` (`38` baris jurnal) | `Rp 39.064.000` | `Rp 17.491.474` | **`Rp 21.572.526`** |
| **Selisih (Keuangan Bisnis − Halaman Proyek)** | `21.572.526 - 10.742.526` | **`+Rp 13.000.000`** | **`+Rp 2.170.000`** | **`+Rp 10.830.000`** |

### Rincian Tepat 3 Transaksi Yatim Penyebab Selisih `+Rp 10.830.000`

Seluruh 3 entri di bawah ini masih tercatat aktif di `planner_journal_entries` dan **belum memiliki jurnal pembalik** (`has_reversal = false`):

1. **`4baa94c0-d31e-4180-8b57-305c5181cbbc`** (`2026-06-27`, `project_income`, `reference_id = 39841d92-b757-4257-bca4-a790d7fb1bf2`, **`+Rp 13.000.000`**)
   - Pemasukan DP senilai `Rp 13.000.000` sudah dihapus dari `planner_project_incomes` (tersisa `c1995468...` sebesar `Rp 13.000.000` yang sah), tetapi jurnal pertamanya tidak pernah dibalik → **DP tercatat ganda** di ledger (`Rp 26.000.000` alih-alih `Rp 13.000.000`).
2. **`405af6c4-7844-4f65-87b7-2f3c7550f4b7`** (`2026-11-01`, `project_expense`, `reference_id = f623b731-6255-4e91-bc29-8e5d187345a1`, **`-Rp 1.085.000`**)
   - Baris biaya ACP sudah dihapus dari `planner_cost_realizations`, tetapi jurnal tetap mendebit biaya / mengkredit kas.
3. **`55ab187f-e134-42aa-9e03-44ad84e6626c`** (`2026-11-01`, `project_expense`, `reference_id = caa66375-2fd7-4666-adf1-a22ce5289bb5`, **`-Rp 1.085.000`**)
   - Duplikat biaya ACP kedua yang sudah dihapus dari `planner_cost_realizations`, sementara `1` baris sah (`8f757c28...`, `Rp 1.085.000`) tetap ada.

**Pembuktian Matematis (Selisih Tak Terjelaskan = `Rp 0`):**
`10.742.526 + 13.000.000 - 1.085.000 - 1.085.000 = 21.572.526`

*(Catatan tambahan: `planner_project_transfers` pada proyek ini mencatat `7` transfer keluar senilai `Rp 749.000` yang dihitung oleh `projectCloseService.ts` / `getProjectCashSummary`, tetapi tidak pernah menghasilkan jurnal ke akun kas proyek maupun dipakai di `TabV2Keuangan.tsx:196`.)*

---

## 3. Tabel Rekonsiliasi Seluruh 19 Proyek Tenant Intero (Pra-Perbaikan)

Query dijalankan langsung pada snapshot `froyek_local` (identik dengan produksi `zzwqfmdyncxbolestkqp`, `ledger_cash == current_balance` untuk ke-19 proyek).

| Alias Proyek | Status / Finance | Pemasukan (`op`) | Biaya (`op`) | Kas Halaman Proyek (`op`) | Kas Bisnis / Ledger | Selisih (`Ledger - Op`) | Belum Sinkron (`# / Rp`) | Jurnal Yatim Unreversed / Keterangan Penyebab |
|---|---|---:|---:|---:|---:|---:|---|---|
| `PRJ-01 (f7f5016b)` | completed / active | 52.200.000 | 27.218.080 | 24.981.920 | -27.218.080 | **-52.200.000** | 2 inc / 52.200.000 | 2 pemasukan `received` belum punya jurnal |
| `PRJ-02 (548a2938)` | completed / active | 47.000.000 | 34.198.200 | 12.801.800 | -34.198.200 | **-47.000.000** | 1 inc / 47.000.000 | 1 pemasukan `received` belum punya jurnal |
| `PRJ-03 (af94ce22)` | completed / active | 25.000.000 | 23.068.350 | 1.931.650 | -23.068.350 | **-25.000.000** | 1 inc / 25.000.000 | 1 pemasukan `received` belum punya jurnal |
| `PRJ-04 (4c785961)` | completed / active | 11.500.000 | 10.950.971 | 549.029 | -10.950.971 | **-11.500.000** | 1 inc / 11.500.000 | 1 pemasukan `received` belum punya jurnal |
| `PRJ-05 (65e010fa)` | completed / active | 57.500.000 | 45.076.786 | 12.423.214 | -45.076.786 | **-57.500.000** | 1 inc / 57.500.000 | 1 pemasukan `received` belum punya jurnal |
| **Kitchen set Ghifari Purnama 2** | completed / active | 26.064.000 | 15.321.474 | **10.742.526** | **21.572.526** | **+10.830.000** | 0 | 1 orphan income (`+13 jt`) & 2 orphan cost (`-2,17 jt`), unreversed |
| `PRJ-07 (7eeab235)` | completed / active | 30.800.000 | 15.886.687 | 14.913.313 | 11.598.313 | **-3.315.000** | 0 | 4 orphan cost (`-2.820.000`) + selisih non-orphan `495.000` (48 line vs 47 JE) |
| `PRJ-08 (2c7ab272)` | completed / active | 11.770.000 | 9.071.300 | 2.698.700 | 0 | **-2.698.700** | 1 inc (5 jt), 1 cost (0) | 1 income belum sinkron + 5 orphan cost (`-2.338.000`) + tidak punya baris ledger bersih |
| `PRJ-09 (c450e276)` | completed / active | 0 | 0 | 0 | 0 | **0** | 0 | Cocok (Rp 0) |
| `PRJ-10 (b2c8eab8)` | active / active | 75.000.000 | 148.448.696 | -73.448.696 | -80.337.696 | **-6.889.000** | 0 | 26 orphan cost (`-25.377.750`) sebagian sdh dibalik oleh 14 reversal (`+18.488.750`) → sisa `-6.889.000` |
| `PRJ-11 (287006f9)` | completed / active | 30.243.000 | 17.003.480 | 13.239.520 | 8.377.540 | **-4.861.980** | 0 | 1 orphan income (`+15.243.000`) & 11 orphan cost (`-20.104.980`) |
| `PRJ-12 (09926f4d)` | completed / active | 41.365.000 | 33.123.570 | 8.241.430 | 8.241.430 | **0** | 0 | Cocok (Rp 0) |
| `PRJ-13 (b1094a7b)` | completed / active | 15.000.000 | 8.405.365 | 6.594.635 | 12.009.635 | **+5.415.000** | 0 | 2 orphan income (`+6.500.000`) & 2 orphan cost (`-1.085.000`) |
| `PRJ-14 (16c28b29)` | completed / active | 0 | 5.081.000 | -5.081.000 | -5.296.000 | **-215.000** | 0 | 2 orphan cost (`-215.000`) |
| `PRJ-15 (5d780d27)` | completed / active | 0 | 17.876.100 | -17.876.100 | -17.876.100 | **0** | 0 | Cocok (Rp 0), namun negatif (minus biaya tanpa pemasukan) |
| `PRJ-16 (5fac4469)` | active / active | 0 | 0 | 0 | 0 | **0** | 0 | Cocok (Rp 0) |
| `PRJ-17 (c39b169b)` | active / active | 63.645.000 | 55.484.110 | 8.160.890 | 8.160.890 | **0** | 0 | 4 orphan cost (`-2.886.000`) sudah persis dibalik oleh 4 jurnal `reversal` (`+2.886.000`) |
| `PRJ-18 (434dc3f9)` | cancelled / active | 0 | 0 | 0 | 0 | **0** | 0 | Cocok (Rp 0) |
| `PRJ-19 (11df7ffd)` | active / active | 0 | 0 | 0 | 0 | **0** | 0 | Cocok (Rp 0) |

---

## 4. Temuan Integritas Buku Besar & Hutang/Piutang

- **Keseimbangan Jurnal:** `0` jurnal tidak seimbang dari total `1.722` entri (`3.446` baris).
- **Jurnal Tanpa `reference_id`:** `0` pada `project_income` & `project_expense`; terdapat `1` jurnal `transfer` tanpa `reference_id` senilai `Rp 4.639.300`.
- **Jurnal Yatim di Luar Akun Kas Proyek:**
  - `65` jurnal `project_income` lama (`Rp 33.424.271`) tidak terikat ke akun kas proyek (bersifat historis/ambigu → wajib masuk daftar **Perlu Ditinjau Pemilik** tanpa menebak).
  - `1` jurnal `project_expense` (`Rp 5.000.000`) tidak terikat ke akun kas proyek.
- **Hutang & Piutang (`planner_payables`, `planner_receivables`, `planner_parties`):**
  - `planner_parties`: **`0` baris**.
  - `planner_payables`: **`1` baris** (`open`, `Rp 5.000.000`, `party_id = NULL`, memiliki `creditor_project_id`).
  - `planner_receivables`: **`56` baris** (`open`, total `Rp 14.110.256,68`, `paid_amount = 0`, seluruh `56` baris ber-`party_id = NULL`, `53/56` punya `due_date`, `56/56` punya `debtor_project_id`).
  - **Bug kode pada `receivableService.ts:91`:** `createReceivable` masih mengkredit akun legacy `'laba'` (`findSystemAccount(..., 'laba', 'periode')`), bukan akun pendapatan/kas yang semestinya.
  - **Input subjek bebas:** Form/service saat ini masih mengizinkan teks bebas (`creditor_name` / `debtor_name`) tanpa mewajibkan `party_id`.

---

## 5. Daftar Skema & Jalur Kode Aktif

- **Tabel Inti:** `planner_projects`, `planner_finance_accounts`, `planner_wallets`, `planner_journal_entries`, `planner_journal_lines`, `planner_journal_allocations`, `planner_project_incomes`, `planner_cost_realizations`, `planner_project_transfers`, `planner_parties`, `planner_payables`, `planner_receivables`, `planner_finance_period_snapshots`.
- **View Eksisting:** `planner_v_project_cash` (membaca `planner_wallets` + `planner_finance_accounts.current_balance`), `planner_v_party_debt`, `planner_v_party_debt_detail`.
- **Jalur Kas Halaman Proyek:** `apps/web/src/components/projects/v2/TabV2Keuangan.tsx`, `apps/web/src/lib/migration/project-normalize.ts`, `apps/web/src/services/financeV2/projectCloseService.ts`.
- **Jalur Kas Keuangan Bisnis:** `apps/web/src/pages/keuangan-bisnis/data/dbAdapter.ts`, `apps/web/src/pages/keuangan-bisnis/context/AppContext.tsx`, `apps/web/src/pages/keuangan-bisnis/pages/Dashboard.tsx`, `apps/web/src/pages/keuangan-bisnis/pages/Kas.tsx`.
- **Jalur Hutang/Piutang:** `apps/web/src/services/financeV2/payableService.ts`, `receivableService.ts`, `partyLedgerService.ts`, `apps/web/src/pages/keuangan-bisnis/pages/PiutangHutang.tsx`.
