# DETEKTOR-DAN-DAMPAK — Spesifikasi Detektor, Jenis Dampak Uang & Skor Kerapian (Fase E1–E2)

Setiap angka pada audit bisnis Froyek dihitung 100% secara deterministik oleh [businessAuditor.ts](../../agent-core/src/businessAuditor.ts) dan [planOrchestrator.ts](../../agent-core/src/planOrchestrator.ts) (tanpa LLM).

---

## 1. Enam Jenis Dampak Uang (`impact_kind`)

Prinsip Fase E2: **Jangan pernah menjumlahkan jenis berbeda menjadi satu label "kerugian".** Satu entitas (`entityType:entityId`) hanya dihitung **maksimal 1 kali per `impact_kind`** (nilai terbesar jika terkena beberapa aturan dalam jenis yang sama).

| `impact_kind` | Label Bahasa Awam | Arti & Keterangan ("Ini bukan otomatis kerugian") |
|---|---|---|
| `uang_bisa_ditagih` | **Uang yang bisa ditagih/masuk** | Tagihan/piutang pelanggan atau penawaran terkirim yang masih bisa ditagih/dikonfirmasi. |
| `uang_keluar_tanpa_bukti` | **Uang keluar tanpa bukti/nota** | Biaya yang sudah keluar tetapi foto atau nomor nota belum diunggah. **Bukan otomatis kerugian.** |
| `selisih_saldo` | **Selisih atau catatan saldo janggal** | Saldo kas negatif, jurnal debit≠kredit, total turunan tidak cocok, atau dugaan transaksi ganda yang perlu dicocokkan. |
| `nilai_pekerjaan_terancam` | **Nilai pekerjaan terlambat/terancam** | Sisa nilai kontrak/anggaran proyek aktif yang lewat target atau lama tidak diperbarui. |
| `kelebihan_biaya` | **Perkiraan kelebihan biaya dari rencana** | Realisasi/PO melampaui rencana anggaran (RAP), belanja tanpa pos RAP, atau hutang tanpa jadwal bayar. |
| `non_nominal` | **Tidak menyangkut uang langsung** | Kerapian master data, jadwal/progres tanpa foto bukti, atau absensi/profil karyawan. |

---

## 2. Daftar Detektor & Pemetaan `impact_kind` / Domain

