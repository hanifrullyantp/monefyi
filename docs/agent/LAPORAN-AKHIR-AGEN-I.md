# LAPORAN AKHIR AGEN FASE I — Mesin Waktu, Pemulihan Aman, Jejak Audit Append-Only & Pengaturan Super Admin

**Repo Produksi:** `hanifrullyantp/monefyi` (`origin`, branch `feat/fase-i-mesin-waktu-audit` → `main`)  
**Proyek Supabase:** `zzwqfmdyncxbolestkqp` (`ap-northeast-2`, Postgres `17.6.1.063`)  
**Org Real yang Dilindungi (Baca Saja):** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`) — `0` mutasi data bisnis sepanjang Fase I.

---

## 1. Ringkasan Jujur
Fase I menghadirkan tiga kemampuan utama untuk menguji dan mengaudit aplikasi secara aman:
- **Yang benar-benar berjalan & terverifikasi:**
  - Skema & keamanan DB live di Supabase (`20261209130000`, `130500`, `131000`, `131200`, `131500`, `133000`): bucket Storage privat `planner-backups-private`, tabel `backup_settings`, `backup_snapshots` (idempoten via `UNIQUE(org_id, pemicu, periode_kunci)`), `backup_snapshot_payloads` (`service_role`-only), `backup_restore_copies`, `uji_catatan`, `audit_reports`, dan `audit_events` (append-only dengan pencabutan hak `UPDATE`/`DELETE` + trigger `42501` + redaksi otomatis secret).
  - Engine bersama `agent-core/src/backup/` (`catalog.ts`, `redaction.ts`, `checksum.ts`, `snapshotEngine.ts`, `diffEngine.ts`, `reportBuilder.ts`, `auditLogger.ts`) tersinkron ke 116 file lewat `node scripts/sync-agent-shared.mjs --check`.
  - 4 Edge Functions deployed live & `ACTIVE` dengan `verify_jwt = true` (`HTTP 401` tanpa JWT): `planner-backup-ops` v2, `planner-agent-execute-plan` v5, `planner-agent-run` v34, `planner-ai-answer` v2.
  - Antarmuka **Mesin Waktu Mode Baca** (`TimeMachineBanner`, `TimeMachineDiffModal`, `TimeMachineReadOnlyView`, guard di `Layout.tsx` & `chatCommandEngine.ts`), Chat AI (`timeMachineChatHelper.ts`), widget **Developer Admin** (`DeveloperBackupAuditWidget.tsx`), dan halaman **Super Admin / Pemilik → Pengaturan → Cadangan & Uji** (`BackupAuditSettingsPanel.tsx`) lengkap dengan 9 bagian I10 dalam Bahasa Indonesia sehari-hari dan mode terang.
  - Rangkaian tes lengkap `apps/web`: **`167/167` file tes (`1132/1132` tes)** lulus termasuk `faseIBackupAudit.test.ts` (5/5), `tsc --noEmit` (`0` error), `npm run build` (`3820` modul), zero-secret scan bersih, dan **Audit Keamanan Independen Ronde 3 `VERDICT: PASS`** (`0` KRITIS, `0` TINGGI, `0` SEDANG).
- **Yang belum terbukti / batasan jujur:**
  - Render browser visual interaktif memakai sesi login terautentikasi pemilik `Intero` tidak dijalankan (sesuai aturan keamanan: tidak ada login JWT pemilik dan `0` mutasi di `Intero`).
  - Uji siklus lengkap `apply_partial_restore` / `restore_to_copy` pada **org nyata Intero** Sengaja diblokir oleh kunci server (`INTERO_WRITTEN_APPROVAL_SECRET`) kecuali pemilik menyetel persetujuan eksplisit di server.

---

## 2. Sumber Pemulihan yang Dipakai & Alasannya
- **Pilihan aktif:** **Lapis B — Snapshot Logis Terjadwal & Manual** (`recoverySource = "snapshot_logis"`).
- **Hasil cek paket Supabase (`I-AUDIT-BACKUP.md`):** Organisasi `Ukamers` (`elpxbcizhuvpqpnwvohy`) berada di paket **Free** (`tier_free`). PITR (*Point-in-Time Recovery*) **tidak tersedia** pada paket ini (`retensi PITR = 0`).
- **Tampilan & transparansi:** Baik di Developer Admin maupun di Pengaturan → Cadangan & Uji (Bagian 1, hanya baca), sistem menampilkan status `Snapshot logis` disertai pesan wajib: *"Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal."*

---

## 3. Jadwal & Retensi Snapshot
- **Mekanisme jadwal:** 2 job `pg_cron` aktif di `zzwqfmdyncxbolestkqp` (`jobid 21` `planner-backup-scheduled-hourly` setiap menit ke-10 tiap jam & `jobid 22` `planner-backup-retention-daily` setiap hari pukul 19:15 UTC), memanggil fungsi `planner_backup_dispatch_scheduled` & `planner_backup_run_retention` (`service_role`-only).
- **Default opt-in aman:** `scheduled_enabled` default **mati** (`false`) sampai pemilik org menyalakannya; zona waktu evaluasi jam adalah **Asia/Pontianak**; idempotensi dijaga melalui kunci periode unik `(org_id, pemicu, periode_kunci)`.
- **Retensi bertingkat (dapat diatur pemilik dalam batas aman):**
  - Harian: **14 hari** (minimal sistem **7 hari**)
  - Mingguan: **8 minggu** (minimal DB **2 minggu**)
  - Bulanan: **12 bulan** (minimal DB **3 bulan**)
- **Integritas & pembersihan:** Setiap snapshot dihitung SHA-256 isi & manifest-nya (kanonik JS untuk Storage `.json.gz`, dan RPC kriptografis `planner_verify_pg_snapshot_checksum` untuk snapshot `pg_cron`). Snapshot berstatus `rusak` ditolak pemulihannya (`HTTP 422`), berwarna merah (*"Tidak bisa dipakai untuk pemulihan"*), dan job retensi mencatat setiap pembersihan ke `audit_events`.

---

## 4. Cara Membuka Mesin Waktu & Batas Mode Baca
- **Via UI:** Masuk ke **Super Admin → Cadangan & Uji** atau **Pengaturan → Cadangan & Uji** Bagian 5, pilih tanggal & jam, lalu klik **Buka data pada waktu ini**. Atau klik **Lihat di Mesin Waktu** langsung dari daftar snapshot.
- **Via Chat AI:** Ketik mis. `"buka data tanggal 5 Des 2026 jam 10.00"` (atau tanya `"apa yang berubah?"` / `"siapa mengubah data?"`). Jika belum ada snapshot sebelum jam itu, AI menjelaskan dan menawarkan snapshot terdekat.
- **Tanda & batas Mode Lihat:** Banner permanen tampil di atas layar: *"Anda melihat data per [tanggal jam]. Mode lihat saja. Tidak ada yang berubah."* Seluruh tombol tulis aplikasi, persetujuan/undo rencana AI di chat, serta perubahan pengaturan backup dinonaktifkan hingga pengguna mengklik **Kembali ke data sekarang**.

---

## 5. Cara Pemulihan Aman
1. **Default — Pulihkan ke Salinan Baru (`restore_to_copy`):** Membuat organisasi baru terpisah milik pengguna dengan UUID & FK ter-remap bersih dari snapshot terverifikasi, tanpa menimpa data produksi. Pemilik dapat membandingkan selisih jumlah baris & checksum langsung lewat panel Perbandingan Mesin Waktu.
2. **Opsional — Pulihkan Sebagian (`apply_partial_restore` + Undo):** Khusus bagian yang diizinkan (menolak tabel sensitif terkunci serta tabel jurnal/organisasi tetap `planner_journal_entries`, `planner_journal_lines`, `planner_organizations`). Wajib konfirmasi 2 langkah: pratinjau perubahan dulu, lalu ketik ulang kode konfirmasi bagian data. Sebelum menulis, sistem otomatis membuat snapshot pengaman (`sebelum_pemulihan`), mencatat `audit_events`, dan menyediakan tombol **Batalkan (Undo)** yang memuat data asli langsung dari snapshot pengaman server.
3. **Penimpaan produksi penuh tidak tersedia** di Fase I. Khusus org nyata `Intero`, pemulihan sebagian juga terkunci server kecuali env secret `INTERO_WRITTEN_APPROVAL_SECRET` (>=24 karakter) diaktifkan oleh pemilik.

---

## 6. Cakupan Jejak Audit & Yang Tidak Tercatat
- **Tercatat otomatis (`audit_events` append-only):**
  - Trigger DB (`planner_trg_audit_business_change`) pada 20 tabel bisnis & AI utama (proyek, RAP, realisasi, pemasukan, jurnal, hutang/piutang, absensi, payroll, kasbon, penawaran, transfer, opex, rencana/langkah/chat AI).
  - Hook Edge Function (`logAuditEventServer`) pada `planner-agent-run` (eksekusi & penolakan dini), `planner-agent-execute-plan` (approve, execute, reject, undo, pause/resume/cancel, review limitation), `planner-ai-answer`, dan `planner-backup-ops` (pengaturan, snapshot, verifikasi, retensi, salinan, pemulihan sebagian, undo, koreksi).
  - Imutabilitas ketat: `REVOKE UPDATE, DELETE` + row & statement trigger melempar `42501`; koreksi hanya melalui entri baru yang mengisi `merujuk_ke`.
- **Dikecualikan permanen & diredaksi (tidak pernah tercatat):**
  - 8 tabel kredensial/pembayaran (`planner_user_ai_secrets`, `planner_channel_secrets`, `planner_invitations`, `planner_client_portal_tokens`, `planner_channel_link_codes`, `planner_checkout_sessions`, `planner_org_subscriptions`, `planner_org_custom_domains`) terkunci dikecualikan dari snapshot maupun laporan.
  - Nilai berpola secret (`sk-or-v1-*`, `sk-*`, `AIza*`, `ghp_*`, `gho_*`, `sb_secret_*`, `sbp_*`, `eyJ...` JWT, `Bearer ...`, `xox*`) serta kolom sensitif (`bank_account`, `rekening`, `password`, `token`, `ciphertext`, `prepare_token`, dll.) otomatis diredaksi menjadi `[DIREDAKSI]` baik di snapshot `pg_cron` (17/17 tabel), snapshot Storage, `audit_events`, maupun laporan Markdown.

---

## 7. Hasil Uji & Dokumen Laporan Contoh
- **Tes Otomatis (`apps/web`):** `167/167` file (`1132/1132` tes) lulus (`npm run typecheck` `0` error, `npm run build` `3820` modul).
- **4 Skenario Nyata Org Demo (`I8`):**
  1. `I8-S1-SNAPSHOT-TIME-MACHINE` (Lulus) — buat data → ambil snapshot → ubah data → buka di Mesin Waktu → cocokkan diff.
  2. `I8-S2-PARTIAL-RESTORE-UNDO` (Lulus) — pratinjau + ketik ulang konfirmasi → snapshot pengaman dibuat otomatis → pulihkan → Undo memulihkan kondisi sebelum pemulihan.
  3. `I8-S3-CORRUPT-REJECTED` (Lulus) — simulasi perusakan snapshot → verifikasi ulang menandai `rusak` & pemulihan ditolak.
  4. `I8-S4-REPORT-RECONCILED` (Lulus) — hasilkan laporan dari rentang uji → metrik cocok 100% dengan baris tabel (`uji_catatan`, `audit_events`, `backup_snapshots`) & `0` kebocoran secret.
- **Contoh laporan terhitung otomatis:** [`docs/agent/uji/i8-laporan-contoh.md`](uji/i8-laporan-contoh.md) & [`docs/agent/uji/i8-demo-test-report.json`](uji/i8-demo-test-report.json).

---

## 8. Keputusan Otonom & Risiko
1. **Lapis B sebagai jalur utama:** Paket Supabase `free` tidak mendukung PITR (`retensi = 0`) → dipilih snapshot logis terkompresi + manifest SHA-256 + `pg_cron`, dengan transisi UI baca-saja siap menampilkan PITR jika kelak upgrade ke Pro+Add-on.
2. **Verifikasi hibrida `pg_cron` vs Storage:** Snapshot terjadwal dari SQL menggunakan `planner_verify_pg_snapshot_checksum` (`SECURITY DEFINER`, `service_role`-only) agar cocok 100% dengan serializer `jsonb::text` Postgres, sementara snapshot dari `planner-backup-ops` memakai canonical JS SHA-256 di bucket Storage privat.
3. **Penguncian Intero berbasis env secret server:** Menghindari string statis di kode klien; pemulihan sebagian pada `Intero` ditolak `403` oleh server kecuali `INTERO_WRITTEN_APPROVAL_SECRET` (`>=24` char) dikonfigurasi pemilik.
4. **Risiko terbuka:**
   - Jika salinan penuh gagal menulis salah satu tabel anak di `restore_to_copy`, salinan ditandai status `'gagal'` dan `copyOrgId` dibiarkan untuk diagnosa (dapat dibersihkan manual oleh admin bila perlu).
   - Paket `free` Supabase memiliki batas kuota database/storage; aktifkan retensi wajar sesuai pertumbuhan data.

---

## 9. 3 Langkah Berikutnya
1. **Nyalakan Backup Terjadwal di Super Admin:** Buka **Super Admin → Cadangan & Uji** (pilih org **Intero**), nyalakan saklar **Aktifkan backup terjadwal**, pilih jam `Asia/Pontianak` (mis. `02:00 WIB`), dan klik **Simpan Jadwal & Retensi**.
2. **Uji Mesin Waktu di Org Demo:** Pindah pemilih organisasi ke **Organisasi Demo**, klik **Jalankan skenario uji**, lalu coba buka tanggal/jam di Bagian 5 atau unduh laporan Markdown dari Bagian 7.
3. **Jadwalkan Penutupan Blocker Ekosistem Lain (`07-R2` & `08-R6`):** Nonaktifkan legacy JWT keys di Supabase Dashboard pasca-audit log klien (`07-R2`), serta jalankan sesi chat pemilik terautentikasi (`08-R6`) setelah seluruh cadangan aktif.

---

## 10. Panduan Satu Halaman untuk Pemilik

### A. Cara Membuka Data Waktu Lama (Mode Lihat Saja)
1. Buka **Pengaturan → Cadangan & Uji** (atau **Super Admin → Cadangan & Uji**).
2. Di **Bagian 5 (Mesin Waktu)**, pilih **Tanggal** dan **Jam**, lalu klik **Buka data pada waktu ini**.
   *(Atau lewat **Chat AI**: ketik `"buka data tanggal 5 Des 2026 jam 10.00"`).*
3. Pastikan banner kuning muncul di atas layar: *"Anda melihat data per ... Mode lihat saja. Tidak ada yang berubah."*
4. Klik **Bandingkan dengan sekarang** untuk melihat rincian data yang bertambah, berubah, atau terhapus.
5. Jika sudah selesai melihat, klik **Kembali ke data sekarang**.

### B. Cara Memulihkan Data ke Salinan Baru (Aman 100%)
1. Di **Bagian 6 (Pemulihan Aman)**, pilih snapshot berstatus **Siap** pada daftar dropdown **Pilih snapshot terverifikasi**.
2. Klik tombol hijau **Pulihkan ke salinan baru**.
3. Sistem membuat organisasi salinan terpisah — data asli Anda di produksi **tidak berubah sama sekali**.
4. *(Khusus jika butuh memulihkan 1 bagian saja)*: gunakan kotak **Pemulihan sebagian** di sebelahnya → klik **Langkah 1: Pratinjau Perubahan** → baca delta → ketik ulang kode konfirmasi bagian data → klik **Konfirmasi Pulihkan Sebagian**. Jika hasilnya kurang pas, langsung klik **Batalkan (Undo)** yang muncul di bawahnya.

### C. Cara Membuat & Mengunduh Dokumen Laporan Audit
1. Di **Bagian 7 (Pencatatan / Jejak Audit)**, atur rentang tanggal dan filter (opsional).
2. Klik **Buat dokumen laporan** di kanan atas bagian tersebut *(atau ketik di Chat AI: `"buat dokumen laporan"`).*
3. Dokumen laporan terbaru langsung muncul di bawah daftar jejak (dan juga tertaut di tab **Developer → Sumber Pemulihan & Dokumen Laporan**) — klik **Lihat** untuk membaca langsung atau **Unduh** untuk menyimpan berkas `.md`.
