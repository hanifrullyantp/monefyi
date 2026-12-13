-- Rollback manual Fase K (jalankan hanya setelah backup diekspor)
-- Nonaktifkan akses tabel admin_content_* tanpa pernyataan destruktif otomatis.
REVOKE ALL ON public.admin_content_analytics FROM authenticated;
REVOKE ALL ON public.admin_content_publishes FROM authenticated;
REVOKE ALL ON public.admin_content_items FROM authenticated;
REVOKE ALL ON public.admin_content_research FROM authenticated;
REVOKE ALL ON public.admin_content_mcp_workers FROM authenticated;
REVOKE ALL ON public.admin_content_accounts FROM authenticated;
