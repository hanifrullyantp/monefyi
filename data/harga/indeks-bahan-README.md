# Indeks Harga Bahan Bangunan / Konstruksi BPS (Status: BELUM)

- Berkas data: [`indeks-bahan.json`](./indeks-bahan.json) (`[]`).
- Alasan status `BELUM`: Tabel seri bulanan lengkap **Indeks Harga Perdagangan Besar (IHPB) Kelompok Bahan Bangunan/Konstruksi** (tahun dasar `2018=100` dan `2023=100`) pada portal BPS dirender di sisi klien tanpa ekspor CSV/API publik yang dapat diambil dengan `curl`, dan server MCP browser tidak tersedia di sesi ini.
- Ringkasan rilis publik yang terverifikasi lewat penelusuran: Des 2025 (+2,06% y-o-y), Sep 2026 (`111,64` pada basis `2023=100`), Okt 2026 (`111,99`). Karena seri historis antartanggal tidak lengkap, file JSON sengaja dibiarkan `[]` sesuai aturan untuk tidak mengarang angka tengah.
- Dampak engine: `eskalasi()` di [`modul-rab-arena/src/engine/eskalasi.ts`](../../modul-rab-arena/src/engine/eskalasi.ts) mengembalikan `null` sehingga harga > 3 bulan yang melewati `priceStaleMonths` tetap ditandai basi secara jujur.

