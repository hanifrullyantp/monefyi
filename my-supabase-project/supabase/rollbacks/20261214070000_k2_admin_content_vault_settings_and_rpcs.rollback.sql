-- Rollback non-destruktif untuk migrasi Fase K2
REVOKE ALL ON FUNCTION public.admin_content_read_account_secret(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.admin_content_upsert_account_secret(uuid, text, text, text) FROM authenticated;
REVOKE ALL ON FUNCTION public.admin_content_read_vault_ciphertext(text) FROM authenticated;
REVOKE ALL ON FUNCTION public.admin_content_upsert_vault_entry(text, text, text) FROM authenticated;
REVOKE ALL ON FUNCTION public.admin_content_list_vault_hints() FROM authenticated;
REVOKE ALL ON public.admin_content_settings FROM authenticated;

