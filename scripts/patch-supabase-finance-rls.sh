#!/usr/bin/env bash
# ============================================================================
# Patch Supabase Finance RLS — 3 migrasi additive 2026-12-22
#
# Menerapkan tiga migrasi baru secara berurutan di dalam SATU transaksi:
#   1. 20261222100000_admin_content_publishes_updated_at.sql
#   2. 20261222110000_p_finance_rls_hardening_v2.sql
#   3. 20261222120000_chat_workspace_scope_guard.sql
#
# Migrasi lama Fase P sengaja TIDAK dijalankan ulang oleh runner ini.
# Migrasi tersebut sudah terpasang dan dilarang dieksekusi ulang; runner hanya
# menjaga hasil akhirnya lewat assertion fail-closed (legacy policy, tabel/
# kolom/policy hilang, akses anon, role rank, RLS org_id, updated_at + trigger,
# dan guard chat org_id/user_id).
#
# Transaction-aware: file migrasi boleh memiliki BEGIN/COMMIT top-level.
# Scanner kecil di bawah ini hanya mendeteksi token transaksi DI LUAR string,
# komentar, dan dollar-quote (mis. BEGIN/END di dalam DO $$ ... $$), lalu
# menormalisasinya agar seluruh bundle tetap satu transaksi atomik. ROLLBACK/
# ABORT top-level dan transaksi yang tidak seimbang ditolak sebelum dikirim.
#
# Idempoten: seluruh migrasi memakai IF NOT EXISTS / CREATE OR REPLACE /
# DROP ... IF EXISTS. Rerun tidak menghapus atau menimpa data yang ada.
#
# Usage:
#   SUPABASE_ACCESS_TOKEN=... [SUPABASE_PROJECT_REF=...] \
#     bash scripts/patch-supabase-finance-rls.sh
#   bash scripts/patch-supabase-finance-rls.sh --print-sql
#     (tanpa kredensial; cetak bundle SQL untuk inspeksi/uji lokal)
#
# Requires: node, curl.
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

MIGRATIONS=(
  "my-supabase-project/supabase/migrations/20261222100000_admin_content_publishes_updated_at.sql"
  "my-supabase-project/supabase/migrations/20261222110000_p_finance_rls_hardening_v2.sql"
  "my-supabase-project/supabase/migrations/20261222120000_chat_workspace_scope_guard.sql"
)

PRINT_SQL=0
case "${1:-}" in
  --print-sql|--dry-run)
    PRINT_SQL=1
    ;;
  "")
    ;;
  -h|--help)
    sed -n '2,40p' "${BASH_SOURCE[0]}"
    exit 0
    ;;
  *)
    echo "Error: argumen tidak dikenal: $1 (gunakan --print-sql atau tanpa argumen)" >&2
    exit 2
    ;;
esac

if [[ "${#MIGRATIONS[@]}" -ne 3 ]]; then
  echo "Error: runner harus memuat tepat 3 migrasi baru." >&2
  exit 1
fi

for migration in "${MIGRATIONS[@]}"; do
  if [[ ! -f "${migration}" ]]; then
    echo "Error: file migrasi tidak ditemukan: ${migration}" >&2
    exit 1
  fi
done

PROJECT_REF="${SUPABASE_PROJECT_REF:-zzwqfmdyncxbolestkqp}"

