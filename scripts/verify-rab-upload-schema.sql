-- Skrip Verifikator Read-Only Skema Unggahan RAB & Persetujuan Korpus (Fase U0)
-- Hanya berisi query SELECT (nol operasi tulis maupun perubahan skema).
-- Jalankan di Supabase SQL Editor setelah migrasi 20261207120000_rab_upload_and_corpus_consent.sql diterapkan.

-- 1. Ringkasan gerbang verifikasi skema, RLS, trigger, RPC, bucket, & pencabutan anon
WITH expected_tables(table_name) AS (
  VALUES
    ('rab_upload'),
    ('rab_upload_item'),
    ('rab_upload_analysis'),
    ('rab_corpus_consent'),
    ('rab_corpus_candidate'),
    ('rab_corpus_audit_log')
),
table_checks AS (
  SELECT
    et.table_name,
    (c.oid IS NOT NULL) AS exists_in_public,
    COALESCE(c.relrowsecurity, false) AS relrowsecurity_enabled,
    (
      SELECT COUNT(*)
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = et.table_name
    ) AS policy_count,
    (
      c.oid IS NOT NULL AND (
        has_table_privilege('anon', format('public.%I', et.table_name), 'SELECT')
        OR has_table_privilege('anon', format('public.%I', et.table_name), 'INSERT')
        OR has_table_privilege('anon', format('public.%I', et.table_name), 'UPDATE')
        OR has_table_privilege('anon', format('public.%I', et.table_name), 'DELETE')
      )
    ) AS anon_has_any_privilege
  FROM expected_tables et
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = et.table_name AND c.relkind = 'r'
),
expected_triggers(trigger_name, table_name) AS (
  VALUES
    ('trg_rab_corpus_candidate_immutable_split', 'rab_corpus_candidate'),
    ('trg_rab_corpus_candidate_guard_aktif', 'rab_corpus_candidate'),
    ('trg_rab_consent_revoke_cascade', 'rab_corpus_consent')
),
trigger_checks AS (
  SELECT
    COUNT(*) FILTER (WHERE t.oid IS NOT NULL AND NOT t.tgenabled = 'D') AS active_triggers
  FROM expected_triggers et
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = et.table_name
  LEFT JOIN pg_trigger t ON t.tgrelid = c.oid AND t.tgname = et.trigger_name AND NOT t.tgisinternal
),
expected_rpcs(func_name) AS (
  VALUES
    ('admin_view_rab_corpus_candidate'),
    ('admin_moderate_rab_corpus_candidate')
),
rpc_checks AS (
  SELECT
    COUNT(*) FILTER (
      WHERE p.oid IS NOT NULL
        AND p.prosecdef = false
        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    ) AS valid_invoker_rpcs
  FROM expected_rpcs er
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_proc p ON p.pronamespace = n.oid AND p.proname = er.func_name
),
bucket_checks AS (
  SELECT
    COUNT(*) FILTER (
      WHERE b.id = 'rab-uploads-private'
        AND b.public = false
        AND b.file_size_limit = 15728640
    ) AS valid_private_bucket,
    (
      SELECT COUNT(*)
      FROM pg_policies p
      WHERE p.schemaname = 'storage'
        AND p.tablename = 'objects'
        AND p.policyname LIKE 'rab_uploads_private_%'
    ) AS storage_policy_count
  FROM storage.buckets b
  WHERE b.id = 'rab-uploads-private'
)
SELECT
  COUNT(*) FILTER (WHERE tc.exists_in_public) AS tables_found,
  COUNT(*) FILTER (WHERE tc.relrowsecurity_enabled) AS tables_with_rls,
  COUNT(*) FILTER (WHERE tc.policy_count > 0) AS tables_with_policies,
  COUNT(*) FILTER (WHERE NOT tc.anon_has_any_privilege) AS tables_revoked_from_anon,
  tr.active_triggers AS core_triggers_active,
  rp.valid_invoker_rpcs AS security_invoker_rpcs_valid,
  bk.valid_private_bucket AS private_bucket_valid,
  bk.storage_policy_count AS storage_object_policies,
  (
    COUNT(*) FILTER (WHERE tc.exists_in_public) = 6
    AND COUNT(*) FILTER (WHERE tc.relrowsecurity_enabled) = 6
    AND COUNT(*) FILTER (WHERE tc.policy_count > 0) = 6
    AND COUNT(*) FILTER (WHERE NOT tc.anon_has_any_privilege) = 6
    AND tr.active_triggers = 3
    AND rp.valid_invoker_rpcs = 2
    AND bk.valid_private_bucket = 1
    AND bk.storage_policy_count >= 4
  ) AS gate_u0_schema_passed
