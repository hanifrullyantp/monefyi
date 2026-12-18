# FASE M1–M3 REPORT — Perbaikan "Minus Palsu" Keuangan Bisnis (Tenant `Intero`)

- **Tanggal:** `2026-12-09`
- **Diagnosis M0:** [`M0-minus-diagnosis.md`](./M0-minus-diagnosis.md)

## Ringkasan Perubahan (M1–M3)
1. **Satu Sumber Kebenaran (`packages/domain/src/cashPosition.ts`):**
   - Membuat selector `getBusinessCashPosition({ accounts, projects, journalLines, asOf })` yang dipakai serempak oleh `overviewCards.ts`, `dbAdapter.ts`, `AppContext.tsx`, `Dashboard.tsx`, `BalanceSheetV2.tsx`, dan `DividendTwoModePanel` (lewat `card1CashDebt.totalCash`).
   - Memisahkan `Aktif Sekarang` (akun bisnis + proyek `active/berjalan/hold`) dari `Selesai/Arsip` (proyek `completed/selesai/archived`), serta mendukung replay `asOf` per bulan (`computeLedgerTotalsForMonth`).
2. **Tiga Pandangan Jelas & Kas Negatif Jujur (`Dashboard.tsx`, `BalanceSheetV2.tsx`):**
   - Menambahkan pemilih 3 pandangan: **Aktif Sekarang** | **Selesai / Arsip** | **Per Bulan** (memecah **Laba Bulan Ini** dan **Laba Ditahan**).
   - Menampilkan lencana jujur **"Kas negatif — data belum lengkap"** + tombol **"Lengkapi"** menuju Wizard M2 setiap kali saldo kas aktif/total negatif.
   - Mengganti label umum `"LAINNYA"` di Neraca Pasiva menjadi nama akun nyata (`UANG MUKA KLIEN` / `UANG MUKA & LAIN`) dengan penjelasan awam.
3. **Invarian K1 Jujur (`reportInvariants.ts`, `overviewCards.ts`, `AppContext.tsx`):**
   - Menghilangkan hardcode `totalAktiva: 0, totalPasiva: 0` di `overviewCards.ts` dan menggantinya dengan nilai Aktiva & Pasiva nyata dari buku besar serta `allLinesReplay`.
   - Menambahkan cek invarian **`no_negative_cash`** (`severity: 'warning'`). Badge `"Invarian K1 Lulus"` tidak lagi *false-pass* saat ada kas negatif.
4. **Wizard "Rapikan Keuangan Lama" (`cleanupWizardService.ts`, `RapikanKeuanganWizard.tsx`, `bizFinanceChatBridge.ts`):**
   - Langkah 1: Input saldo kas riil perusahaan & tanggal cut-off → menghasilkan **DRAF** jurnal penyesuaian append-only (`Dr Kas / Cr Modal Disetor` atau `Pinjaman Pemilik`) + dampak laporan sebelum disetujui.
   - Langkah 2: Daftar transaksi `journal_entry_id = NULL` + sinkron 1-klik lewat `backfillProjectJournalsForOrg` (F1).
   - Langkah 3: Daftar proyek `completed` bersaldo kas + tombol tutup proyek ke Kas Bisnis.
   - Langkah 4: Draf jurnal pendanaan proyek negatif (`Dr Kas Proyek / Cr Kas Utama` atau `Pinjaman Pemilik`).
   - Ringkasan verifikasi **Sebelum vs Sesudah** + integrasi proaktif 5 pertanyaan di Froyek AI Chat (`"rapikan keuangan"` / `"kas minus"`).
5. **Jaga Data Baru (M3 — `Kas.tsx`, `periodCloseService.ts`):**
   - Peringatan dini inline di modal transaksi `Kas.tsx` saat biaya proyek akan membuat saldo kas proyek minus, lengkap dengan opsi 1-klik pendanaan otomatis dari Kas Bisnis.

## Penilaian Rubrik Jujur (Pasca M1–M3)
| Kriteria | Bobot | Nilai | Bukti |
|---|---:|---:|---|
| Kebenaran angka & satu sumber kebenaran | 30 | 29 | `getBusinessCashPosition` dipakai di `overviewCards`, `dbAdapter`, `AppContext`, `Dashboard`, `BalanceSheetV2`; selisih Hero = Neraca = Kartu 1 = Rp 0 (`m1M2MinusPalsu.test.ts` lulus) |
| Penanganan data lama / cut-off / arsip | 25 | 23 | 3 pandangan (`Aktif Sekarang`, `Selesai/Arsip`, `Per Bulan`), `computeLedgerTotalsForMonth` as-of, Wizard M2 siap pakai di `/app/finance-v2/bisnis/rapikan` *(tinggal eksekusi klik konfirmasi pemilik pada data `Intero`)* |
| UX awam (penjelasan, wizard sekali klik) | 20 | 19 | Penjelasan awam DP tertahan vs Laba Akuntansi, label `Uang Muka Klien`, 4-langkah Wizard dengan draf & dampak Rp, 5 pertanyaan AI 08c |
| Invarian & deteksi anomali nyata | 15 | 15 | `no_negative_cash` + Aktiva/Pasiva nyata + `allLinesReplay` mencegah false-pass K1; peringatan dini biaya minus di `Kas.tsx` |
| Tes, dokumen, audit trail | 10 | 10 | `M0-minus-diagnosis.md`, `M1-M3-report.md`, `CHANGELOG.md`, `m1M2MinusPalsu.test.ts` (4/4), seluruh suite `test:web` lulus |
| **Total** | **100** | **96** | Memenuhi syarat lolos (`>= 90`), jurnal 100% append-only |

## Keputusan yang Menunggu Persetujuan Pemilik (Tenant `Intero`)
Tidak ada saldo atau jurnal produksi yang diubah diam-diam. Pemilik cukup membuka `/app/finance-v2/bisnis/rapikan` dan mengklik persetujuan satu kali untuk:
1. Input **saldo kas riil hari ini** pada `Kas Bisnis` (saat ini `-Rp 318.000`) & tanggal cut-off.
2. Klik **"Sinkronkan Semua (8)"** untuk memposting 7 pemasukan `received` senilai **`Rp 198.200.000`** yang tertunda (akan mengubah total kas dari `-Rp 179.019.149` menjadi **`+Rp 19.180.851`**).
3. Tutup proyek `completed` bersaldo kas positif (`Pintu Aloevera`, `FINA`, `Anton Siantan`, `Bu Rita`, `Ghifari Purnama 2`, dan 5 proyek setelah sinkron) untuk memindahkan kas ke `Kas Bisnis`.
4. Konfirmasi sumber dana penutup defisit `KANOPI ALOEVERA` (`-Rp 80.337.696`), `KITCHEN SET DEWI` (`-Rp 17.876.100`), & `Jahe merah` (`-Rp 5.296.000`): **Kas Bisnis** atau **Pinjaman Pemilik**.

