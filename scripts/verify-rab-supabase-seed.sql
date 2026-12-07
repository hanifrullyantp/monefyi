-- Skrip Verifikator Read-Only Seed Harga RAB & IKK BPS 2025 (Fase F7)
-- Hanya berisi query SELECT (nol operasi tulis maupun perubahan skema).
-- Jalankan di Supabase SQL Editor setelah mengeksekusi scripts/supabase-seed-rab-prices.sql
-- atau `supabase db push` (20261206220000_rab_price_seed_2026q4_ikk2025.sql).

-- 1. Ringkasan jumlah baris & pemeriksaan target gerbang `seed-live-verified`
WITH outlier_daftar(komponen_kode, lokasi) AS (
  VALUES
    ('B.SMN', 'Kota Malang'),
    ('B.WMS', 'Kota Depok'),
    ('B.WMS', 'Kota Malang'),
    ('B.BTR', 'Kota Pontianak'),
    ('B.SMN.KG', 'Kota Malang'),
    ('B.BTR.BH', 'Kota Pontianak'),
    ('B.CAT.EKS', 'Kota Depok'),
    ('B.NOK.BTN', 'Kota Banjarmasin'),
    ('B.NOK.BTN', 'Kota Pontianak'),
    ('B.WPF', 'Kota Malang'),
    ('B.KRM', 'Kota Malang'),
    ('B.SPT', 'Kab. Bandung'),
    ('B.SPT', 'Kota Semarang'),
    ('B.GRD', 'Kab. Bandung'),
    ('B.LSP', 'Kota Semarang')
),
source_stats AS (
  SELECT
    COUNT(*) AS total_sources,
    COUNT(*) FILTER (WHERE sha256 ~ '^[0-9a-f]{64}$' AND COALESCE(TRIM(url), '') <> '') AS valid_sha_url_sources
  FROM rab_price_source
),
ikk_stats AS (
  SELECT
    COUNT(*) FILTER (WHERE tahun = 2025) AS total_ikk_2025,
    COUNT(*) FILTER (WHERE tahun = 2025 AND kode_wilayah ~ '^\d{2}$') AS provinsi_2025,
    COUNT(*) FILTER (WHERE tahun = 2025 AND kode_wilayah ~ '^\d{4}$') AS kab_kota_2025
  FROM rab_region_index
),
ref_stats AS (
  SELECT
    COUNT(*) FILTER (WHERE periode = '2026-Q4') AS total_ref_2026q4,
    COUNT(*) FILTER (WHERE periode = '2026-Q4' AND status = 'terbit') AS terbit_2026q4,
    COUNT(*) FILTER (WHERE periode = '2026-Q4' AND status = 'draft') AS draft_2026q4,
    COUNT(*) FILTER (WHERE periode = '2026-Q4' AND status = 'arsip') AS arsip_2026q4
  FROM rab_price_reference
),
outlier_terbit AS (
  SELECT COUNT(*) AS jumlah_outlier_terbit
  FROM rab_price_reference r
  JOIN outlier_daftar o
    ON o.komponen_kode = r.komponen_kode
   AND o.lokasi = r.lokasi
  WHERE r.periode = '2026-Q4'
    AND r.status = 'terbit'
)
SELECT
  s.total_sources AS rab_price_source_count,
  s.valid_sha_url_sources AS rab_price_source_valid_sha_url,
  i.total_ikk_2025 AS rab_region_index_2025_count,
  i.provinsi_2025 AS ikk_provinsi_count,
  i.kab_kota_2025 AS ikk_kab_kota_count,
  r.total_ref_2026q4 AS rab_price_reference_2026q4_total,
  r.terbit_2026q4 AS rab_price_reference_terbit,
  r.draft_2026q4 AS rab_price_reference_draft,
  r.arsip_2026q4 AS rab_price_reference_arsip,
  ot.jumlah_outlier_terbit AS outlier_terbit_violations,
  (
    s.valid_sha_url_sources >= 10
    AND i.total_ikk_2025 = 552
    AND i.provinsi_2025 = 38
    AND i.kab_kota_2025 = 514
    AND r.terbit_2026q4 >= 253
    AND r.draft_2026q4 >= 15
    AND ot.jumlah_outlier_terbit = 0
  ) AS gate_seed_live_passed
FROM source_stats s
CROSS JOIN ikk_stats i
CROSS JOIN ref_stats r
CROSS JOIN outlier_terbit ot;

