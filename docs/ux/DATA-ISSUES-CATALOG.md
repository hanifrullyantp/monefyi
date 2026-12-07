# DATA-ISSUES-CATALOG — Katalog Kualitas Data Lama (`A3`, `SELECT`-Only)

**Organisasi Referensi:** Org Uji Terautentikasi (`072144fe-05e4-45c4-9138-61a62cdb18f8`)  
**Skor Kerapian Bisnis SEBELUM:** **`29 / 100`** (`694` temuan pada generator audit, `607` entitas unik; Keuangan `0`, Proyek `0`, SDM `30`, Kualitas Data `100`, CS `100`, Purchasing `Belum ada data`).  
**Aturan Mutlak:** Nama pelanggan/proyek disamarkan; **NOL penghapusan**; perbaikan hanya melalui dry-run + snapshot sebelum/sesudah + alasan + Undo.

---

## Ringkasan Katalog Isu Data Lama

| ID Isu | Entitas / Tabel | Aturan yang Dilanggar | Jumlah | Dampak Rupiah (Terdeduplikasi) | Aman Otomatis? | Butuh Jawaban Pemilik? | Rencana Penanganan |
|---|---|---|---:|---:|---|---|---|
| **ISS-01** | `planner_projects` | Status `completed` (`Selesai`) tetapi `progress_pct < 100` (`10` proyek `0%`, `2` proyek `55%`). | **12** proyek | Rp 0 (distorsi rata-rata progres) | Tidak (asumsi 100% perlu konfirmasi) | **Ya** (tebakan awal: set `100%`) | Pemandu tanya 1 klik: *"12 proyek bertanda Selesai masih tertulis 0%–55%. Apakah sudah selesai penuh (100%)?"* |
| **ISS-02** | `planner_projects` | Status `active` tetapi `planned_end` sudah lewat (`2026-09-01`, serapan 96,8%, progres `8,25%`), plus 2 proyek aktif bertarget hari ini berprogres `0%`. | **3** proyek (`1` lewat lama, `2` tepat hari ini) | **Rp 140.757.066** (sisa anggaran proyek terlambat) | Tidak | **Ya** (tebakan awal: perpanjang target / tandai selesai) | Pemandu tanya status nyata lapangan untuk masing-masing proyek aktif yang tertinggal. |
| **ISS-03** | `planner_projects` | Proyek tanpa rincian RAB/RAP (`planner_rap_items = 0`, anggaran `Rp 0`, status `completed`). | **1** proyek | Rp 0 | Tidak | **Ya** (tandai proyek internal/tanpa RAB) | Pemandu menawarkan catat sebagai proyek non-RAB atau tambahkan RAB ringkas. |
| **ISS-04** | `planner_receivables` | Catatan belanja workshop, gaji tukang, atau transfer internal/pemilik masuk ke tabel **Piutang** (`WORKSHOP : ...`, `OWNER : ...`, `Pemilik-Akun : ...`). | **52–56** baris (`52` lewat tempo > 90 hari, `4` tanggal cacat `20266-07-25`/`NULL`, `2` grup duplikat identik) | **Rp 14.110.257** (`Rp 13.770.250` lewat tempo) | Sebagian (tandai duplikat identik / tanggal cacat) | **Ya** (apakah piutang klien nyata atau catatan belanja internal?) | Pemandu menampilkan ringkasan terkelompok (Belanja Workshop vs Nama Pemilik vs Proyek) dengan 1 pilihan cepat `"Tandai sebagai catatan internal (bukan tagihan klien)"`. |
| **ISS-05** | `planner_cost_realizations` | Realisasi biaya tanpa tautan pos anggaran (`rap_item_id IS NULL`). | **22** baris | **Rp 2.303.000** | Sebagian (jika nama proyek & uraian cocok 100%) | **Ya** (pilih pos atau biarkan biaya umum) | Pemandu tawarkan pos RAP paling mirip atau kategorikan `"Biaya umum proyek"`. |
| **ISS-06** | `planner_cost_realizations` | Dugaan duplikat pencatatan biaya (proyek, tanggal, nominal, uraian identik). | **11** grup | **Rp 1.290.500** | Tidak (risiko salah tandai pembelian 2x di hari yang sama) | **Ya** | Pemandu tampilkan 2 baris kembar berdampingan: `"Beli dua kali"` vs `"Salah catat ganda (arsipkan duplikat)"`. |
| **ISS-07** | `planner_cost_realizations` | Nominal biaya `<= 0` (`1` baris) & realisasi tanpa `party_id` (`767` baris) / tanpa foto struk (`441` baris `>= Rp 100 rb`). | **1** non-positif; **441** tanpa foto struk | Rp 0 (nominal `<=0`); *catatan:* `Rp 454,7 jt` bukan uang hilang! | **Ya** (untuk menandai `receipt_exempt` / melengkapi `party_id` jika nama supplier cocok 100%) | Sebagian | Jangan hitung seluruh Rp 454,7 jt tanpa foto struk sebagai "dampak rugi"; tawarkan pencocokan supplier otomatis secara dry-run. |
| **ISS-08** | `planner_work_items` | Item pekerjaan tanpa bobot (`weight <= 0`, `9` item) dan tanpa penanggung jawab (`assigned_member_id IS NULL`, `39` item). | **39** item (`9` tanpa bobot) | Rp 0 | **Ya** (bobot merata otomatis bila disetujui) | Sebagian | Fitur 1 klik `"Bagi bobot merata untuk item tanpa bobot"` (dry-run + Undo). |
| **ISS-09** | `planner_attendance_records` | Absensi kosong pada hari berjalan (terakhir tercatat `2026-07-04`). | **12** anggota | Rp 0 | Tidak | **Ya** (konfirmasi penggunaan absensi) | Tampilkan di Beranda sebagai **`"Belum ada data"`** (bukan `0/12`) dan tawarkan pengisian absensi ringan. |
| **ISS-10** | `planner_org_members` | Data profil anggota belum lengkap (no HP/rekening/jabatan). | **11** anggota | Rp 0 | Tidak | **Ya** | Lengkapi perlahan lewat 1 pertanyaan/layar jika memakai payroll aplikasi. |
| **ISS-11** | `planner_finance_accounts` | Saldo kas per-proyek negatif pada `10` akun kas proyek (`-Rp 248.979.483`) karena belanja dicatat di proyek sementara kas masuk dicatat di akun lain/induk. | **10** akun | **Rp 248.979.483** (selisih alokasi antar-proyek) | Tidak | **Ya** (tinjauan keuangan V2) | Tampilkan sebagai `"Kas proyek belum dialokasikan dari kas utama"` — jangan sentuh jalur tulis keuangan; tautkan ke Keuangan Bisnis. |
| **ISS-12** | `planner_agent_plans` / `inbox` / `actions` | `1` rencana berhenti di status `menyusun` (`akar_masalah`), `5` inbox `pending` (piutang material/pemilik), `1` action `draft`. | **7** item | Rp 0 | **Ya** (arsip/tutup draf usang via pemandu) | Sebagian | Satukan ke pemandu `"Rapikan data bisnis"` dan `"Yang perlu Anda lakukan hari ini"`. |

---

## Ringkasan Siap Otomatis vs Butuh Pemilik
- **Dapat dirapikan otomatis dengan aman (Dry-Run + Snapshot + Undo, 0 penghapusan):**
  - Menandai `2` grup duplikat identik piutang & `4` tanggal cacat (`20266-07-25` -> tandai perlu cek tanggal `2026-07-25`), membagi bobot merata pada item pekerjaan tanpa bobot (`9` item), menandai riwayat lama tanpa lampiran struk agar tidak menggelembungkan alarm, serta mengelompokkan log aktivitas.
- **Butuh jawaban pemilik (1 pertanyaan per layar dengan tebakan terbaik terisi awal):**
  - Status nyata `12` proyek `Selesai` berprogres `< 100%`, `3` proyek aktif lewat/tepat tenggat, klarifikasi `52+` catatan `planner_receivables` (internal workshop/pemilik vs tagihan klien), `11` dugaan duplikat biaya, dan `1` proyek tanpa RAB.