if [[ "${PRINT_SQL}" -eq 0 && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo "Error: set SUPABASE_ACCESS_TOKEN (atau jalankan --print-sql tanpa kredensial)" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/froyek-finance-rls.XXXXXX")"
cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

BUNDLE="${TMP_DIR}/apply.sql"
RESPONSE_FILE="${TMP_DIR}/response.json"

build_bundle() {
  {
    printf '%s\n' '-- Bundle dibuat oleh scripts/patch-supabase-finance-rls.sh'
    printf '%s\n' '-- Tiga migrasi additive + assertion fail-closed dalam satu transaksi.'
    printf '%s\n' '-- Migrasi legacy Fase P tidak dijalankan ulang.'
    printf '%s\n' 'BEGIN;'

    # Normalisasi BEGIN/COMMIT top-level lalu gabungkan migrasi berurutan.
    node - "${MIGRATIONS[@]}" <<'NODE'
const fs = require('fs');

function maskRange(sql, start, end) {
  const middle = sql.slice(start, end).replace(/[^\n]/g, ' ');
  return sql.slice(0, start) + middle + sql.slice(end);
}

function firstKeyword(statement) {
  let text = statement;
  for (;;) {
    const before = text;
    text = text.replace(/^\s+/, '');
    if (text.startsWith('--')) {
      const newline = text.indexOf('\n');
      text = newline === -1 ? '' : text.slice(newline + 1);
      continue;
    }
    if (text.startsWith('/*')) {
      let depth = 0;
      let index = 0;
      for (; index < text.length; index += 1) {
        if (text[index] === '/' && text[index + 1] === '*') {
          depth += 1;
          index += 1;
        } else if (text[index] === '*' && text[index + 1] === '/') {
          depth -= 1;
          index += 1;
          if (depth === 0) {
            index += 1;
            break;
          }
        }
      }
      text = text.slice(index);
      continue;
    }
    if (text === before) break;
  }
  const match = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(text);
  return match ? match[0].toUpperCase() : '';
}

function normalizeTopLevelTransactions(sql, file) {
  const controls = [];
  let statementStart = 0;
  let index = 0;

  while (index < sql.length) {
    const char = sql[index];

    if (char === '-' && sql[index + 1] === '-') {
      const newline = sql.indexOf('\n', index + 2);
      index = newline === -1 ? sql.length : newline + 1;
      continue;
    }

    if (char === '/' && sql[index + 1] === '*') {
      let depth = 1;
      index += 2;
      while (index < sql.length && depth > 0) {
        if (sql[index] === '/' && sql[index + 1] === '*') {
          depth += 1;
          index += 2;
        } else if (sql[index] === '*' && sql[index + 1] === '/') {
          depth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
      if (depth !== 0) {
        throw new Error(`${file}: komentar blok tidak tertutup`);
      }
      continue;
    }

    if (char === "'") {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === "'") {
          if (sql[index + 1] === "'") {
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    if (char === '"') {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === '"') {
          if (sql[index + 1] === '"') {
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    if (char === '$') {
      const match = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(sql.slice(index));
      if (match) {
        const tag = match[0];
        const end = sql.indexOf(tag, index + tag.length);
        if (end === -1) {
          throw new Error(`${file}: dollar-quote ${tag} tidak tertutup`);
        }
        index = end + tag.length;
        continue;
      }
    }

    if (char === ';') {
      const keyword = firstKeyword(sql.slice(statementStart, index));
      if (['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE'].includes(keyword)) {
        controls.push({ keyword, start: statementStart, end: index + 1 });
      }
      statementStart = index + 1;
    }

    index += 1;
  }

  const tailKeyword = firstKeyword(sql.slice(statementStart));
  if (['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE'].includes(tailKeyword)) {
    controls.push({ keyword: tailKeyword, start: statementStart, end: sql.length });
  }

  let beginCount = 0;
  let endCount = 0;
  for (const control of controls) {
    if (control.keyword === 'ROLLBACK' || control.keyword === 'ABORT') {
      throw new Error(`${file}: ${control.keyword} top-level tidak diizinkan dalam bundle atomik`);
    }
    if (control.keyword === 'SAVEPOINT' || control.keyword === 'RELEASE') {
      throw new Error(`${file}: ${control.keyword} top-level tidak diizinkan dalam bundle atomik`);
    }
    if (control.keyword === 'BEGIN' || control.keyword === 'START') {
      beginCount += 1;
    } else if (control.keyword === 'COMMIT' || control.keyword === 'END') {
      endCount += 1;
    }
  }

  if (beginCount !== endCount) {
    throw new Error(
      `${file}: transaksi top-level tidak seimbang (BEGIN=${beginCount}, COMMIT/END=${endCount})`,
    );
  }

  let normalized = sql;
  for (const control of controls.sort((a, b) => b.start - a.start)) {
    normalized = maskRange(normalized, control.start, control.end);
  }
  return normalized;
}

for (const file of process.argv.slice(2)) {
  const sql = fs.readFileSync(file, 'utf8');
  const normalized = normalizeTopLevelTransactions(sql, file);
  process.stdout.write(`\n-- ===== MIGRASI: ${file} =====\n`);
  process.stdout.write(normalized);
  if (!normalized.endsWith('\n')) process.stdout.write('\n');
  process.stdout.write(`-- ===== SELESAI: ${file} =====\n`);
}
NODE

    printf '\n%s\n' '-- ===== ASSERTION FAIL-CLOSED ====='
    cat <<'SQL'
CREATE TEMP TABLE _finance_rls_assertions (
  missing_tables jsonb NOT NULL,
  legacy_policies jsonb NOT NULL,
  missing_read_policies jsonb NOT NULL,
  anon_readable_tables jsonb NOT NULL,
  anon_privileged_tables jsonb NOT NULL,
  missing_columns jsonb NOT NULL,
  rls_disabled_tables jsonb NOT NULL,
  role_rank_ok boolean NOT NULL,
  role_check_ok boolean NOT NULL,
  updated_at_column_ok boolean NOT NULL,
  updated_at_nulls bigint NOT NULL,
  updated_at_trigger_ok boolean NOT NULL,
  updated_at_index_ok boolean NOT NULL,
  chat_guard_function_ok boolean NOT NULL,
  chat_session_trigger_ok boolean NOT NULL,
  chat_message_trigger_ok boolean NOT NULL
) ON COMMIT DROP;

INSERT INTO _finance_rls_assertions
WITH finance_tables AS (
  SELECT unnest(ARRAY[
    'planner_finance_accounts','planner_journal_entries','planner_journal_lines',
    'planner_journal_allocations','planner_journal_attachments','planner_parties','planner_wallets',
    'planner_opex_categories','planner_opex_budgets','planner_opex_realizations',
    'planner_inventory_items','planner_fixed_assets','planner_prepaid_items',
    'planner_receivables','planner_payables','planner_investors','planner_investor_transactions',
    'planner_receivable_payments','planner_payable_payments','planner_revenue_recognition_schedules',
    'planner_finance_review_queue','planner_org_tax_configs','planner_financing_loans',
    'planner_finance_period_snapshots','planner_finance_report_runs',
    'planner_finance_revenue_forecasts','planner_finance_reminders','planner_project_transfers'
  ]) AS t
),
missing_tables AS (
  SELECT t FROM finance_tables WHERE to_regclass('public.' || t) IS NULL
),
legacy_policies AS (
  SELECT tablename || '.' || policyname AS p FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (SELECT t FROM finance_tables)
    AND policyname NOT LIKE 'finance\_%'
),
missing_read_policies AS (
  SELECT ft.t FROM finance_tables ft
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = ft.t
      AND p.policyname = 'finance_read_' || ft.t
  )
),
anon_readable AS (
  SELECT ft.t FROM finance_tables ft
  WHERE to_regclass('public.' || ft.t) IS NOT NULL
    AND has_table_privilege('anon', 'public.' || ft.t, 'SELECT')
),
anon_privileged AS (
  SELECT ft.t FROM finance_tables ft
  WHERE to_regclass('public.' || ft.t) IS NOT NULL
    AND has_table_privilege(
      'anon',
      'public.' || ft.t,
      'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
    )
),
rls_disabled AS (
  SELECT ft.t FROM finance_tables ft
  WHERE to_regclass('public.' || ft.t) IS NOT NULL
    AND NOT (
      SELECT c.relrowsecurity
      FROM pg_class c
      WHERE c.oid = to_regclass('public.' || ft.t)
    )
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
),
updated_at_column AS (
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'admin_content_publishes'
      AND c.column_name = 'updated_at'
      AND c.data_type = 'timestamp with time zone'
      AND c.is_nullable = 'NO'
      AND c.column_default IS NOT NULL
  ) AS ok
),
updated_at_nulls AS (
  SELECT count(*) AS n
  FROM public.admin_content_publishes
  WHERE updated_at IS NULL
),
updated_at_trigger AS (
  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = tg.tgfoid
    WHERE n.nspname = 'public'
      AND c.relname = 'admin_content_publishes'
      AND tg.tgname = 'trg_admin_content_publishes_set_updated_at'
      AND NOT tg.tgisinternal
      AND tg.tgenabled <> 'D'
      AND p.proname = 'set_updated_at'
      AND position('BEFORE UPDATE' in pg_get_triggerdef(tg.oid)) > 0
  ) AS ok
),
updated_at_index AS (
  SELECT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'admin_content_publishes'
      AND indexname = 'idx_admin_content_publishes_status_updated_at'
  ) AS ok
),
chat_guard_function AS (
  SELECT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'planner_guard_chat_scope'
      AND lower(p.prosrc) LIKE '%new.org_id is distinct from old.org_id%'
      AND lower(p.prosrc) LIKE '%new.user_id is distinct from old.user_id%'
  ) AS ok
),
chat_session_trigger AS (
  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = tg.tgfoid
    WHERE n.nspname = 'public'
      AND c.relname = 'planner_agent_chat_sessions'
      AND tg.tgname = 'trg_planner_agent_chat_sessions_scope_guard'
      AND NOT tg.tgisinternal
      AND tg.tgenabled <> 'D'
      AND p.proname = 'planner_guard_chat_scope'
      AND position('BEFORE UPDATE' in pg_get_triggerdef(tg.oid)) > 0
  ) AS ok
),
chat_message_trigger AS (
  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = tg.tgfoid
    WHERE n.nspname = 'public'
      AND c.relname = 'planner_agent_chat_messages'
      AND tg.tgname = 'trg_planner_agent_chat_messages_scope_guard'
      AND NOT tg.tgisinternal
      AND tg.tgenabled <> 'D'
      AND p.proname = 'planner_guard_chat_scope'
      AND position('BEFORE UPDATE' in pg_get_triggerdef(tg.oid)) > 0
  ) AS ok
),
role_rank AS (
  SELECT (
    public.planner_role_rank('owner') > public.planner_role_rank('admin')
    AND public.planner_role_rank('admin') > public.planner_role_rank('finance')
    AND public.planner_role_rank('finance') >= public.planner_role_rank('manager')
    AND public.planner_role_rank('manager') > public.planner_role_rank('worker')
  ) AS ok
),
role_check AS (
  SELECT CASE
    WHEN to_regclass('public.planner_org_members') IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM pg_constraint con
      JOIN pg_class c ON c.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'planner_org_members'
        AND con.conname = 'planner_org_members_role_check'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) LIKE '%owner%'
        AND pg_get_constraintdef(con.oid) LIKE '%admin%'
        AND pg_get_constraintdef(con.oid) LIKE '%manager%'
        AND pg_get_constraintdef(con.oid) LIKE '%finance%'
        AND pg_get_constraintdef(con.oid) LIKE '%worker%'
    )
  END AS ok
)
SELECT
  COALESCE((SELECT jsonb_agg(t ORDER BY t) FROM missing_tables), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(p ORDER BY p) FROM legacy_policies), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(t ORDER BY t) FROM missing_read_policies), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(t ORDER BY t) FROM anon_readable), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(t ORDER BY t) FROM anon_privileged), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(c ORDER BY c) FROM missing_columns), '[]'::jsonb),
  COALESCE((SELECT jsonb_agg(t ORDER BY t) FROM rls_disabled), '[]'::jsonb),
  (SELECT ok FROM role_rank),
  (SELECT ok FROM role_check),
  (SELECT ok FROM updated_at_column),
  (SELECT n FROM updated_at_nulls),
  (SELECT ok FROM updated_at_trigger),
  (SELECT ok FROM updated_at_index),
  (SELECT ok FROM chat_guard_function),
  (SELECT ok FROM chat_session_trigger),
  (SELECT ok FROM chat_message_trigger);

