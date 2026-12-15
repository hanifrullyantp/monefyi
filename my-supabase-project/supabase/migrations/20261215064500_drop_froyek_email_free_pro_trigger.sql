-- Cabut permanen trigger & fungsi auto-pro email berpola .froyek / @froyek.com
-- Tidak menghapus data organisasi uji yang sudah ada (UJI-Beta tetap dipertahankan manual).
DROP TRIGGER IF EXISTS trg_planner_org_froyek_free_pro ON public.planner_organizations;
DROP FUNCTION IF EXISTS public.planner_org_grant_froyek_test_plan();
