# H-MATRIKS-CAKUPAN — Katalog Kemampuan & Peta Cakupan Froyek AI

**Dibangkitkan otomatis oleh:** `scripts/build-ai-knowledge.mjs` (jangan sunting manual)
**Versi KB:** `2026-12-09-2a8352743da5` · **Diperbarui:** 2026-12-09 · **Dokumen:** 17 · **Potongan terindeks:** 77

## Peta Modul × 4 Kemampuan Utama

| Modul | Jawab (Cara Pakai) | Data (Baca Angka) | Analisa (Tren/Banding) | Perintah (Lewat Kartu Setuju) |
|---|---|---|---|---|
| **Proyek & lapangan** | ✅ siap<br/><small>8 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ✅ siap<br/><small>Ringkasan proyek, Proyek melewati tenggat, Item pekerjaan telat (+3) · Minimal peran: worker</small> | ⚠️ sebagian<br/><small>ringkasan, peringkat · Minimal peran: worker</small> | ✅ siap<br/><small>menyiapkan catatan biaya proyek, menyimpan catatan biaya proyek (setelah disetujui), menyiapkan draf pemberitahuan ke tim (tidak terkirim otomatis) (+2) · Selalu lewat kartu persetujuan + Undo</small> |
| **Keuangan** | ✅ siap<br/><small>17 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ✅ siap<br/><small>Sisa anggaran proyek, Margin kas proyek, Piutang jatuh tempo (+8) · Minimal peran: manager/owner</small> | ✅ siap<br/><small>ringkasan, peringkat, perbandingan periode (+1) · Minimal peran: manager/owner</small> | ✅ siap<br/><small>menyiapkan draf transaksi keuangan, menyimpan transaksi keuangan (setelah disetujui) · Selalu lewat kartu persetujuan + Undo</small> |
| **SDM (absensi, kasbon, gaji)** | ✅ siap<br/><small>5 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ⚠️ sebagian<br/><small>Kehadiran tim, mencari proyek · Minimal peran: manager</small> | ⚠️ sebagian<br/><small>ringkasan, peringkat, perbandingan periode (+1) · Minimal peran: manager</small> | ⚠️ sebagian<br/><small>menyiapkan draf pemberitahuan ke tim (tidak terkirim otomatis) · Selalu lewat kartu persetujuan + Undo</small> |
| **Pembelian** | ✅ siap<br/><small>4 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ⚠️ sebagian<br/><small>mencari proyek, mencari klien/supplier, melihat hutang/piutang pihak · —</small> | ❌ belum<br/><small>— · —</small> | ✅ siap<br/><small>menyiapkan catatan biaya proyek, menyimpan catatan biaya proyek (setelah disetujui), menyiapkan draf pemberitahuan ke tim (tidak terkirim otomatis) · Selalu lewat kartu persetujuan + Undo</small> |
| **Estimasi / RAB** | ✅ siap<br/><small>8 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ❌ belum<br/><small>— · —</small> | ❌ belum<br/><small>— · —</small> | ❌ belum<br/><small>— · —</small> |
| **Akun & bantuan** | ✅ siap<br/><small>4 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ⚠️ sebagian<br/><small>mencari proyek, melihat saldo kas proyek · —</small> | ❌ belum<br/><small>— · —</small> | ❌ belum<br/><small>— · —</small> |
| **Umum & cara pakai** | ✅ siap<br/><small>31 bagian panduan · Panduan disaring per peran & sensitivitas</small> | ❌ belum<br/><small>— · —</small> | ❌ belum<br/><small>— · —</small> | ❌ belum<br/><small>— · —</small> |

## Daftar Keterbatasan ("Sel Belum")

- **Pembelian — analisa:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Estimasi / RAB — data:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Estimasi / RAB — analisa:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Estimasi / RAB — perintah:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Akun & bantuan — analisa:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Akun & bantuan — perintah:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Umum & cara pakai — data:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Umum & cara pakai — analisa:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.
- **Umum & cara pakai — perintah:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.

## Penegakan Batas & Sensitivitas (H2)

- `S0` (umum): dapat dilihat semua pengguna.
- `S1` (anggota org): memerlukan keanggotaan aktif organisasi.
- `S2` (pengelola/pemilik org): piutang, hutang, arus kas, sisa anggaran, margin proyek (khusus pemilik).
- `S3` (khusus super admin): kesiapan ekosistem & kamus data internal — disaring di server dan **tidak masuk bundle browser**.
- `S4` (marketing internal) & `S5` (secret/kunci): **dilarang masuk indeks** oleh skrip CI.