DO $$
DECLARE
  r record;
  problems text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO r FROM _finance_rls_assertions;

  IF r.missing_tables <> '[]'::jsonb THEN
    problems := problems || ('missing_tables=' || r.missing_tables::text);
  END IF;
  IF r.legacy_policies <> '[]'::jsonb THEN
    problems := problems || ('legacy_policies=' || r.legacy_policies::text);
  END IF;
  IF r.missing_read_policies <> '[]'::jsonb THEN
    problems := problems || ('missing_read_policies=' || r.missing_read_policies::text);
  END IF;
  IF r.anon_readable_tables <> '[]'::jsonb THEN
    problems := problems || ('anon_readable_tables=' || r.anon_readable_tables::text);
  END IF;
  IF r.anon_privileged_tables <> '[]'::jsonb THEN
    problems := problems || ('anon_privileged_tables=' || r.anon_privileged_tables::text);
  END IF;
  IF r.missing_columns <> '[]'::jsonb THEN
    problems := problems || ('missing_columns=' || r.missing_columns::text);
  END IF;
  IF r.rls_disabled_tables <> '[]'::jsonb THEN
    problems := problems || ('rls_disabled_tables=' || r.rls_disabled_tables::text);
  END IF;
  IF NOT r.role_rank_ok THEN
    problems := problems || 'role_rank_ok=false';
  END IF;
  IF NOT r.role_check_ok THEN
    problems := problems || 'role_check_ok=false';
  END IF;
  IF NOT r.updated_at_column_ok THEN
    problems := problems || 'updated_at_column_ok=false';
  END IF;
  IF r.updated_at_nulls <> 0 THEN
    problems := problems || ('updated_at_nulls=' || r.updated_at_nulls::text);
  END IF;
  IF NOT r.updated_at_trigger_ok THEN
    problems := problems || 'updated_at_trigger_ok=false';
  END IF;
  IF NOT r.updated_at_index_ok THEN
    problems := problems || 'updated_at_index_ok=false';
  END IF;
  IF NOT r.chat_guard_function_ok THEN
    problems := problems || 'chat_guard_function_ok=false';
  END IF;
  IF NOT r.chat_session_trigger_ok THEN
    problems := problems || 'chat_session_trigger_ok=false';
  END IF;
  IF NOT r.chat_message_trigger_ok THEN
    problems := problems || 'chat_message_trigger_ok=false';
  END IF;

  IF cardinality(problems) > 0 THEN
    RAISE EXCEPTION 'finance_rls_assertion_failed: %', array_to_string(problems, '; ')
      USING ERRCODE = 'P0001',
            HINT = 'Transaksi dibatalkan; tidak ada perubahan yang di-commit.';
  END IF;
