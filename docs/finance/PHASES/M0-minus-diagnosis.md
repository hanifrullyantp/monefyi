# FASE M0 — Diagnosis Berbukti "Minus Palsu" Keuangan Bisnis (Tenant `Intero`)

- **Tanggal Audit (WIB):** `2026-12-09`
- **Tenant / Organisasi:** `Intero` (`org_id = 072144fe-05e4-45c4-9138-61a62cdb18f8`, slug `platform-admin-3a7bd51b`)
- **Mode Audit:** Read-only terhadap Supabase produksi (`zzwqfmdyncxbolestkqp`) + audit kode sumber workspace.
- **Kesimpulan Utama:** Seluruh angka minus (`-Rp 179.019.149` kas dan `-Rp 298.594.878` laba kumulatif) **bukan kerugian usaha nyata**, melainkan artefak data lama & akuntansi belum sinkron:
  1. **7 transaksi pemasukan `received` senilai `Rp 198.200.000`** belum masuk jurnal (`journal_entry_id IS NULL`), padahal biayanya sudah terposting ke buku besar (`-Rp 149.583.687` saldo kas proyek di 6 proyek tersebut). Hanya dari sinkronisasi 7 pemasukan ini, total kas berubah dari `-Rp 179.019.149` menjadi **`+Rp 19.180.851`**.
  2. **14 dari 16 akun kas** (`13` proyek `completed` + `1` kas proyek selesai lainnya) tetap dijumlahkan ke Total Kas tanpa memisahkan proyek **Aktif Sekarang** (`2` proyek `active`) vs **Selesai/Arsip** (`13` proyek `completed`).
  3. **`Uang Muka Klien` sebesar `Rp 148.000.000`** (`KANOPI ALOEVERA` `Rp 75 jt`, `Pintu Aloevera` `Rp 25 jt`, `KITCHEN SET FINA` `Rp 15 jt`, `Anton Siantan` `Rp 15 jt`, `Ghifari Purnama 2` `Rp 13 jt`, `Bu Rita` `Rp 5 jt`) masih diparkir sebagai kewajiban di **Pasiva → Lainnya**, sementara HPP/biayanya sudah diakui ke Beban (`matching principle` terputus sehingga Laba tertekan `-Rp 148 jt`).
  4. **Biaya melebihi pemasukan pada proyek aktif `KANOPI ALOEVERA` (`-Rp 80.337.696`)** serta 2 proyek selesai tanpa pemasukan (`KITCHEN SET DEWI` `-Rp 17.876.100`, `Jahe merah` `-Rp 5.296.000`), karena dibiayai kas utama/owner tanpa jurnal transfer pendanaan atau pemasukan belum diinput.
  5. **Invarian K1 *false-pass*:** `overviewCards.ts` memanggil `evaluateReportInvariants` dengan `totalAktiva: 0`, `totalPasiva: 0`, hanya baris bulan berjalan, dan belum memiliki cek `no_negative_cash`.

---

## M0-A — Peta Lengkap Akun Kas (`type = 'kas'`)

Semua 16 akun `type = 'kas'` di tenant `Intero` berstatus `is_active = true`, memiliki **`current_balance == replay_balance` (0 drift)**.

