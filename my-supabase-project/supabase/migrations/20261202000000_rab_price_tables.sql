-- Fase B1: Tabel referensi harga resmi, indeks kemahalan konstruksi (IKK), dan buku harga pengguna
-- Catatan: Migrasi belum diterapkan ke Supabase remote — RLS belum diuji live (menunggu persetujuan pemilik).

CREATE TABLE IF NOT EXISTS rab_price_source (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN (
    'bps_ikk',
    'bps_indeks',
    'ssh_daerah',
    'hsbgn',
    'ekatalog',
    'marketplace',
    'input_pengguna'
  )),
  url TEXT NOT NULL,
  tanggal_terbit DATE,
  file_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rab_price_reference (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  komponen_kode TEXT NOT NULL,
  lokasi TEXT NOT NULL,
  harga BIGINT NOT NULL CHECK (harga >= 0),
  satuan TEXT NOT NULL,
  source_id UUID NOT NULL REFERENCES rab_price_source(id) ON DELETE CASCADE,
  halaman TEXT,
  tanggal_berlaku DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'terbit', 'arsip')),
  periode TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rab_price_reference_lookup
  ON rab_price_reference (komponen_kode, lokasi, status, periode);

CREATE TABLE IF NOT EXISTS rab_region_index (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_wilayah TEXT NOT NULL,
  nama TEXT NOT NULL,
  ikk NUMERIC(8, 3) NOT NULL CHECK (ikk > 0),
  tahun INT NOT NULL CHECK (tahun >= 2020 AND tahun <= 2100),
  source_id UUID NOT NULL REFERENCES rab_price_source(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rab_region_index_wilayah_tahun
  ON rab_region_index (kode_wilayah, tahun);

CREATE TABLE IF NOT EXISTS rab_price_book (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL DEFAULT auth.uid(),
  komponen_kode TEXT NOT NULL,
  lokasi TEXT NOT NULL,
  harga BIGINT NOT NULL CHECK (harga >= 0),
  satuan TEXT NOT NULL,
  catatan TEXT,
  alasan TEXT,
  versi INT NOT NULL DEFAULT 1 CHECK (versi >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rab_price_book_owner_kode
  ON rab_price_book (owner_id, komponen_kode, lokasi);

-- ============================ RLS POLICIES ============================

ALTER TABLE rab_price_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE rab_price_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE rab_region_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE rab_price_book ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rab_super_admin_only ON rab_price_source;
CREATE POLICY rab_super_admin_only
  ON rab_price_source
  FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());

DROP POLICY IF EXISTS rab_super_admin_only ON rab_price_reference;
CREATE POLICY rab_super_admin_only
  ON rab_price_reference
  FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());

DROP POLICY IF EXISTS rab_super_admin_only ON rab_region_index;
CREATE POLICY rab_super_admin_only
  ON rab_region_index
  FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());

DROP POLICY IF EXISTS rab_price_book_owner_all ON rab_price_book;
CREATE POLICY rab_price_book_owner_all
  ON rab_price_book
  FOR ALL
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