END $$;

SELECT to_jsonb(a) AS result FROM _finance_rls_assertions a;
SQL

    printf '%s\n' 'COMMIT;'
  } > "${BUNDLE}"
}

build_bundle

if [[ "${PRINT_SQL}" -eq 1 ]]; then
  cat "${BUNDLE}"
  exit 0
fi

echo "==> Menerapkan 3 migrasi baru secara atomik (legacy tidak dijalankan ulang)..."

BODY="$(node -e 'const fs=require("fs");const sql=fs.readFileSync(process.argv[1],"utf8");process.stdout.write(JSON.stringify({query:sql}));' "${BUNDLE}")"

HTTP_CODE="$(curl -sS -o "${RESPONSE_FILE}" -w '%{http_code}' -X POST \
  "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "${BODY}")"

if [[ "${HTTP_CODE}" != "200" && "${HTTP_CODE}" != "201" ]]; then
  echo "Query gagal HTTP ${HTTP_CODE}." >&2
  cat "${RESPONSE_FILE}" >&2
  exit 1
fi

echo "OK: 3 migrasi diterapkan dalam satu transaksi."
cat "${RESPONSE_FILE}"

node -e '
const fs = require("fs");
const raw = fs.readFileSync(process.argv[1], "utf8");
let parsed;
try {
  parsed = JSON.parse(raw);
} catch (error) {
  console.error("Respons verifikasi bukan JSON:", raw.slice(0, 300));
  process.exit(1);
}

