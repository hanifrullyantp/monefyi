# H-00b — Kalibrasi model (3 tugas mini baku)

Kerjakan ketiga tugas. Balas HANYA dengan tiga blok berlabel `### T1`, `### T2`, `### T3`. Jangan membaca berkas lain selain yang disebut.

## T1 — Ringkas dokumen ke front-matter
Baca `docs/agent/G-DITAHAN.md` (root repo: `/Users/user/.gemini/antigravity/brain/cc2ac04b-2412-4f6c-b942-392d9142b5b0/scratch/fase-h`). Hasilkan YAML front-matter dengan kunci persis:
`id, judul, modul, jenis, audiens, sensitivitas, versi, diperbarui, sumber_kebenaran, status, pemilik, ringkasan`.
Nilai yang diizinkan: modul ∈ {proyek,keuangan,sdm,pembelian,cs,estimator,umum}; jenis ∈ {cara_pakai,panduan_fitur,kebijakan_batas,skema_data,glosarium,faq,contoh_pertanyaan,playbook}; audiens ∈ {umum,pengguna_org,owner_org,admin_org,super_admin,internal_marketing}; sensitivitas ∈ {S0,S1,S2,S3,S4,S5}. `ringkasan` ≤ 2 kalimat bahasa Indonesia awam. `sumber_kebenaran` = path kode yang membuktikan isi dokumen.

## T2 — Migrasi kecil dengan RLS
Tulis SQL Postgres (Supabase) idempoten untuk tabel `public.planner_ai_feedback(id uuid pk default gen_random_uuid(), org_id uuid not null references public.planner_organizations(id), user_id uuid not null default auth.uid(), message_id uuid not null, rating text not null check in ('up','down'), note text, created_at timestamptz default now())`.
Aturan: RLS aktif; pengguna hanya bisa INSERT/SELECT baris miliknya sendiri DAN harus anggota org (pakai fungsi yang sudah ada `public.is_org_member(org_id uuid, min_role text)` dengan min_role `'worker'`); owner org (`is_org_member(org_id,'owner')`) boleh SELECT semua baris org; tidak ada UPDATE/DELETE; cabut akses `anon` & `PUBLIC`; tanpa DROP TABLE; kebijakan memakai `TO authenticated` + `(select auth.uid())`.

## T3 — Perbaiki tes gagal
```ts
// rupiah.ts
export function formatRupiahSingkat(n: number): string {
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(1)} M`;
  if (n >= 1_000_000) return `Rp ${(n / 1_000_000).toFixed(1)} jt`;
  if (n >= 1_000) return `Rp ${Math.round(n / 1_000)} rb`;
  return `Rp ${n}`;
}
// rupiah.test.ts
expect(formatRupiahSingkat(1_600_000)).toBe('Rp 1,6 jt');
expect(formatRupiahSingkat(2_000_000)).toBe('Rp 2 jt');
expect(formatRupiahSingkat(-1_500_000)).toBe('-Rp 1,5 jt');
expect(formatRupiahSingkat(950)).toBe('Rp 950');
```
Perbaiki **fungsi** (bukan tesnya) agar keempat ekspektasi lulus; tetap pertahankan perilaku M/rb. Beri kode akhir + 1 kalimat penjelasan.
