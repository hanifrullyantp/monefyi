#!/usr/bin/env bash
# Terapkan migrasi tabel + pengerasan RLS planner_ai_lessons lewat Supabase Management API.
# Requires: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF (default zzwqfmdyncxbolestkqp)
set -euo pipefail

PROJECT_REF="${SUPABASE_PROJECT_REF:-zzwqfmdyncxbolestkqp}"
SQL_FILES=(
  "my-supabase-project/supabase/migrations/20261218120000_l_ai_lessons.sql"
  "my-supabase-project/supabase/migrations/20261219090000_l_ai_lessons_hardening.sql"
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

echo "==> Verifikasi policy planner_ai_lessons:"
VERIFY=$(node -e 'process.stdout.write(JSON.stringify({query:"select policyname, cmd, qual, with_check from pg_policies where schemaname=\x27public\x27 and tablename=\x27planner_ai_lessons\x27 order by policyname;"}))')
VRESP=$(curl -sS -X POST \
  "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$VERIFY")
echo "$VRESP"
