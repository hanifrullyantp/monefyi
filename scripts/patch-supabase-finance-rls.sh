#!/usr/bin/env bash
# Terapkan pengerasan RLS + verifikasi skema keuangan Froyek lewat Supabase Management API.
# Requires: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF (default zzwqfmdyncxbolestkqp)
set -euo pipefail

PROJECT_REF="${SUPABASE_ACCESS_TOKEN:+${SUPABASE_PROJECT_REF:-zzwqfmdyncxbolestkqp}}"
SQL_FILES=(
  "my-supabase-project/supabase/migrations/20261220100000_p_finance_rls_hardening.sql"
)

if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo "Error: set SUPABASE_ACCESS_TOKEN" >&2
  exit 1
fi

run_sql() {
  local sql_file="$1"
  if [[ ! -f "$sql_file" ]]; then
    echo "Error: file migrasi tidak ditemukan: $sql_file" >&2
    exit 1
  fi
  local body
  body=$(node -e 'const fs=require("fs");const sql=fs.readFileSync(process.argv[1],"utf8");process.stdout.write(JSON.stringify({query:sql}));' "$sql_file")
  local resp http_code resp_body
  resp=$(curl -sS -w "\n%{http_code}" -X POST \
    "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "$body")
  http_code=$(echo "$resp" | tail -1)
  resp_body=$(echo "$resp" | sed '$d')
  if [[ "$http_code" != "200" && "$http_code" != "201" ]]; then
    echo "Query gagal (${sql_file}) HTTP ${http_code}: ${resp_body}" >&2
    exit 1
  fi
  echo "OK: ${sql_file}"
}

for sql_file in "${SQL_FILES[@]}"; do
  echo "==> Menjalankan ${sql_file}..."
  run_sql "$sql_file"
done

echo "==> Verifikasi skema & RLS keuangan remote..."
VERIFY_QUERY=$(cat <<'SQL'
WITH finance_tables AS (
  SELECT unnest(ARRAY[
    'planner_finance_accounts','planner_journal_entries','planner_journal_lines',
    'planner_opex_categories','planner_opex_budgets','planner_opex_realizations',
    'planner_inventory_items','planner_fixed_assets','planner_prepaid_items',
    'planner_receivables','planner_payables','planner_investors','planner_investor_transactions',
    'planner_receivable_payments','planner_payable_payments','planner_parties',
    'planner_journal_attachments','planner_revenue_recognition_schedules',
    'planner_finance_review_queue','planner_org_tax_configs'
  ]) AS t
),
missing_tables AS (
  SELECT t FROM finance_tables WHERE to_regclass('public.' || t) IS NULL
),
legacy_policies AS (
  SELECT tablename || '.' || policyname AS p FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (SELECT t FROM finance_tables)
    AND (policyname LIKE '%\_all' OR policyname LIKE 'org_member_all_%')
),
missing_read_policies AS (
  SELECT ft.t FROM finance_tables ft
  WHERE ft.t NOT IN ('planner_journal_lines','planner_parties','planner_journal_attachments',
                     'planner_revenue_recognition_schedules','planner_finance_review_queue','planner_org_tax_configs')
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = ft.t
        AND (p.policyname LIKE 'finance\_read\_%' OR p.cmd = 'SELECT')
    )
),
anon_readable AS (
  SELECT ft.t FROM finance_tables ft
  WHERE to_regclass('public.' || ft.t) IS NOT NULL
    AND has_table_privilege('anon', 'public.' || ft.t, 'SELECT')
),
required_columns AS (
  SELECT * FROM (VALUES
    ('planner_payables', 'journal_entry_id'),
    ('planner_receivables', 'journal_entry_id'),
    ('planner_payroll_entries', 'journal_entry_id'),
    ('planner_payroll_entries', 'allocation_json'),
    ('planner_journal_lines', 'notes')
  ) AS rc(tbl, col)
),
missing_columns AS (
  SELECT rc.tbl || '.' || rc.col AS c FROM required_columns rc
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = rc.tbl AND c.column_name = rc.col
  )
)
SELECT json_build_object(
  'missing_tables', COALESCE((SELECT json_agg(t) FROM missing_tables), '[]'::json),
  'legacy_policies', COALESCE((SELECT json_agg(p) FROM legacy_policies), '[]'::json),
  'missing_read_policies', COALESCE((SELECT json_agg(t) FROM missing_read_policies), '[]'::json),
  'anon_readable_tables', COALESCE((SELECT json_agg(t) FROM anon_readable), '[]'::json),
  'missing_columns', COALESCE((SELECT json_agg(c) FROM missing_columns), '[]'::json),
  'role_rank_ok', (
    public.planner_role_rank('owner') > public.planner_role_rank('admin')
    AND public.planner_role_rank('admin') > public.planner_role_rank('finance')
    AND public.planner_role_rank('finance') >= public.planner_role_rank('manager')
    AND public.planner_role_rank('manager') > public.planner_role_rank('worker')
  )
) AS result;
SQL
)
VERIFY_BODY=$(node -e 'process.stdout.write(JSON.stringify({query:process.argv[1]}));' "$VERIFY_QUERY")
VRESP=$(curl -sS -X POST \
  "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$VERIFY_BODY")
echo "$VRESP"

node -e '
const raw = process.argv[1];
let rows;
try { rows = JSON.parse(raw); } catch (e) { console.error("Respons verifikasi bukan JSON:", raw.slice(0, 300)); process.exit(1); }
const res = Array.isArray(rows) && rows[0] && rows[0].result ? rows[0].result : rows[0]?.result || null;
if (!res) { console.error("Format respons verifikasi tidak dikenal:", raw.slice(0, 300)); process.exit(1); }
const problems = [];
for (const k of ["missing_tables","legacy_policies","missing_read_policies","anon_readable_tables","missing_columns"]) {
  if (Array.isArray(res[k]) && res[k].length > 0) problems.push(`${k}: ${res[k].join(", ")}`);
}
if (!res.role_rank_ok) problems.push("role_rank_ok=false");
if (problems.length) { console.error("VERIFIKASI GAGAL:\n- " + problems.join("\n- ")); process.exit(1); }
console.log("VERIFIKASI LULUS: skema keuangan lengkap, RLS keuangan terpasang, anon tidak punya akses baca.");
' "$VRESP"
