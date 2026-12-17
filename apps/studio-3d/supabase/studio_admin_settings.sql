-- Pengaturan AI Super Admin untuk Studio 3D (serverless API /api/3d/admin).
-- Hanya bisa dibaca/ditulis lewat SUPABASE_SERVICE_ROLE_KEY; RLS tanpa policy publik.
create table if not exists public.studio_admin_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.studio_admin_settings enable row level security;