| Detektor | Domain (Fase E) | `impact_kind` | Rumus Nilai Rp & Tingkat Prioritas |
|---|---|---|---|
| `piutang_jatuh_tempo` | `keuangan` | `uang_bisa_ditagih` | `amount - paid_amount`. `mendesak` jika umur > 30h atau >= Rp 10 jt. |
| `transaksi_tanpa_bukti_atau_ref` | `keuangan` | `uang_keluar_tanpa_bukti` | `total_amount` (>= Rp 100 rb). Dipecah: nominal < Rp 500 rb / umur > 90h / sudah berjurnal masuk **`catatan` (bisa nanti)**; >= Rp 5 jt tanpa jurnal & <= 90h = `mendesak`. Kebijakan pemilik `receipt_exempt_below_rp` dapat membebaskan nominal kecil. |
| `saldo_janggal` | `keuangan` | `selisih_saldo` | `abs(current_balance)` jika akun kas/bank < 0. `kritis`. |
| `jurnal_tidak_seimbang` | `keuangan` | `selisih_saldo` | `abs(SUM(debit) - SUM(credit))` > Rp 1. `kritis`. |
| `duplikat_transaksi` | `keuangan` | `selisih_saldo` | `(jumlah_baris - 1) * total_amount` untuk tanggal + proyek + nominal + uraian identik. |
| `total_turunan_tidak_cocok` | `keuangan` | `selisih_saldo` | `abs(recorded_total - computed_sum)` > Rp 1.000 (`total_spent`, `total_received`, `estimations`). |
| `hutang_tanpa_jadwal` | `keuangan` | `kelebihan_biaya` | `amount - paid_amount` jika tanpa `due_date` atau lewat jatuh tempo. |
| `outlier_nominal` | `keuangan` | `kelebihan_biaya` | `total_amount` > `max(10 * median, Rp 50 jt)`. |
| `tenggat_terlewat` | `proyek` | `nilai_pekerjaan_terancam` | Proyek aktif lewat `planned_end` (`total_budget * (1 - progress/100)`), item kerja = `0`. |
| `proyek_lama_tidak_diperbarui` | `proyek` | `nilai_pekerjaan_terancam` | Aktif tidak diperbarui >= 30 hari: `total_budget`. |
| `proyek_stagnan_n_hari` | `proyek` | `nilai_pekerjaan_terancam` | Aktif stagnan >= 7 hari: `total_budget * 10%`. |
| `realisasi_melebihi_rap` | `proyek` | `kelebihan_biaya` | `spent - rap_budget` bila > 105% pagu RAP. |
| `realisasi_tanpa_rap` | `proyek` | `kelebihan_biaya` | `total_amount` biaya yang belum tertaut ke `rap_item_id`. |
| `progres_tanpa_bukti` / `status_proyek_tidak_sesuai` | `proyek` | `non_nominal` | `0`. |
| `absensi_janggal` / `tidak_absen_n_hari` / `anggota_belum_aktivasi` / `peran_akses_janggal` | `sdm` | `non_nominal` | `0`. |
| `bon_menggantung` / `payroll_vs_absensi_tidak_cocok` | `sdm` | `kelebihan_biaya` | Nominal bon / selisih gaji bersih. |
| `pr_menggantung` / `po_tanpa_penerimaan` / `harga_po_menyimpang_rap` | `purchasing` | `kelebihan_biaya` | Estimasi PR / nilai PO tanpa GRN / selisih harga PO vs RAP. |
| `estimasi_menggantung` | `cs` | `uang_bisa_ditagih` | `total_selling_price` penawaran terkirim > 14 hari. |
| `portal_klien_basi` / `tiket_klien_belum_dijawab` | `cs` | `non_nominal` | `0`. |
| `pihak_master_kosong` / `proyek_metadata_tidak_lengkap` / `data_karyawan_tidak_lengkap` / `work_item_tanpa_bobot` / `duplikat_master_data` | **`kualitas_data`** | `non_nominal` | `0` (dipindahkan ke domain `kualitas_data` agar tidak membuat skor Kualitas Data palsu 100 saat master tidak lengkap). |
| `referensi_yatim` / `tanggal_tidak_masuk_akal` | `kualitas_data` | `selisih_saldo` | Nominal transaksi bila melekat pada biaya/jurnal tidak wajar, atau `0`. |

---

## 3. Rumus Skor Kerapian Bisnis (Tak-Jenuh) & Proyeksi Jujur

- Per domain aktif (`checkedCount > 0` dan memiliki detektor):
  - Ambil **bobot keparahan maksimum per entitas unik** di domain tersebut: `kritis = 1.5`, `tinggi = 1.0`, `sedang = 0.5`, `rendah / catatan = 0.15`.
  - Hitung `rasio = SUM(bobot_unik) / max(1, checkedCount, jumlah_entitas_bermasalah)`.
  - `skor_domain = round(100 / (1 + 2.6 * rasio))` (`0..100`).
  - **Domain kosong (`checkedCount === 0`):** `score = null`, status `'belum_dipindai'` (tampil `"Belum dipindai"`, **tidak pernah `100`**).
- **Total Skor:** Rata-rata tertimbang domain berstatus `'aktif'` (bobot dasar Keuangan 28%, Proyek 26%, SDM 16%, Kualitas Data 14%, Purchasing 8%, CS 8%, direnormalisasi ke domain aktif; jika seluruh domain kosong → `null` `"Belum dipindai"`).
- **Proyeksi Skor (`projectHealthAfterSteps`):** Mengeluarkan semua temuan yang ditangani langkah rencana aktif (non-Kelas D, non-ditolak/gagal) dan menghitung ulang skor. Selama rencana masih `menyusun` atau `tertunda`, `projectedTotalScore = null` → UI menampilkan `"Belum bisa diperkirakan"`.