-- 2. Audit kelengkapan provenance pada baris berstatus `terbit` (target: 0 baris pelanggaran)
SELECT
  r.komponen_kode,
  r.lokasi,
  r.periode,
  r.status,
  s.nama AS sumber_nama,
  s.url AS sumber_url,
  s.sha256 AS sumber_sha256,
  r.halaman
FROM rab_price_reference r
LEFT JOIN rab_price_source s ON s.id = r.source_id
WHERE r.status = 'terbit'
  AND (
    s.id IS NULL
    OR COALESCE(TRIM(s.nama), '') = ''
    OR COALESCE(TRIM(s.url), '') = ''
    OR NOT (s.sha256 ~ '^[0-9a-f]{64}$')
    OR COALESCE(TRIM(r.periode), '') = ''
    OR (LOWER(r.lokasi) <> 'nasional' AND COALESCE(TRIM(r.halaman), '') = '')
  )
ORDER BY r.lokasi, r.komponen_kode;

-- 3. Rincian jumlah referensi per lokasi & sumber (terbit vs draft outlier vs arsip)
SELECT
  r.lokasi,
  s.nama AS sumber_nama,
  s.url AS sumber_url,
  s.sha256 AS sumber_sha256,
  COUNT(*) FILTER (WHERE r.status = 'terbit') AS jml_terbit,
  COUNT(*) FILTER (WHERE r.status = 'draft') AS jml_draft_outlier,
  COUNT(*) FILTER (WHERE r.status = 'arsip') AS jml_arsip,
  COUNT(*) AS total_baris
FROM rab_price_reference r
JOIN rab_price_source s ON s.id = r.source_id
WHERE r.periode = '2026-Q4'
GROUP BY r.lokasi, s.nama, s.url, s.sha256
ORDER BY
  CASE WHEN r.lokasi = 'nasional' THEN 1 ELSE 0 END,
  r.lokasi;

-- 4. Verifikasi cakupan lokasi korpus & kota SSH utama (IKK 2025 + referensi `terbit` 2026-Q4)
WITH target_lokasi(kota_label, ikk_pattern, ssh_lokasi) AS (
  VALUES
    ('Banjarmasin', '%Banjarmasin%', 'Kota Banjarmasin'),
    ('Yogyakarta', '%Yogyakarta%', 'Kota Yogyakarta'),
    ('Semarang', '%Semarang%', 'Kota Semarang'),
    ('Depok', '%Depok%', 'Kota Depok'),
    ('Kab. Bandung', 'Kabupaten Bandung', 'Kab. Bandung'),
    ('Cimahi', '%Cimahi%', 'Kota Cimahi'),
    ('Malang', '%Malang%', 'Kota Malang'),
    ('Pontianak', '%Pontianak%', 'Kota Pontianak'),
    ('Lombok Barat', '%Lombok Barat%', NULL),
    ('Bogor', '%Bogor%', NULL),
    ('Medan', '%Medan%', NULL),
    ('Pagar Alam', '%Pagar Alam%', NULL),
    ('Pekanbaru', '%Pekanbaru%', NULL),
    ('Samarinda', '%Samarinda%', NULL),
    ('Minahasa Utara', '%Minahasa Utara%', NULL),
    ('Padang', '%Padang%', NULL)
)
SELECT
  t.kota_label,
  (
    SELECT COUNT(*)
    FROM rab_region_index i
    WHERE i.tahun = 2025
      AND (
        (LEFT(t.ikk_pattern, 1) = '%' AND i.nama ILIKE t.ikk_pattern)
        OR i.nama = t.ikk_pattern
      )
  ) AS ikk_matches,
  (
    SELECT COUNT(*)
    FROM rab_price_reference r
    WHERE r.periode = '2026-Q4'
      AND r.status = 'terbit'
      AND t.ssh_lokasi IS NOT NULL
      AND r.lokasi = t.ssh_lokasi
  ) AS ssh_terbit_matches,
  (
    SELECT COUNT(*)
    FROM rab_price_reference r
    WHERE r.periode = '2026-Q4'
      AND r.status = 'terbit'
      AND r.lokasi = 'nasional'
  ) AS nasional_fallback_terbit
FROM target_lokasi t
ORDER BY t.kota_label;

-- 5. Verifikasi RLS aktif & policy SELECT untuk role `authenticated`
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  p.policyname,
  p.cmd,
  p.roles::text AS roles,
  p.qual
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_policies p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relname IN ('rab_price_source', 'rab_region_index', 'rab_price_reference', 'rab_price_book')
ORDER BY c.relname, p.policyname;
