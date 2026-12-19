#!/usr/bin/env bash
# Terapkan migrasi 20261219090000_l_ai_lessons_hardening.sql lewat Supabase Management API.
# Requires: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF (default zzwqfmdyncxbolestkqp)
set -euo pipefail

PROJECT_REF="${SUPABASE_PROJECT_REF:-zzwqfmdyncxbolestkqp}"
SQL_FILE="my-supabase-project/supabase/migrations/20261219090000_l_ai_lessons_hardening.sql"

if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo "Error: set SUPABASE_ACCESS_TOKEN" >&2
  exit 1
fi

if [[ ! -f "$SQL_FILE" ]]; then
  echo "Error: file migrasi tidak ditemukan: $SQL_FILE" >&2
  exit 1
fi

BODY=$(node -e 'const fs=require("fs");const sql=fs.readFileSync(process.argv[1],"utf8");process.stdout.write(JSON.stringify({query:sql}));' "$SQL_FILE")

echo "==> Menjalankan migrasi RLS planner_ai_lessons..."
RESP=$(curl -sS -w "\n%{http_code}" -X POST \
  "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$BODY")

HTTP_CODE=$(echo "$RESP" | tail -1)
RESP_BODY=$(echo "$RESP" | sed '$d')

if [[ "$HTTP_CODE" != "200" && "$HTTP_CODE" != "201" ]]; then
  echo "Query gagal HTTP ${HTTP_CODE}: ${RESP_BODY}" >&2
  exit 1
fi

echo "==> Verifikasi policy planner_ai_lessons:"
VERIFY=$(node -e 'process.stdout.write(JSON.stringify({query:"select policyname, cmd, qual, with_check from pg_policies where schemaname=\x27public\x27 and tablename=\x27planner_ai_lessons\x27 order by policyname;"}))')
VRESP=$(curl -sS -X POST \
  "https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$VERIFY")
echo "$VRESP"
