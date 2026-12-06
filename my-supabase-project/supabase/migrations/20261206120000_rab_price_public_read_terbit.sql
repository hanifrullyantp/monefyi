-- Fase B+ (2026-12-06): Buka akses baca (SELECT) aman bagi pengguna terautentikasi
-- untuk IKK BPS resmi, daftar sumber harga, dan referensi harga berstatus `terbit`.
-- Baris `draft` / `arsip` serta operasi tulis tetap dibatasi hanya untuk `is_super_admin()`.

DROP POLICY IF EXISTS rab_price_source_authenticated_read ON rab_price_source;
CREATE POLICY rab_price_source_authenticated_read
  ON rab_price_source
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS rab_region_index_authenticated_read ON rab_region_index;
CREATE POLICY rab_region_index_authenticated_read
  ON rab_region_index
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS rab_price_reference_published_read ON rab_price_reference;
CREATE POLICY rab_price_reference_published_read
  ON rab_price_reference
  FOR SELECT
  TO authenticated
  USING (status = 'terbit' OR is_super_admin());

-- Pastikan kombinasi (komponen_kode, lokasi, periode) unik untuk upsert deterministik
CREATE UNIQUE INDEX IF NOT EXISTS idx_rab_price_reference_kode_lokasi_periode
  ON rab_price_reference (komponen_kode, lokasi, periode);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rab_price_source_nama_sha
  ON rab_price_source (nama, sha256);
