-- Froyek 3D Studio — Penyimpanan Desain MCP Terisolasi per Pengguna (OAuth 2.1 + RLS)
-- CATATAN: Migrasi aditif saja. Jangan jalankan di produksi tanpa persetujuan eksplisit pemilik proyek.

create table if not exists public.studio_3d_designs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_name text not null default 'Desain Rumah Froyek 3D',
  location text not null default 'Yogyakarta',
  revision integer not null default 1 check (revision >= 1),
  scores_total integer not null default 0 check (scores_total >= 0 and scores_total <= 100),
  building_area_m2 numeric(10, 2) not null default 0 check (building_area_m2 >= 0),
  floors integer not null default 1 check (floors >= 1 and floors <= 5),
  room_count integer not null default 1 check (room_count >= 1),
  scene_json jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_3d_designs_user_updated
  on public.studio_3d_designs (user_id, updated_at desc);

alter table public.studio_3d_designs enable row level security;

drop policy if exists "studio_3d_designs_select_own" on public.studio_3d_designs;
create policy "studio_3d_designs_select_own"
  on public.studio_3d_designs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "studio_3d_designs_insert_own" on public.studio_3d_designs;
create policy "studio_3d_designs_insert_own"
  on public.studio_3d_designs
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "studio_3d_designs_update_own" on public.studio_3d_designs;
create policy "studio_3d_designs_update_own"
  on public.studio_3d_designs
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "studio_3d_designs_delete_own" on public.studio_3d_designs;
create policy "studio_3d_designs_delete_own"
  on public.studio_3d_designs
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

