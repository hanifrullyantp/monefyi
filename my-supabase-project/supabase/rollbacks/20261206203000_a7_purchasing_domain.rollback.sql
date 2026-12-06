-- Rencana Urungkan Manual Fase A7 (hanya dijalankan secara eksplisit oleh pemilik bila rollback dibutuhkan)

DROP VIEW IF EXISTS public.planner_v_purchasing_rap_variance;

DROP TABLE IF EXISTS public.planner_purchase_returns;
DROP TABLE IF EXISTS public.planner_purchase_receipts;
DROP TABLE IF EXISTS public.planner_purchase_orders;
DROP TABLE IF EXISTS public.planner_vendor_quotes;
DROP TABLE IF EXISTS public.planner_purchase_requisitions;
