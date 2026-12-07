-- =============================================================================
-- FROYEK FINANCE V2 — SKRIP DIAGNOSIS PRODUKSI (100% BACA-SAJA / READ-ONLY)
-- Tujuan: Menemukan akar angka minus & selisih laporan di DB produksi.
-- Keamanan: HANYA SELECT (tanpa INSERT/UPDATE/DELETE/DDL). Aman di SQL Editor.
-- =============================================================================

-- (0) STATUS MIGRASI: F0-G10 (20261124*) & Post-G10 (20261127* - 20261203*) vs schema_migrations
WITH expected_migrations(version, label) AS (
  VALUES
    ('20261124100000', 'F0 accounting correctness'),
    ('20261124120000', 'F1 COA & dimensions'),
    ('20261124140000', 'G0-1 real F1 migration'),
    ('20261124141000', 'G0-3 account taxonomy'),
    ('20261124142000', 'G0-4 immutability guard'),
    ('20261124143000', 'G0-2 RPC F1 accounts'),
    ('20261124144000', 'G0-5 revenue recognition'),
    ('20261124145000', 'G0-6 party_id & interproject loans'),
    ('20261124150000', 'G1-1 journal attachments'),
    ('20261124151000', 'G1-2 bank reconciliation'),
    ('20261124160000', 'G2 proactive reminders & audit'),
    ('20261124170000', 'G4 CFO tax config & loans'),
    ('20261124180000', 'G5 trust autonomy governance'),
    ('20261124190000', 'G8 HRD project labor accrual'),
    ('20261124193000', 'G7 unified feedback events'),
    ('20261124200000', 'G10 channel gateway proactive'),
    ('20261127000000', 'Agent semantic search (pgvector)'),
    ('20261127010000', 'RAB schema'),
    ('20261201000000', 'RAB app state RLS'),
    ('20261202000000', 'RAB price tables'),
    ('20261202103915', 'Midtrans default payment'),
    ('20261202140000', 'Optimize disk IO indexes & triggers'),
    ('20261202153000', 'Lockdown public RLS & RPC grants'),
    ('20261203143500', 'Expand PDF template checks')
)
SELECT
  '0_schema_migrations' AS check_name,
  e.version,
  e.label,
  CASE WHEN sm.version IS NOT NULL THEN 'TERPASANG' ELSE 'BELUM_TERPASANG' END AS status
FROM expected_migrations e
LEFT JOIN supabase_migrations.schema_migrations sm ON sm.version = e.version
ORDER BY e.version;

-- (1) JURNAL TIDAK SEIMBANG (SUM(debit) <> SUM(credit))
SELECT
  '1_unbalanced_journals' AS check_name,
  je.org_id,
  je.id AS journal_id,
  je.entry_date,
  je.reference_type,
  je.description,
  COALESCE(SUM(jl.debit), 0) AS total_debit,
  COALESCE(SUM(jl.credit), 0) AS total_credit,
  COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0) AS selisih_rupiah
FROM planner_journal_entries je
LEFT JOIN planner_journal_lines jl ON jl.journal_id = je.id
GROUP BY je.org_id, je.id, je.entry_date, je.reference_type, je.description
HAVING ABS(COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0)) > 0.009
ORDER BY je.entry_date DESC, ABS(COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0)) DESC;

-- (2) BARIS JURNAL TANPA AKUN VALID (orphan account_id / beda org_id)
SELECT
  '2_journal_lines_invalid_account' AS check_name,
  je.org_id,
  je.id AS journal_id,
  je.entry_date,
  jl.id AS line_id,
  jl.account_id,
  a.org_id AS account_org_id,
  jl.debit,
  jl.credit
FROM planner_journal_lines jl
JOIN planner_journal_entries je ON je.id = jl.journal_id
LEFT JOIN planner_finance_accounts a ON a.id = jl.account_id
WHERE a.id IS NULL OR a.org_id <> je.org_id
ORDER BY je.entry_date DESC;

-- (3) AKUN TIPE 'laba' LEGACY YANG MASIH BERSALDO NON-NOL
SELECT
  '3_legacy_laba_nonzero' AS check_name,
  a.org_id,
  a.id AS account_id,
  a.name,
  a.subtype,
  a.category,
  a.current_balance
