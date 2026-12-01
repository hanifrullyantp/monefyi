# SOURCES.md — Sumber Harga Satuan Resmi Daerah & Indeks Wilayah (2026-Q4)

## 1. Berkas dokumen resmi di repo (`data/harga/2026-Q4/`)

| # | Dokumen | Daerah / Cakupan | Tahun Berlaku | URL Sumber Resmi | File Lokal | Halaman | Ukuran (bytes) | Tipe Teks | SHA256 | Tanggal Unduh |
|---|---------|------------------|---------------|------------------|------------|---------|----------------|-----------|--------|---------------|
| 1 | Kepwal Yogyakarta No. 270 Tahun 2024 | Kota Yogyakarta | TA 2025 | https://lingkunganhidup.jogjakota.go.id/resources/download/harga-satuan-barang-2025-267.pdf | `harga-jogja-ssh-2025.pdf` | 183 | 3.029.839 | PDF teks penuh | `bac3573eedc574401d63672b5febbc8188f283a3400aacab76fe382d648eb421` | 2026-12-01 |
| 2 | Lampiran I Perbup Sleman No. 54 Tahun 2024 (ASB/HSPK) | Kab. Sleman (DIY) | TA 2025 | https://peraturan.bpk.go.id/Download/361254/Lampiran%20Perbup%20Sleman%20Nomor%2054%20Tahun%202024.pdf | `harga-sleman-asb-2025.pdf` | 115 | 1.071.766 | PDF teks penuh | `29529a806ff10f7a971d3d816ac658f02d1f06cb491a295604ffe6a66a6685ca` | 2026-12-01 |
| 3 | Perwali Semarang No. 6 Tahun 2025 (Perubahan ke-2 Perwali 13/2024) | Kota Semarang | TA 2025 | https://peraturan.bpk.go.id/Download/379371/67bed782cc2eb_2025perwal333_006.pdf | `harga-semarang-perwali-6-2025.pdf` | 816 | 16.745.096 | PDF teks penuh | `6ef7cd9fb921e2f6756c7b599271d8abbd1c8499713364e5327acc306652b33c` | 2026-12-01 |
| 4 | Buku HSPK & HSD Edisi ke-2 Tahun 2024 (DPUPR Prov. Jateng) | 35 Kab/Kota Prov. Jawa Tengah | TA 2024 | https://maspetruk.dpupr.jatengprov.go.id/foto/BUKU%20HSPK%20DAN%20HSD%20EDISI%20KE%202%20TH%202024_com.pdf | `harga-jateng-hsd-hspk-2024.pdf` | 406 | 36.731.990 | PDF pindaian (tanpa lapisan teks pada hlm. 1–10) | `3f96d479ac6885725589ab94ee4c5fe96f35ae59d07620f5053d490c6e6044a1` | 2026-12-01 |

## 2. Catatan verifikasi & status BPS IKK

1. **Verifikasi isi sampel PDF teks:**
   - `harga-semarang-perwali-6-2025.pdf` memuat daftar upah & bahan dengan kode identik AHSP (`L.01.01 Pekerja OH Rp 138.190`, `L.02.01 Tukang OH Rp 155.000`, hlm. 21).
   - `harga-jogja-ssh-2025.pdf` memuat harga bahan konstruksi Kota Yogyakarta (`Pasir Progo M3 Rp 300.000`, `Baja ringan Galvalum 0,75 Batang Rp 133.000`, hlm. 3–8).
   - `harga-sleman-asb-2025.pdf` memuat HSPK konstruksi Kab. Sleman (`Beton K-200 m³ Rp 1.329.055`, `Galian Tanah m³ Rp 100.044,12`, hlm. 2, 10).
2. **BPS Indeks Kemahalan Konstruksi (IKK) 2024 & 2025:**
   - Halaman publik BPS terverifikasi HTTP 200:
     - `https://www.bps.go.id/id/statistics-table/2/MTI4IzI=/indeks-kemahalan-konstruksi.html`
     - `https://www.bps.go.id/id/publication/2025/10/01/935f3f46173c68d21b6c5126`
     - `https://www.bps.go.id/id/publication/2024/10/01/a0ce996786e332d81a43d95f/indeks-kemahalan-konstruksi-provinsi-dan-kabupaten-kota-2024.html`
   - Namun tabel statistik dan tautan PDF BPS dirender di sisi klien (bukan `__NEXT_DATA__`), dan subagent browser belum dapat mengambil tabelnya pada sesi ini karena server MCP `chrome-devtools` tidak tersambung di subagent. Ekstraksi tabel IKK kab/kota dari BPS tetap dijalankan pada Fase B1/B2 di prompt `ORCH-RAB-ENGINE-AKURASI.md`.
3. **Daerah prioritas yang belum terunduh pada ronde ini:** DKI Jakarta, Kota Bandung, Kota Surabaya (untuk melengkapi 5 daerah target Fase B).
