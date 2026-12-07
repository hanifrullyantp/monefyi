-- Rollback untuk migrasi 20261206100000_k1_ledger_truth_and_aggregation.sql
-- Catatan: Jurnal reklasifikasi yang sudah diposting tidak pernah dihapus (immutability guard);
-- rollback hanya memulihkan fungsi/indeks/default kolom DB ke kondisi pra-K1.

REVOKE ALL ON FUNCTION public.planner_finance_account_balance_drift(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.planner_finance_period_summary(uuid, date, date, uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.planner_finance_reclassify_legacy_laba(uuid, uuid, date) FROM authenticated;

DROP FUNCTION IF EXISTS public.planner_finance_account_balance_drift(uuid);
DROP FUNCTION IF EXISTS public.planner_finance_period_summary(uuid, date, date, uuid);
DROP FUNCTION IF EXISTS public.planner_finance_reclassify_legacy_laba(uuid, uuid, date);

DROP INDEX IF EXISTS idx_planner_journal_entries_org_date_id;

ALTER TABLE planner_projects
  ALTER COLUMN revenue_recognition_method SET DEFAULT 'termin';

ALTER TABLE planner_journal_entries DROP CONSTRAINT IF EXISTS planner_journal_entries_reference_type_check;
ALTER TABLE planner_journal_entries ADD CONSTRAINT planner_journal_entries_reference_type_check
  CHECK (reference_type IS NULL OR reference_type IN (
    'project_expense', 'project_income', 'opex', 'transfer', 'manual',
    'amortize', 'depreciation', 'opening',
    'project_close', 'payroll_disbursement', 'bon_disbursement', 'payroll_accrual', 'period_close',
    'reversal', 'payable_payment', 'receivable_receipt', 'dividend', 'f1_migration',
    'revenue_recognition'
  ));

