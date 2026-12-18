# Audit Forensik Jurnal Yatim & Selisih Proyek vs Buku Besar (Tenant `Intero`)

- **Tanggal Audit (WIB):** `2026-12-09`
- **Organisasi:** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`)

---

## 1. Kasus `Kitcen set Serdam Jonni Candra` (`+2,7 jt` di Proyek vs `-4,6 jt` di Keuangan Bisnis)
- **Di Halaman Proyek:**
  - Pemasukan valid (`planner_project_incomes`): `Rp 5.000.000` (`DP pekerjaan`, `2026-06-24`, `journal_entry_id = NULL`) + `Rp 6.770.000` (`Pelunasan`, `2026-08-03`) = **`Rp 11.770.000`**.
  - Biaya valid (`planner_cost_realizations`, 32 baris): **`Rp 9.071.300`**.
  - Laba Proyek = `11.770.000 - 9.071.300` = **`+Rp 2.698.700`** (`2,7 jt`).
- **Di Buku Besar Sebelum Klik Pendanaan:**
  - Pemasukan terjurnal: hanya **`Rp 6.770.000`** (`DP Rp 5.000.000` belum tersinkron).
  - Biaya terjurnal (`project_expense`, 37 baris): **`Rp 11.409.300`** (`9.071.300` biaya valid + **`Rp 2.338.000` dari 5 jurnal biaya tanggal `2026-08-05` yang baris biayanya sudah dihapus** dari `planner_cost_realizations` sebelum fitur pembalik otomatis aktif: `Rel FE 45` `156.000`, `ACP Seven China Grey 4 mm` `1.640.000`, `Edging silver PVC 4,2 cm` `350.000`, `Silikon Gub` `168.000`, `kuas 1"` `24.000`).
  - Saldo Kas Buku Besar = `6.770.000 - 11.409.300` = **`-Rp 4.639.300`** (`-4,6 jt`).
- **Dampak Klik "Posting Pendanaan" (`d8613148...`, `2026-12-09 18:36 WIB`):**
  - Tidak merusak keseimbangan Neraca (`Aktiva == Pasiva`), tetapi memindah `-Rp 4.639.300` ke `Kas Bisnis` (`-318.000 → -4.957.300`) sementara `Kas Jonni Candra` menjadi `Rp 0`.
  - **Langkah Koreksi Bersih:** Di Wizard M2, jalankan **Langkah 2** (sinkron `DP Rp 5.000.000`) + **Langkah 2b** (balikkan 5 jurnal yatim `Rp 2.338.000`), sehingga saldo `Jonni Candra` kembali surplus **`+Rp 7.338.000`**; lalu transfer balik **`Rp 4.639.300`** ke `Kas Bisnis` → saldo `Jonni Candra` tepat **`+Rp 2.698.700`** dan `Kas Bisnis` pulih ke `-Rp 318.000`.

---

## 2. Kasus `11,5 jt` (`Kitchen set Anton Siantan` `Rp 11.598.313`) & Proyek Selesai Bersaldo Kas Positif
Pada proyek `completed`, pengguna melihat saldo kas positif (`Anton Siantan` `11,59 jt`, `Ghifari Purnama 2` `21,57 jt`, `Bu Rita` `12,01 jt`, `FINA` `8,38 jt`, `Pintu Aloevera` `8,24 jt`) padahal dana proyek sudah selesai/dipakai. Ada **2 penyebab**:
1. **Belum ada jurnal tutup proyek (`project_close`) atau pencairan/pengambilan pemilik (`dividen`)** saat proyek selesai di masa lalu.
2. **Adanya jurnal yatim (biaya & pemasukan yang sudah dihapus di Proyek, tetapi jurnalnya masih hidup):**

| Proyek | Status | Jurnal Biaya Yatim (Jml / Rp) | Jurnal Pemasukan Yatim (Jml / Rp) | Dampak ke Kas Buku Besar |
|---|---|---:|---:|---|
| `KANOPI ALOEVERA` | `active` | 26 / `Rp 25.377.750` | 0 / `Rp 0` | Memperbesar minus `-80,3 jt` sebesar `25,38 jt` |
| `KITCHEN SET FINA` | `completed` | 11 / `Rp 20.104.980` | 1 / `Rp 15.243.000` | Selisih pemasukan & biaya terhapus |
| `Kitchen set Ghifari Purnama 2` | `completed` | 2 / `Rp 2.170.000` | 1 / `Rp 13.000.000` | Menggelembungkan kas masuk `13 jt` |
| `Kitchen set Bu Rita Grand Paris 2` | `completed` | 2 / `Rp 1.085.000` | 2 / `Rp 6.500.000` | Menggelembungkan kas masuk `6,5 jt` |
| `Kitchen Set Bu Lisa Serdam` | `active` | 4 / `Rp 2.886.000` | 0 / `Rp 0` | Mengurangi kas proyek `2,89 jt` |
| `Kitchen set Anton Siantan` | `completed` | 4 / `Rp 2.820.000` | 0 / `Rp 0` | Mengurangi kas dari `14,91 jt` → `11,59 jt` |
| `Kitcen set Serdam Jonni Candra` | `completed` | 5 / `Rp 2.338.000` | 0 / `Rp 0` | Membentuk `-4,6 jt` bersama DP `5 jt` |
| `Jahe merah` | `completed` | 2 / `Rp 215.000` | 0 / `Rp 0` | Membentuk selisih `-5,296 jt` vs `-5,081 jt` |
| `(Tanpa Proyek / Piutang Lama)` | `unknown` | 1 / `Rp 5.000.000` | 65 / `Rp 33.424.271` | Jurnal historis pra-F1 (`Piutang Usaha`) |
