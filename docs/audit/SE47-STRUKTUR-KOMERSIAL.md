# Ringkasan Struktur Biaya Komersial Berdasarkan SE 47/SE/Dk/2026

Dokumen ini merangkum dasar regulasi resmi yang tersedia di repositori untuk struktur biaya tak langsung, overhead & profit, SMKK, dan PPN (menutup temuan **E-01** dan **E-02** pada `docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md`).

---

## 1. Kutipan Sumber Resmi di Repositori

1. **Biaya Umum dan Keuntungan (Overhead & Profit) — SE 47/SE/Dk/2026 Lampiran VI hlm. 5137** (`data/sources/se-47-2026/se-47-2026-10904.pdf`, *pdfPage* 44, sub-bab 6.c–7):
   - *Poin 6.c:* *"Biaya tidak langsung yang merupakan biaya umum dan keuntungan ditentukan berdasarkan interval **10% - 15%**, contoh **maksimum 15%** dari jumlah harga poin b)"* (yaitu jumlah biaya langsung tenaga kerja + bahan + peralatan).
   - *Poin 7:* *"Perkiraan biaya pelaksanaan pekerjaan yang disebut harga perkiraan perencana (HPP) atau harga perkiraan sendiri (HPS) merupakan jumlah dari harga total seluruh mata pembayaran ditambah dengan Pajak Pertambahan Nilai (PPN)."*

2. **Format Struktur Harga Satuan Pekerjaan (HSP) — SE 47/SE/Dk/2026 Lampiran VII hlm. 6441** (`data/sources/se-47-2026/se-47-2026-10906.pdf`, *pdfPage* 12):
   - `A` = Jumlah Harga Tenaga Kerja
   - `B` = Jumlah Harga Bahan
   - `C` = Jumlah Harga Peralatan
   - `D = A + B + C` (Biaya Langsung)
   - `E = Biaya Umum dan Keuntungan (10% - 15%) x D`
   - `F = D + E` (Harga Satuan Pekerjaan)

3. **Pengecualian Biaya Tidak Langsung pada SMKK — SE 47/SE/Dk/2026 Lampiran III hlm. 234** (`data/sources/se-47-2026/se-47-2026-10899.pdf`, *pdfPage* 28):
   - *"Biaya Tidak Langsung yang terdiri atas Biaya Umum (Overhead) dan Keuntungan (Profit) **tidak boleh disertakan dalam semua Mata Pembayaran Penerapan SMKK**."*

---

## 2. Diagnosis Masalah Sebelum Fase F (`E-01`, `E-02`)

- **Hitung Ganda Biaya Tak Langsung (`1,39×`):** Sebelumnya `DEFAULT_RAP_CONFIG` menetapkan `indirectPercent = 6%` dan `contingencyPercent = 4%` di atas biaya langsung (`rap = direct * 1,1024`), lalu menambahkan `overhead 8% + profit 7%` (`sellingPrice = direct * 1,2524`) dan PPN `11%` (`total = direct * 1,3902`). Menurut SE 47 hlm. 5137 & 6441, biaya umum konstruksi **sudah termasuk** di dalam komponen *Biaya Umum dan Keuntungan* (`10%–15%`). Akibatnya, biaya umum dihitung dua kali (`6%` + `8%` = `14%` biaya umum sebelum `7%` profit).
- **Basis Markup Tidak Eksplisit (`E-02`):** Seluruh UI & rekap harus menampilkan apakah overhead & profit dihitung terhadap biaya langsung bersih (`direct`, standar SE 47 hlm. 5137) atau terhadap RAP termasuk kontingensi (`rap`), serta dapat dikonfigurasi per profil komersial.

---

## 3. Profil Komersial Resmi Engine RAB (Fase F)

| ID Profil | Label | Biaya Tak Langsung Terpisah | Kontingensi | Overhead | Profit | Total O&P | Basis Markup | PPN Default | Rujukan & Kegunaan |
|---|---|---:|---:|---:|---:|---:|---|---|---|
| `hps_pemerintah` | HPS / Pemerintah (SE 47) | 0% | 0% | 5% (8% opsional) | 5% (7% opsional) | 10% (maks 15%) | `direct` | Aktif (11%) | SE 47 hlm. 5137 & 6441 (tanpa hitung ganda; SMKK `0%` O&P) |
| `kontraktor_swasta` | Kontraktor Swasta / Turnkey | 0% | 3% | 7% | 8% | 15% | `direct` | Nonaktif (0% / opsi) | Rumah tinggal swasta non-PKP / kontraktor dengan cadangan risiko 3% terpisah |
| `borongan_tukang` | Borongan Jasa / Tukang Lokal | 0% | 0% | 0% | 5% | 5% | `direct` | Nonaktif (0%) | Perbandingan RAB tukang / pengawasan minimal (`rab_kontraktor` rumah sederhana) |

> **Catatan Kontingensi:** Nilai `indirectPercent` bawaan dinolkan (`0%`) agar tidak tumpang tindih dengan *overhead*. Pengguna/kontraktor tetap dapat mengaktifkan `contingencyPercent` secara eksplisit (mis. `3%` pada profil Kontraktor Swasta atau `4%` di pengaturan kustom) untuk cadangan risiko non-SE 47.