FROM planner_finance_accounts a
WHERE a.type = 'laba'
  AND ABS(COALESCE(a.current_balance, 0)) > 0.009
ORDER BY ABS(a.current_balance) DESC;

-- (4) BIAYA & PEMASUKAN PROYEK AKTIF TANPA JOURNAL_ENTRY_ID
SELECT
  '4_source_without_journal' AS check_name,
  'cost_realization' AS source_table,
  p.org_id,
  c.project_id,
  c.id AS source_id,
  c.date::text AS tx_date,
  c.status,
  c.amount AS nominal_rupiah,
  c.description
FROM planner_cost_realizations c
JOIN planner_projects p ON p.id = c.project_id
WHERE c.journal_entry_id IS NULL
  AND COALESCE(c.deleted_at IS NULL, true)
  AND COALESCE(c.status, 'recorded') NOT IN ('cancelled', 'dividend')
UNION ALL
SELECT
  '4_source_without_journal' AS check_name,
  'project_income' AS source_table,
  p.org_id,
  i.project_id,
  i.id AS source_id,
  i.date::text AS tx_date,
  i.status,
  i.amount AS nominal_rupiah,
  i.description
FROM planner_project_incomes i
JOIN planner_projects p ON p.id = i.project_id
WHERE i.journal_entry_id IS NULL
  AND COALESCE(i.deleted_at IS NULL, true)
  AND COALESCE(i.status, 'received') <> 'cancelled'
ORDER BY tx_date DESC;

-- (5) HPP 'hpp_uncategorized' (BELUM TERKATEGORISASI KE MATERIAL/LABOR/EQUIPMENT/OVERHEAD)
SELECT
  '5_hpp_uncategorized' AS check_name,
  je.org_id,
  COALESCE(jl.project_id, a.project_id) AS project_id,
  COUNT(*) AS line_count,
  SUM(CASE WHEN jl.needs_review THEN 1 ELSE 0 END) AS needs_review_count,
  ROUND(SUM(jl.debit - jl.credit)) AS net_rupiah
FROM planner_journal_lines jl
JOIN planner_journal_entries je ON je.id = jl.journal_id
JOIN planner_finance_accounts a ON a.id = jl.account_id
WHERE a.type = 'hpp_uncategorized'
GROUP BY je.org_id, COALESCE(jl.project_id, a.project_id)
HAVING ROUND(SUM(jl.debit - jl.credit)) <> 0
ORDER BY ABS(SUM(jl.debit - jl.credit)) DESC;

-- (6) KAS PROYEK / KAS BISNIS BERSALDO NEGATIF PER AKUN
SELECT
  '6_negative_kas_accounts' AS check_name,
  a.org_id,
  a.id AS account_id,
  a.name AS account_name,
  a.project_id,
  p.name AS project_name,
  a.current_balance
FROM planner_finance_accounts a
LEFT JOIN planner_projects p ON p.id = a.project_id
WHERE a.type = 'kas'
  AND a.current_balance < 0
ORDER BY a.current_balance ASC;