| Akun Kas | Project ID | Status Proyek | Saldo `current_balance` (Rp) | Saldo Replay Jurnal (Rp) | Baris Jurnal | Tgl Pertama → Terakhir |
|---|---|---|---:|---:|---:|---|
| Kas KANOPI ALOEVERA | `b2c8eab8-...` | `active` | -80.337.696 | -80.337.696 | 136 | 2026-07-29 → 2026-11-15 |
| Kas furniture cece | `65e010fa-...` | `completed` | -45.076.786 | -45.076.786 | 82 | 2026-06-13 → 2026-06-13 |
| Kas Kitchen Set Kota Baru - Fitrah | `548a2938-...` | `completed` | -34.198.200 | -34.198.200 | 104 | 2026-06-05 → 2026-06-05 |
| Kas Proyek Paris 2 Cece | `f7f5016b-...` | `completed` | -27.218.080 | -27.218.080 | 50 | 2026-06-04 → 2026-07-13 |
| Kas Aloevera | `af94ce22-...` | `completed` | -23.068.350 | -23.068.350 | 12 | 2026-06-12 → 2026-06-12 |
| Kas KITCHEN SET DEWI | `5d780d27-...` | `completed` | -17.876.100 | -17.876.100 | 50 | 2026-09-27 → 2026-09-27 |
| Kas Meja Kursi Dodi | `4c785961-...` | `completed` | -10.950.971 | -10.950.971 | 27 | 2026-06-13 → 2026-06-13 |
| Kas Jahe merah | `16c28b29-...` | `completed` | -5.296.000 | -5.296.000 | 15 | 2026-09-27 → 2026-09-28 |
| Kas Kitcen set Serdam Jonni Candra | `2c7ab272-...` | `completed` | -4.639.300 | -4.639.300 | 38 | 2026-08-03 → 2026-08-06 |
| **Kas Bisnis** (Umum) | *(null)* | `business` | **-318.000** | **-318.000** | 5 | 2026-06-25 → 2026-06-25 |
| Kas Kitchen Set Bu Lisa Serdam | `c39b169b-...` | `active` | +8.160.890 | +8.160.890 | 111 | 2026-11-10 → 2026-11-15 |
| Kas Pintu Aloevera | `09926f4d-...` | `completed` | +8.241.430 | +8.241.430 | 59 | 2026-04-06 → 2026-08-17 |
| Kas KITCHEN SET FINA | `287006f9-...` | `completed` | +8.377.540 | +8.377.540 | 53 | 2026-07-07 → 2026-09-03 |
| Kas Kitchen set Anton Siantan | `7eeab235-...` | `completed` | +11.598.313 | +11.598.313 | 50 | 2026-07-16 → 2026-07-27 |
| Kas Kitchen set meja cor ... Bu Rita | `b1094a7b-...` | `completed` | +12.009.635 | +12.009.635 | 40 | 2026-08-04 → 2026-09-09 |
| Kas Kitchen set Ghifari Purnama 2 | `b09cf1a4-...` | `completed` | +21.572.526 | +21.572.526 | 38 | 2026-06-27 → 2026-11-06 |

### Rekonsiliasi Angka Layar
- **Kas Utama (`Kas Bisnis`):** `-Rp 318.000` (tampil `-0,3 jt`)
- **Total Kas Proyek (15 akun):** `-248.661.483 + 69.960.334` = **`-Rp 178.701.149`** (tampil `-178,7 jt`; pada tangkapan layar lama `-178,5 jt` karena pembulatan `toFixed(1)` sebelum transaksi terakhir `-Rp 200 rb`)
- **Total Kas Bisnis (Hero / Kartu 1):** `-318.000 + (-178.701.149)` = **`-Rp 179.019.149`** (cocok 100% sampai satuan Rupiah!)
- **Total Aktiva Neraca:** `-179.019.149` (Kas) `+ 33.424.271` (Piutang Usaha) = **`-Rp 145.594.878`** (cocok 100% dengan `-Rp 145.594.878` di layar!).
- **Jika dipisahkan per status proyek:**
  - **Aktif Sekarang (`active` + `Kas Bisnis`):** `-318.000 - 80.337.696 + 8.160.890` = **`-Rp 72.494.806`**
  - **Selesai (`completed`):** **`-Rp 106.524.343`** (didominasi 7 pemasukan `completed` yang belum terjurnal senilai `+Rp 198.200.000`).

---

## M0-B — Penelusuran Akun/Proyek Kas Negatif

