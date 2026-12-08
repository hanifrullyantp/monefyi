-- Hardening Fase U0 pasca-Supabase Security Advisor (`0029_authenticated_security_definer_function_executable`):
-- Cabut hak EXECUTE dari `authenticated` pada seluruh trigger helper `rab_upload` / `rab_corpus_*`
-- karena trigger dipanggil oleh Postgres secara internal, bukan melalui RPC REST API.
REVOKE EXECUTE ON FUNCTION public.fn_rab_consent_revoke_cascade() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_rab_corpus_candidate_guard_aktif() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_rab_corpus_candidate_immutable_split() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_rab_corpus_candidate_guard_moderation_fields() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_rab_upload_touch_updated_at() FROM authenticated;