-- (7) UANG MUKA KLIEN TAK TERAKUI VS BIAYA HPP TEREALISASI PER PROYEK (PENJELAS MINUS AKUNTANSI)
WITH proj_ledger AS (
  SELECT
    je.org_id,
    COALESCE(jl.project_id, a.project_id) AS project_id,
    SUM(CASE WHEN a.type = 'uang_muka_klien' THEN jl.credit - jl.debit ELSE 0 END) AS dp_belum_terakui,
    SUM(CASE WHEN a.type = 'pendapatan_proyek' THEN jl.credit - jl.debit ELSE 0 END) AS pendapatan_terakui,
    SUM(CASE WHEN a.type LIKE 'hpp\_%' ESCAPE '\' THEN jl.debit - jl.credit ELSE 0 END) AS hpp_terealisasi
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  JOIN planner_finance_accounts a ON a.id = jl.account_id
  WHERE COALESCE(je.reference_type, '') NOT IN ('period_close', 'project_close', 'dividend')
  GROUP BY je.org_id, COALESCE(jl.project_id, a.project_id)
)
SELECT
  '7_unrecognized_dp_vs_hpp' AS check_name,
  pl.org_id,
  pl.project_id,
  p.name AS project_name,
  p.revenue_recognition_method,
  p.progress_pct,
  ROUND(pl.dp_belum_terakui) AS dp_belum_terakui_rp,
  ROUND(pl.pendapatan_terakui) AS pendapatan_terakui_rp,
  ROUND(pl.hpp_terealisasi) AS hpp_terealisasi_rp,
  ROUND(pl.pendapatan_terakui - pl.hpp_terealisasi) AS laba_akuntansi_rp,
  ROUND((pl.pendapatan_terakui + pl.dp_belum_terakui) - pl.hpp_terealisasi) AS posisi_kas_kasar_dp_rp
FROM proj_ledger pl
LEFT JOIN planner_projects p ON p.id = pl.project_id
WHERE pl.project_id IS NOT NULL
  AND (pl.dp_belum_terakui <> 0 OR pl.hpp_terealisasi <> 0)
ORDER BY (pl.pendapatan_terakui - pl.hpp_terealisasi) ASC;

-- (8) SELISIH current_balance VS REPLAY JURNAL PENUH PER AKUN
WITH replay AS (
  SELECT
    je.org_id,
    jl.account_id,
    SUM(jl.debit) AS sum_debit,
    SUM(jl.credit) AS sum_credit
  FROM planner_journal_lines jl
  JOIN planner_journal_entries je ON je.id = jl.journal_id
  GROUP BY je.org_id, jl.account_id
)
SELECT
  '8_current_balance_vs_replay' AS check_name,
  a.org_id,
  a.id AS account_id,
  a.name AS account_name,
  a.type,
  a.category,
  ROUND(a.current_balance) AS current_balance_rp,
  ROUND(
    CASE
      WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.sum_debit, 0) - COALESCE(r.sum_credit, 0)
      ELSE COALESCE(r.sum_credit, 0) - COALESCE(r.sum_debit, 0)
    END
  ) AS replay_balance_rp,
  ROUND(
    a.current_balance - CASE
      WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.sum_debit, 0) - COALESCE(r.sum_credit, 0)
      ELSE COALESCE(r.sum_credit, 0) - COALESCE(r.sum_debit, 0)
    END
  ) AS drift_rp
FROM planner_finance_accounts a
LEFT JOIN replay r ON r.account_id = a.id AND r.org_id = a.org_id
WHERE ABS(
  a.current_balance - CASE
    WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.sum_debit, 0) - COALESCE(r.sum_credit, 0)
    ELSE COALESCE(r.sum_credit, 0) - COALESCE(r.sum_debit, 0)
  END
) > 0.5
ORDER BY ABS(
  a.current_balance - CASE
    WHEN a.category IN ('aktiva', 'beban') THEN COALESCE(r.sum_debit, 0) - COALESCE(r.sum_credit, 0)
    ELSE COALESCE(r.sum_credit, 0) - COALESCE(r.sum_debit, 0)
  END
) DESC;

-- (9) ANOMALI TANGGAL BATAS BULAN (entry_date UTC vs WIB Asia/Jakarta 23:30-00:30)
SELECT
  '9_month_boundary_utc_vs_wib' AS check_name,
  je.org_id,
  je.id AS journal_id,
  je.reference_type,
  je.entry_date,
  (je.created_at AT TIME ZONE 'UTC')::date AS created_utc_date,
  (je.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_wib_date,
  to_char(je.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS') AS created_wib_ts,
  je.total_amount,
  je.description
FROM planner_journal_entries je
WHERE to_char(je.entry_date, 'YYYY-MM') <> to_char((je.created_at AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM')
  AND (je.created_at AT TIME ZONE 'UTC')::date = je.entry_date
  AND extract(hour FROM (je.created_at AT TIME ZONE 'Asia/Jakarta')) BETWEEN 0 AND 6
ORDER BY je.created_at DESC
LIMIT 100;