function findResult(value) {
  if (value === null || typeof value !== "object") return null;
  if (!Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, "missing_tables")) {
    return value;
  }
  if (!Array.isArray(value) && value.result && typeof value.result === "object") {
    const nested = findResult(value.result);
    if (nested) return nested;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = findResult(item);
      if (nested) return nested;
    }
  } else {
    for (const item of Object.values(value)) {
      const nested = findResult(item);
      if (nested) return nested;
    }
  }
  return null;
}

const result = findResult(parsed);
if (!result) {
  console.error("Format respons verifikasi tidak dikenal:", raw.slice(0, 300));
  process.exit(1);
}

const problems = [];
for (const key of [
  "missing_tables",
  "legacy_policies",
  "missing_read_policies",
  "anon_readable_tables",
  "anon_privileged_tables",
  "missing_columns",
  "rls_disabled_tables",
]) {
  if (Array.isArray(result[key]) && result[key].length > 0) {
    problems.push(`${key}: ${result[key].join(", ")}`);
  }
}
for (const key of [
  "role_rank_ok",
  "role_check_ok",
  "updated_at_column_ok",
  "updated_at_trigger_ok",
  "updated_at_index_ok",
  "chat_guard_function_ok",
  "chat_session_trigger_ok",
  "chat_message_trigger_ok",
]) {
  if (result[key] !== true) problems.push(`${key}=false`);
}
if (result.updated_at_nulls !== 0) {
  problems.push(`updated_at_nulls=${String(result.updated_at_nulls)}`);
}

if (problems.length > 0) {
  console.error("VERIFIKASI GAGAL:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("VERIFIKASI LULUS: legacy/missing/anon/role bersih, RLS org_id aktif, updated_at+trigger aktif, guard chat org_id/user_id aktif.");
' "${RESPONSE_FILE}"
