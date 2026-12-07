# Panduan Eksekusi Seed SQL & Verifikasi Live Supabase oleh Pemilik (Fase F7)

- **Status Saat Ini:** **`MENUNGGU EKSEKUSI PEMILIK`**
- **Gerbang Manusia:** `seed-live-verified` (**5 poin** pada [`scripts/score-rab-readiness.ts`](../../../scripts/score-rab-readiness.ts))
- **Kepatuhan Aturan A6:** Sesuai Aturan A6, agent AI dilarang keras mengeksekusi SQL tulis ke database Supabase live maupun membuat `docs/audit/rab-92/SEED-LIVE-VERIFIED.json`. Seluruh eksekusi live dan pembuatan berkas tanda verifikasi dilakukan **langsung oleh pemilik**.

---

## 1. Ringkasan Berkas & Data Bersih Fase F2/F7

Generator deterministik [`modul-rab-arena/scripts/harga/generate-supabase-seed.ts`](../../../modul-rab-arena/scripts/harga/generate-supabase-seed.ts) menyinkronkan [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql) dan [`my-supabase-project/supabase/migrations/20261206220000_rab_price_seed_2026q4_ikk2025.sql`](../../../my-supabase-project/supabase/migrations/20261206220000_rab_price_seed_2026q4_ikk2025.sql) terhadap data bersih F2:

| Komponen Data | Sumber Repo | Jumlah Baris | Keterangan |
|---|---|---:|---|
| **`rab_price_source`** | [`SOURCES.md`](../../../data/harga/2026-Q4/SOURCES.md), [`ikk-2025.meta.json`](../../../data/harga/ikk/ikk-2025.meta.json), [`referensi-nasional.json`](../../../data/harga/2026-Q4/referensi-nasional.json) | **10** | 1 BPS IKK 2025 + 8 SSH Pemda `2026-Q4` + 1 Median Nasional IKK (seluruhnya ber-SHA-256 64-heksadesimal & URL resmi) |
| **`rab_region_index`** | [`data/harga/ikk/ikk-2025.json`](../../../data/harga/ikk/ikk-2025.json) | **552** | `38` provinsi (`2` digit) + `514` kabupaten/kota (`4` digit), BPS IKK tahun `2025` |
| **`rab_price_reference` (`terbit`)** | [`data/harga/2026-Q4/referensi-draft.json`](../../../data/harga/2026-Q4/referensi-draft.json) | **253** | Entri non-outlier `2026-Q4` yang lolos audit F2 (`status = 'terbit'`, dapat dibaca pengguna `authenticated`) |
| **`rab_price_reference` (`draft`)** | [`data/harga/2026-Q4/outlier.json`](../../../data/harga/2026-Q4/outlier.json) | **15** | Entri outlier antardaerah (`< 0,5×` atau `> 2,0×` median) tetap diisolasi sebagai `status = 'draft'` (hanya `is_super_admin()`) |

> [!NOTE]
> Jika sebelumnya pernah dijalankan seed pra-F2 (`258` baris) di staging/live, skrip seed juga mengarsipkan 7 entri lama yang dihapus pada pembersihan F2 (mis. `B.PNL` kotak MCB kosong) ke `status = 'arsip'` secara idempoten.

---

## 2. Langkah Eksekusi Seed SQL (Idempoten)

Pilih salah satu dari dua jalur resmi di bawah ini (**Opsi A** atau **Opsi B**). Keduanya bersifat **idempoten** (`ON CONFLICT ... DO UPDATE`), sehingga aman dijalankan ulang bila diperlukan.

### Opsi A — Supabase SQL Editor (Direkomendasikan)

1. Buka **Supabase Dashboard** untuk project produksi Anda (mis. `zzwqfmdyncxbolestkqp`), lalu masuk ke menu **SQL Editor**.
2. **Prasyarat skema tabel:** Pastikan tabel `rab_price_source`, `rab_price_reference`, `rab_region_index`, `rab_price_book`, dan fungsi `is_super_admin()` sudah ada (dibuat oleh [`my-supabase-project/supabase/migrations/20261202000000_rab_price_tables.sql`](../../../my-supabase-project/supabase/migrations/20261202000000_rab_price_tables.sql)). Jika belum ada, jalankan isi berkas migrasi `20261202000000_rab_price_tables.sql` terlebih dahulu.
3. Buka berkas [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql), salin **seluruh** isinya (berkas ini sudah menyertakan policy RLS `SELECT` untuk `authenticated`, unique index deterministik, `10` sumber, `552` IKK, `268` referensi harga `2026-Q4`, dan pengarsipan 7 entri pra-F2).
4. Tempel ke **SQL Editor** dan klik **Run**. Pastikan eksekusi selesai tanpa galat (`Success. No rows returned` atau ringkasan DML sukses).

### Opsi B — Supabase CLI (`supabase db push`)

1. Dari terminal lokal di root folder `my-supabase-project`:
   ```bash
   cd my-supabase-project
   supabase link --project-ref <PROJECT_REF>
   ```
2. Periksa rencana migrasi (dry-run / daftar pending):
   ```bash
   supabase migration list
   ```
   Pastikan migrasi berikut berurutan:
   - `20261202000000_rab_price_tables.sql`
   - `20261206120000_rab_price_public_read_terbit.sql`
   - `20261206220000_rab_price_seed_2026q4_ikk2025.sql`
