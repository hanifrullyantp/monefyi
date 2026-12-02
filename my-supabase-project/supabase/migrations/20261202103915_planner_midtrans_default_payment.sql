-- Midtrans Snap payment provider (default pertama) + idempotensi webhook

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  IF to_regclass('public.planner_checkout_sessions') IS NOT NULL THEN
    SELECT c.conname INTO v_conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'planner_checkout_sessions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%provider%'
    LIMIT 1;

    IF v_conname IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.planner_checkout_sessions DROP CONSTRAINT %I', v_conname);
    END IF;

    ALTER TABLE public.planner_checkout_sessions
      ADD CONSTRAINT planner_checkout_sessions_provider_check
      CHECK (provider IN ('midtrans', 'mayar', 'lynk'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.midtrans_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT,
  transaction_id TEXT,
  transaction_status TEXT,
  email TEXT,
  payload JSONB NOT NULL,
  product_line TEXT DEFAULT 'planner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS midtrans_webhook_events_order_status_uniq
  ON public.midtrans_webhook_events (order_id, transaction_status)
  WHERE order_id IS NOT NULL AND transaction_status IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS midtrans_webhook_events_tx_status_uniq
  ON public.midtrans_webhook_events (transaction_id, transaction_status)
  WHERE transaction_id IS NOT NULL AND transaction_status IS NOT NULL;

CREATE INDEX IF NOT EXISTS midtrans_webhook_events_created_at_idx
  ON public.midtrans_webhook_events (created_at DESC);

ALTER TABLE public.midtrans_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.midtrans_webhook_events FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.app_config') IS NOT NULL THEN
    UPDATE public.app_config
    SET platform_settings = COALESCE(platform_settings, '{}'::jsonb) || jsonb_build_object(
      'planner_payment_provider', 'midtrans'
    )
    WHERE id = 'global'
      AND (
        (platform_settings->>'planner_payment_provider') IS NULL
        OR (platform_settings->>'planner_payment_provider') = ''
        OR (platform_settings->>'planner_payment_provider') = 'lynk'
      );
  END IF;
END $$;