| Akun / Proyek | Status | Saldo Kas (Rp) | Pemasukan `received` (Rp) | Biaya Realisasi (Rp) | Jurnal (`Rev / DP / HPP`) | Klasifikasi Penyebab |
|---|---|---:|---:|---:|---|---|
| Kas KANOPI ALOEVERA | `active` | -80.337.696 | 75.000.000 | 148.448.696 | `0 / 75,0jt / 148,4jt` | **(2) & (4)** Biaya melebihi DP `75 jt`; seluruh DP diparkir di `uang_muka_klien` (belum diakui pendapatan); kekurangan kas dibiayai kas utama/owner tanpa transfer. |
| Kas furniture cece | `completed` | -45.076.786 | 57.500.000 | 45.076.786 | `0 / 0 / 45,1jt` | **(1) & (5)** Pemasukan `57,5 jt` berstatus `received` tapi `journal_entry_id IS NULL` (belum sinkron). Jika diposting, kas = **`+12.423.214`**. |
| Kas Kitchen Set Kota Baru - Fitrah | `completed` | -34.198.200 | 47.000.000 | 34.198.200 | `0 / 0 / 34,2jt` | **(1) & (5)** Pemasukan `47,0 jt` belum sinkron ke jurnal. Jika diposting, kas = **`+12.801.800`**. |
| Kas Proyek Paris 2 Cece | `completed` | -27.218.080 | 52.200.000 | 27.218.080 | `0 / 0 / 27,2jt` | **(1) & (5)** 2 pemasukan (`20 jt + 32,2 jt`) belum sinkron ke jurnal. Jika diposting, kas = **`+24.981.920`**. |
| Kas Aloevera | `completed` | -23.068.350 | 25.000.000 | 23.068.350 | `0 / 0 / 23,1jt` | **(1) & (5)** Pemasukan `25,0 jt` belum sinkron ke jurnal. Jika diposting, kas = **`+1.931.650`**. |
| Kas KITCHEN SET DEWI | `completed` | -17.876.100 | 0 | 17.876.100 | `0 / 0 / 17,9jt` | **(2) / (5)** Proyek `completed` tanpa record pemasukan sama sekali; biaya `17,88 jt` dibiayai kas owner/utama atau pemasukan belum diinput. |
| Kas Meja Kursi Dodi | `completed` | -10.950.971 | 11.500.000 | 10.950.971 | `0 / 0 / 11,0jt` | **(1) & (5)** Pemasukan `11,5 jt` belum sinkron ke jurnal. Jika diposting, kas = **`+549.029`**. |
| Kas Jahe merah | `completed` | -5.296.000 | 0 | 5.081.000 | `0 / 0 / 5,1jt` | **(2) / (5)** Proyek `completed` tanpa pemasukan; biaya dibiayai kas owner/utama. |
| Kas Kitcen set Serdam Jonni Candra | `completed` | -4.639.300 | 11.770.000 | 9.071.300 | `6,8jt / 0 / 9,1jt` | **(1)** Pemasukan DP `5,0 jt` belum sinkron (`1` biaya `Rp 0` juga belum sinkron). Jika `5 jt` diposting, kas = **`+360.700`**. |
| Kas Bisnis | `business` | -318.000 | 0 | 0 | `0 / 0 / 0` | **(2)** Penarikan/biaya umum Rp 318 rb sebelum saldo awal diset. |

---

## M0-C — Penelusuran Laba Kumulatif `-Rp 298.594.878`

Rincian per bulan (WIB) dari `planner_journal_lines`:

| Bulan | Pendapatan (Rp) | HPP (Rp) | Opex (Rp) | Legacy `laba` (Rp) | Laba Bersih Bulan (Rp) |
|---|---:|---:|---:|---:|---:|
| `2026-04` – `2026-05` | 0 | 0 | 0 | 0 | 0 |
| `2026-06` | 0 | 140.000.387 | 0 | +31.096.021 | -108.904.366 |
| `2026-07` | 32.165.000 | 16.398.687 | 0 | +8.983.250 | +24.749.563 |
| `2026-08` | 22.013.000 | 52.242.870 | 0 | -25.810.730 | -56.040.600 |
| `2026-09` | 10.000.000 | 38.317.945 | 0 | -3.855.000 | -32.172.945 |
| `2026-10` | 13.064.000 | 0 | 0 | 0 | +13.064.000 |
| `2026-11` | 63.645.000 | 219.254.280 | 0 | +16.318.750 | -139.290.530 |
| **Total** | **140.887.000** | **466.214.169** | **0** | **+26.732.291** | **-298.594.878** |

- **Proyek penyumbang minus terbesar pada Laba:**
  1. `KANOPI ALOEVERA` (`active`): Pendapatan `Rp 0` (`Rp 75 jt` masih di `uang_muka_klien`) vs HPP `Rp 148.448.696`.
  2. 5 proyek `completed` yang pemasukannya (`193,2 jt`) belum masuk jurnal (`furniture cece`, `Fitrah`, `Paris 2 Cece`, `Aloevera`, `Meja Kursi Dodi`): HPP total `Rp 140.512.387` terakui di beban tanpa pendapatan penyeimbang.
  3. Proyek `completed` dengan sebagian DP masih di `uang_muka_klien`: `Pintu Aloevera` (`DP 25 jt`), `KITCHEN SET FINA` (`DP 15 jt`), `Anton Siantan` (`DP 15 jt`), `Ghifari Purnama 2` (`DP 13 jt`), `Bu Rita` (`DP 5 jt`) → total **`Rp 73.000.000`** pada proyek yang **sudah `completed`**!
