-- Trigger otomatis untuk memberikan paket 'pro' tanpa bayar saat organisasi baru dibuat
-- oleh akun uji berakhiran/berdomain `.froyek` (mis. hanif.froyek@gmail.com atau *@froyek.com).
-- Aman & idempoten: tidak menyentuh organisasi lama maupun tenant lain.

CREATE OR REPLACE FUNCTION public.planner_org_grant_froyek_test_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_owner_email text;
BEGIN
  IF NEW.owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT lower(coalesce(u.email, ''))
    INTO v_owner_email
  FROM auth.users u
  WHERE u.id = NEW.owner_id;

  IF v_owner_email LIKE '%.froyek@%' OR v_owner_email LIKE '%@froyek.com' THEN
    IF NEW.plan_type IS NULL OR NEW.plan_type = 'free' THEN
      NEW.plan_type := 'pro';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_planner_org_froyek_free_pro ON public.planner_organizations;

CREATE TRIGGER trg_planner_org_froyek_free_pro
  BEFORE INSERT ON public.planner_organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.planner_org_grant_froyek_test_plan();