3. Terapkan migrasi ke database live:
   ```bash
   supabase db push
   ```

---

## 3. Langkah Verifikasi Read-Only (`verify-rab-supabase-seed.sql`)

Setelah seed selesai dijalankan, jalankan skrip verifikator read-only [`scripts/verify-rab-supabase-seed.sql`](../../../scripts/verify-rab-supabase-seed.sql) (hanya berisi `SELECT`, nol operasi tulis):

- **Via Supabase SQL Editor:** Salin seluruh isi `scripts/verify-rab-supabase-seed.sql`, tempel ke tab query baru di **SQL Editor**, lalu klik **Run**.
- **Atau via `psql`:**
  ```bash
  psql "$SUPABASE_DB_URL" -f scripts/verify-rab-supabase-seed.sql
  ```

### Output yang Diharapkan

1. **Query 1 — Ringkasan & Gate Check (`gate_seed_live_passed`):**
   - `rab_price_source_count`: **`>= 10`** (dan `rab_price_source_valid_sha_url >= 10`)
   - `rab_region_index_2025_count`: **`552`** (`ikk_provinsi_count = 38`, `ikk_kab_kota_count = 514`)
   - `rab_price_reference_terbit`: **`>= 253`** (tepat **`253`** untuk seed bersih `2026-Q4`)
   - `rab_price_reference_draft`: **`15`** (15 outlier antardaerah tetap `draft`)
   - `outlier_terbit_violations`: **`0`** (`0` outlier berstatus `terbit`)
   - `gate_seed_live_passed`: **`true`**
2. **Query 2 — Audit Provenance Baris `terbit`:**
   - **0 baris** (tidak ada baris `terbit` yang kehilangan `nama`, `url`, `sha256` 64-heksadesimal, `periode`, atau `halaman` untuk non-`nasional`).
3. **Query 3 — Sebaran Per Lokasi & Sumber (`2026-Q4`):**
   - `Kab. Bandung`: `20` terbit / `2` draft outlier
   - `Kota Banjarmasin`: `22` terbit / `1` draft outlier
   - `Kota Cimahi`: `27` terbit / `0` draft outlier
   - `Kota Depok`: `46` terbit / `2` draft outlier
   - `Kota Malang`: `28` terbit / `5` draft outlier
   - `Kota Pontianak`: `20` terbit / `3` draft outlier
   - `Kota Semarang`: `28` terbit / `2` draft outlier
   - `Kota Yogyakarta`: `15` terbit / `0` draft outlier
   - `nasional`: `47` terbit / `0` draft outlier
4. **Query 4 — Cakupan Lokasi Korpus & Kota SSH:**
   - Seluruh 16 kota/kabupaten (termasuk `Banjarmasin`, `Yogyakarta`, `Semarang`, `Lombok Barat`, `Bogor`, `Medan`, `Pagar Alam`, `Pekanbaru`, `Samarinda`, `Minahasa Utara`, `Padang`) memiliki `ikk_matches >= 1` dan `nasional_fallback_terbit = 47`.
   - `Banjarmasin` memiliki `ssh_terbit_matches = 22`, `Yogyakarta = 15`, `Semarang = 28`.
5. **Query 5 — RLS Policy Read untuk `authenticated`:**
   - `rls_enabled = true` pada `rab_price_source`, `rab_region_index`, `rab_price_reference`, dan `rab_price_book`.
   - Policy `SELECT` untuk role `{authenticated}` aktif:
     - `rab_price_source_authenticated_read` (`true`)
     - `rab_region_index_authenticated_read` (`true`)
     - `rab_price_reference_published_read` (`(status = 'terbit'::text) OR is_super_admin()`)

---

## 4. Pembuatan Tanda Verifikasi Live (`SEED-LIVE-VERIFIED.json`) oleh Pemilik

Hanya **setelah seluruh 5 query verifikasi di atas lulus** (`gate_seed_live_passed = true`, `0` pelanggaran provenance, `0` outlier `terbit`, dan RLS `authenticated` aktif), **PEMILIK** membuat berkas `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` dengan skema persis berikut:

```json
{
  "verifiedByOwner": true,
  "verifiedAt": "2026-12-XXTXX:XX:XXZ",
  "projectRef": "...",
  "counts": {
    "rab_price_source": 10,
    "rab_region_index": 552,
    "rab_price_reference_terbit": 253
  }
}
```

> [!IMPORTANT]
> Ganti `"verifiedAt"` dengan stempel waktu UTC aktual saat Anda mengeksekusi verifikasi (format ISO-8601, mis. `"2026-12-07T08:30:00Z"`), isi `"projectRef"` dengan ID project Supabase live Anda (mis. `"zzwqfmdyncxbolestkqp"`), dan pastikan nilai di `"counts"` sesuai hasil nyata Query 1 dari `verify-rab-supabase-seed.sql`.

Setelah `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` dibuat dan disimpan oleh pemilik, jalankan verifikasi akhir skor kesiapan:

```bash
./modul-rab-arena/node_modules/.bin/tsx scripts/score-rab-readiness.ts --verify --check-no-regression
```