- **Profit Bulan Berjalan (`2026-12`):** `Rp 0` karena belum ada jurnal bertanggal Desember 2026.

---

## M0-D — Penelusuran Pasiva `"Lainnya"` (`Rp 148.000.000`)

Akun non-kas bersaldo aktif di tenant `Intero`:
- **`Uang Muka Klien`** (`type = uang_muka_klien`, `category = pasiva`): **`Rp 148.000.000`**
  - Rincian per proyek:
    - `KANOPI ALOEVERA` (`active`): `Rp 75.000.000` (berpasangan dengan HPP `Rp 148,45 jt` yang sudah terakui)
    - `Pintu Aloevera` (`completed`): `Rp 25.000.000` (proyek sudah selesai, seharusnya diakui pendapatan!)
    - `KITCHEN SET FINA` (`completed`): `Rp 15.000.000` (proyek sudah selesai)
    - `Kitchen set Anton Siantan` (`completed`): `Rp 15.000.000` (proyek sudah selesai)
    - `Kitchen set Ghifari Purnama 2` (`completed`): `Rp 13.000.000` (proyek sudah selesai)
    - `Kitchen set meja cor ... Bu Rita` (`completed`): `Rp 5.000.000` (proyek sudah selesai)
- **`Hutang Dagang`**: `Rp 5.000.000`
- **`Laba Periode Berjalan` (legacy `laba`)**: `+Rp 26.732.291`
- **`Pendapatan Proyek` − `HPP`** (`140.887.000 - 466.214.169`): `-Rp 325.327.169` → ditambah legacy `laba` = **`-Rp 298.594.878`** → Total Pasiva = `148.000.000 + 5.000.000 - 298.594.878` = **`-Rp 145.594.878`**.

---

## M0-E — Penelusuran 8 Transaksi Belum Tersinkron (`journal_entry_id IS NULL`)

Semua 8 baris berstatus aktif (`deleted_at IS NULL`, `status NOT IN ('cancelled','dividend')`):

| Jenis | Tanggal | Proyek | Status Proyek | Nominal (Rp) | Keterangan | Kelayakan Posting |
|---|---|---|---|---:|---|---|
| Pemasukan | `2026-07-13` | Kitchen set Cece | `completed` | 32.200.000 | pelunasan selesai | Aman (tidak ganda; proyek belum punya `j_revenue/j_dp`) |
| Biaya | `2026-06-28` | Kitcen set Serdam Jonni Candra | `completed` | 0 | Pembelian | Nilai `Rp 0` — tandai/abaikan atau nolkan jurnal tanpa dampak kas |
| Pemasukan | `2026-06-24` | Kitcen set Serdam Jonni Candra | `completed` | 5.000.000 | DP pekerjaan | Aman (jurnal proyek baru mencatat `6,77 jt` dari total `11,77 jt`) |
| Pemasukan | `2026-06-13` | furniture cece | `completed` | 57.500.000 | dp sampai lunas | Aman (`j_revenue = 0`, `j_dp = 0`) |
| Pemasukan | `2026-06-12` | Aloevera | `completed` | 25.000.000 | dp 2x bayar | Aman (`j_revenue = 0`, `j_dp = 0`) |
| Pemasukan | `2026-06-05` | Kitchen Set Kota Baru - Fitrah | `completed` | 47.000.000 | gabungan dri dp sampai pelunasan | Aman (`j_revenue = 0`, `j_dp = 0`) |
| Pemasukan | `2026-06-04` | Kitchen set Cece | `completed` | 20.000.000 | DP pertama kitchen set | Aman (`j_revenue = 0`, `j_dp = 0`) |
| Pemasukan | `2026-05-21` | Meja Kursi Dodi | `completed` | 11.500.000 | PELUNASAN SELESAI | Aman (`j_revenue = 0`, `j_dp = 0`) |

**Total 7 pemasukan belum tersinkron:** **`Rp 198.200.000`** (semuanya berstatus `received` dan aman diposting).

---

## M0-F — Audit Kode Sumber

