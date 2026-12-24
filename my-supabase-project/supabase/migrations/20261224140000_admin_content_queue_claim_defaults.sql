-- Content Hub fail-safe first-install pause. Preserve any settings already in use.
-- This migration is additive and idempotent.

ALTER TABLE public.admin_content_settings
  ALTER COLUMN queue_paused SET DEFAULT true;

INSERT INTO public.admin_content_settings (id, queue_paused)
VALUES ('default', true)
ON CONFLICT (id) DO NOTHING;

-- The row inserted by the original migration carried only defaults. Promote that
-- untouched installation to the safe paused default, but leave any configured
-- Drive, account, content, publish, or vault state untouched.
UPDATE public.admin_content_settings AS settings
SET queue_paused = true
WHERE settings.id = 'default'
  AND settings.queue_paused = false
  AND settings.drive_root_folder_id = ''
  AND settings.drive_subfolders_json = '{}'::jsonb
  AND NOT EXISTS (SELECT 1 FROM public.admin_content_accounts)
  AND NOT EXISTS (SELECT 1 FROM public.admin_content_items)
  AND NOT EXISTS (SELECT 1 FROM public.admin_content_publishes)
  AND NOT EXISTS (SELECT 1 FROM public.admin_content_vault);
