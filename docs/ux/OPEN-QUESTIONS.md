# OPEN-QUESTIONS — Pertanyaan Terbuka & Item `BLOCKED remote`

Dokumen ini mencatat keputusan bisnis yang perlu ditinjau pemilik serta migrasi/aksi yang tertahan oleh aturan `BLOCKED remote`.

---

## 1. Status `BLOCKED remote` (Untuk Dieksekusi Pemilik)
- `BLOCKED remote`: Migrasi SQL lokal `my-supabase-project/supabase/migrations/20261207180000_ux_data_cleanup_snapshots.sql` (tabel `planner_data_cleanup_runs` & `planner_data_cleanup_items` untuk riwayat snapshot sebelum/sesudah & Undo perapian data di server, dilengkapi rollback `20261207180000_ux_data_cleanup_snapshots_rollback.sql`) hanya ditulis lokal dan **TIDAK** di-push ke remote `zzwqfmdyncxbolestkqp`. Aplikasi berjalan penuh memakai engine snapshot lokal/demo tanpa menghapus satu baris data pun.

## 2. Pertanyaan Bisnis untuk Pemilik (Dari Audit Data `A3`)
1. **Piutang yang bernama pemilik / pembelian material workshop (`52` baris, mis. belanja galvanis, thinner, gaji tukang, atau nama pemilik):** Apakah catatan di tabel piutang tersebut sebenarnya adalah **catatan belanja/kasbon internal** yang salah masuk menu Piutang, atau memang tagihan proyek ke klien? *(Rekomendasi default aman: tandai/arsipkan sebagai catatan internal atau pindahkan lewat pemandu perapian tanpa menghapus, menunggu konfirmasi pemilik).*
2. **Proyek berstatus `Selesai` tetapi progres masih `0%` (`10` proyek) atau `55%` (`2` proyek):** Apakah proyek-proyek ini benar-benar sudah selesai 100% di lapangan namun belum sempat diperbarui angkanya di aplikasi? *(Rekomendasi default aman: tawarkan ubah ke `100%` atau tetap simpan catatan histori dengan tombol Undo).*
3. **Proyek aktif yang melewati target selesai (`1` proyek terlambat sejak `2026-09-01`, serapan 96,8%, progres 8,25%):** Apakah pekerjaan di lapangan sebenarnya sudah selesai / diperpanjang tenggatnya?
4. **Data absensi kosong hari ini (terakhir tercatat 4 Juli 2026):** Apakah tim workshop memang belum memakai menu absensi aplikasi secara rutin, sehingga Beranda sebaiknya menampilkan **"Belum ada data absensi hari ini"** dan menawarkan fitur absensi ringan?