1. **`overviewCards.ts` (baris 169–175):** Memanggil `evaluateReportInvariants` dengan `totalAktiva: 0`, `totalPasiva: 0`, dan `periodLines: input.monthLines` saja (tanpa `allLinesReplay` maupun cek `no_negative_cash`), sehingga badge **"Invarian K1 Lulus"** tampil *false-pass* padahal kas `-Rp 179 jt`.
2. **Selector Total Kas terpecah (duplikasi logika):**
   - `overviewCards.ts` (`wallets` filter `a.type === 'kas'` semua aktif tanpa filter status proyek).
   - `dbAdapter.ts` (`computeLedgerTotals` memisah `project_id` vs `null`, tetapi menjumlahkan seluruh proyek `completed`).
   - `AppContext.tsx` & `Dashboard.tsx` & `BalanceSheetV2.tsx` & `Kas.tsx` & `DividendTwoModePanel.tsx` menerima angka yang tidak berasal dari satu selector `getBusinessCashPosition`.
3. **Filter status proyek tidak ada:** `totalCash`, `card2Projects`, dan daftar kas proyek mencampur proyek `active` (2 proyek) dengan proyek `completed` (13 proyek).
4. **Neraca kumulatif tanpa cut-off & pemisahan Laba Berjalan vs Laba Ditahan:** `computeLedgerTotals` belum mendukung `asOf` akhir bulan serta belum memisahkan `Aktif Sekarang` vs `Selesai/Arsip` vs `Per Bulan`.
5. **Konsistensi WIB (`todayWib`/`monthRangeWib`):** `overviewCardsService.ts`, `periodCloseService.ts`, dan `reports/index.ts` sudah konsisten memakai `todayWib` / `monthRangeWib`, sedangkan `keuangan-bisnis/context/AppContext.tsx` masih memakai `new Date().toISOString().slice(0, 10)` di beberapa default tanggal.

---

## Ringkasan Sumber Minus & Perbaikan yang Diusulkan

| Sumber Minus | Proyek / Akun | Dampak (Rp) | Penyebab | Perbaikan yang Diusulkan |
|---|---|---:|---|---|
| Pemasukan `received` belum dijurnal | 6 proyek `completed` (7 transaksi) | **-198.200.000** | `journal_entry_id IS NULL` dari masa sebelum F1 aktif | **Fase M2:** Sinkron 7 pemasukan via RPC atomik (1 klik konfirmasi user). |
| DP proyek selesai belum diakui pendapatan | 5 proyek `completed` (`Pintu Aloevera`, `FINA`, `Anton`, `Ghifari`, `Bu Rita`) | **-73.000.000** *(ke Laba & Lainnya)* | `Uang Muka Klien` belum direklasifikasi ke `Pendapatan Proyek` saat proyek selesai | **Fase M1/M2:** Tampilkan nama akun nyata + opsi pengakuan DP saat tutup/rapikan proyek. |
| Biaya proyek aktif melebihi DP | `KANOPI ALOEVERA` (`active`) | **-80.337.696** | DP `75 jt` diparkir di `Uang Muka Klien`, biaya `148,45 jt` dibiayai kas utama/owner tanpa transfer tercatat | **Fase M2:** Wizard pendanaan proyek (Dr Kas Proyek / Cr Kas Utama atau Pinjaman Owner) & pengakuan progres DP. |
| Proyek lama tanpa pemasukan tercatat | `KITCHEN SET DEWI` (`-17,88 jt`), `Jahe merah` (`-5,30 jt`) | **-23.172.100** | Proyek `completed` lama dibiayai kas owner/utama atau pemasukan tidak diinput | **Fase M2:** Wizard tutup/arsipkan proyek lama + jurnal pendanaan/penyesuaian saldo awal atas persetujuan user. |
| Kas Bisnis tanpa saldo awal | `Kas Bisnis` | **-318.000** | Pengeluaran awal sebelum saldo awal kas diset | **Fase M2:** Input saldo kas riil perusahaan hari ini → draf jurnal penyesuaian saldo awal. |
| Pencampuran proyek `completed` ke kas aktif | 13 proyek `completed` | **-106.524.343** *(netto)* | Tidak ada pemisahan tampilan `Aktif Sekarang` vs `Selesai/Arsip` | **Fase M1:** Selector `getBusinessCashPosition` + 3 tab pandangan (`Aktif Sekarang`, `Selesai/Arsip`, `Per Bulan`). |