FROM table_checks tc
CROSS JOIN trigger_checks tr
CROSS JOIN rpc_checks rp
CROSS JOIN bucket_checks bk
GROUP BY tr.active_triggers, rp.valid_invoker_rpcs, bk.valid_private_bucket, bk.storage_policy_count;

-- 2. Rincian status 6 tabel, relrowsecurity, jumlah policy, & privilege anon
SELECT
  t.table_name,
  (c.oid IS NOT NULL) AS exists_in_public,
  COALESCE(c.relrowsecurity, false) AS relrowsecurity,
  (
    SELECT COUNT(*)
    FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = t.table_name
  ) AS policy_count,
  has_table_privilege('anon', format('public.%I', t.table_name), 'SELECT') AS anon_select,
  has_table_privilege('anon', format('public.%I', t.table_name), 'INSERT') AS anon_insert,
  has_table_privilege('anon', format('public.%I', t.table_name), 'UPDATE') AS anon_update,
  has_table_privilege('anon', format('public.%I', t.table_name), 'DELETE') AS anon_delete
FROM (
  VALUES
    ('rab_upload'),
    ('rab_upload_item'),
    ('rab_upload_analysis'),
    ('rab_corpus_consent'),
    ('rab_corpus_candidate'),
    ('rab_corpus_audit_log')
) AS t(table_name)
LEFT JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = t.table_name AND c.relkind = 'r'
ORDER BY t.table_name;

-- 3. Daftar policy RLS pada 6 tabel publik + storage.objects
SELECT
  schemaname,
  tablename,
  policyname,
  cmd,
  roles,
  qual,
  with_check
FROM pg_policies
WHERE (
  schemaname = 'public'
  AND tablename IN (
    'rab_upload',
    'rab_upload_item',
    'rab_upload_analysis',
    'rab_corpus_consent',
    'rab_corpus_candidate',
    'rab_corpus_audit_log'
  )
) OR (
  schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'rab_uploads_private_%'
)
ORDER BY schemaname, tablename, policyname;

-- 4. Daftar 3 trigger utama penegak invariant DB
SELECT
  c.relname AS table_name,
  t.tgname AS trigger_name,
  t.tgenabled,
  p.proname AS function_name,
  pg_get_triggerdef(t.oid) AS trigger_definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE n.nspname = 'public'
  AND NOT t.tgisinternal
  AND t.tgname IN (
    'trg_rab_corpus_candidate_immutable_split',
    'trg_rab_corpus_candidate_guard_aktif',
    'trg_rab_consent_revoke_cascade'
  )
ORDER BY c.relname, t.tgname;

-- 5. Pemeriksaan 2 RPC SECURITY INVOKER & pencabutan execute dari anon
SELECT
  p.proname AS rpc_name,
  p.prosecdef AS is_security_definer,
  NOT p.prosecdef AS is_security_invoker,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'admin_view_rab_corpus_candidate',
    'admin_moderate_rab_corpus_candidate'
  )
ORDER BY p.proname;

-- 6. Pemeriksaan konfigurasi storage bucket privat rab-uploads-private
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
WHERE id = 'rab-uploads-private';
