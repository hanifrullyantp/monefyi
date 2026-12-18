# Laporan Audit Keamanan Independen Fase I (`I8.3` — Read-Only, Ronde 1)

**Worktree diaudit:** `/Users/user/.gemini/antigravity/brain/edb6e47f-00c9-4aa5-9eab-4fe87c533559/scratch/fase-i`  
**Brief acuan:** `docs/agent/handoff/I-08-audit-independen.md`

---

## Ringkasan Eksekutif

Audit faktual read-only terhadap seluruh migrasi SQL, Edge Functions (`planner-backup-ops`, `planner-agent-execute-plan`, `planner-agent-run`, `planner-ai-answer`), `agent-core/src/backup/*`, layanan klien, serta komponen UI menemukan **2 temuan `[KRITIS]`**, **3 temuan `[TINGGI]`**, **4 temuan `[SEDANG]`**, dan **4 temuan `[RENDAH]`**.

---

## Ringkasan Temuan Ronde 1

- **`[KRITIS]` #1 — Eskalasi Hak Akses & Penimpaan Lintas-Org / Intero melalui `undo_partial_restore`:**
  - `planner-backup-ops/index.ts:862-897` tidak memvalidasi `rev.action_type === 'partial_restore'`, tidak memvalidasi `tableName` terhadap `BACKUP_TABLE_CATALOG` (selain locked tables), dan tidak memvalidasi/mengunci `org_id = orgId` pada setiap row di `beforeRows` sebelum `admin.from(tableName).upsert(...)`. Pemilik org mana pun dapat menyisipkan baris `planner_reversible_actions` via RLS `reversible_actions_insert` untuk menulis ke `app_super_admins`, `profiles`, atau menimpa org Intero.
- **`[KRITIS]` #2 — Ketidakcocokan Algoritma Checksum `pg_cron` (`planner_backup_dispatch_scheduled`) vs `verifySnapshotBundle`:**
  - `20261209131200_i1_backup_dispatch_fn.sql:185-186` menghitung `sha256(v_payload::text)` dalam format Postgres `jsonb::text` dan manifest non-kanonik serta hanya 17 tabel, sehingga `verifySnapshotBundle` di `planner-backup-ops` akan menandai **semua** snapshot terjadwal sebagai `rusak`.
  - **Solusi bersih:** Buat `planner_backup_dispatch_scheduled` memanggil Edge Function `planner-backup-ops` (`action: 'scheduled_cron_dispatch'` dengan secret/service-role) melalui `pg_net` ATAU di `planner-backup-ops` buat helper `verifySnapshotBundle` juga menerima & memverifikasi manifest versi `fase-i-cron-v1` ATAU yang paling bersih & 100% konsisten 33 tabel + canonical JSON + SHA-256 + upload Storage privat gzip: jalankan dispatch terjadwal melalui `pg_net.http_post` ke `planner-backup-ops` dengan header internal / service_role!
- **`[TINGGI]` #1 — Kunci Server Pemulihan Sebagian Intero Berbasis String Statis & Dapat Dipicu Non-Owner Super Admin (`planner-backup-ops:362-365, 797-799`):**
  - Harus wajib `isOwner` untuk Intero partial restore (bukan hanya `isSuper` non-owner), dan tolak kecuali ada bukti persetujuan tertulis pemilik yang tercatat (mis. kode konfirmasi persetujuan eksplisit + hanya `owner` Intero atau `apply_partial_restore` pada Intero dikunci dengan token konfirmasi khusus / header persetujuan pemilik + pencatatan wajib).
- **`[TINGGI]` #2 — 15 dari 17 tabel di `planner_backup_dispatch_scheduled` belum memanggil `planner_redact_audit_jsonb` (`20261209131200:66-184`):**
  - Jika dispatch terjadwal memanggil `planner-backup-ops` (`create_snapshot`), seluruh 33 tabel otomatis melalui `buildSnapshotBundle` -> `redactRecordForBackup`, terkompresi `.json.gz` di Storage privat, checksum SHA-256 kanonik, DAN jika pun SQL helper dipakai, semua tabel memanggil `planner_redact_audit_jsonb(to_jsonb(t))`.
- **`[TINGGI]` #3 — Pemotongan Diam-Diam 1.000 Baris (`max_rows = 1000`) pada `loadTableRowsForOrg` & `generate_report` (`planner-backup-ops:45-84, 961-964`):**
  - Tambahkan loop paginasi `.range(offset, offset + PAGE_SIZE - 1)` (`PAGE_SIZE = 1000`) pada `loadTableRowsForOrg` dan pada query `uji_catatan`, `audit_events`, `backup_snapshots` di `generate_report` + `list`!
- **`[SEDANG]` #1 — `apply_partial_restore` sisipkan `planner_reversible_actions` sebelum `upsert` berhasil & tabel jurnal immutable:**
  - Keluarkan tabel immutable (`planner_journal_entries`, `planner_journal_lines`, `planner_organizations`) dari opsi pemulihan sebagian di UI & server, dan lakukan `admin.from(tableName).upsert(...)` TERLEBIH DAHULU (roll back / throw bila gagal) sebelum menyisipkan `planner_reversible_actions` (atau update status jika gagal).
- **`[SEDANG]` #2 — Hook AI belum menyeluruh di `planner-agent-execute-plan` & `planner-agent-run`:**
  - Tambahkan `logAuditEventServer` di `review_limitation`, `reject_step`, `undo_step`, `approve_batch`, `pause/resume/cancel` pada `planner-agent-execute-plan/index.ts`, dan penolakan gerbang dini pada `planner-agent-run/index.ts`.
- **`[SEDANG]` #3 — Batas retensi UI vs DB & silent error di `restore_to_copy`:**
  - Sesuaikan UI `min={2}` untuk mingguan & `min={3}` untuk bulanan; lempar error eksplisit jika insert `restore_to_copy` gagal dan remap FK internal yang relevan.
- **`[SEDANG]` #4 — Nama tabel SQL mentah tampil di permukaan awam:**
  - Gunakan label ramah awam di daftar jejak (`Catat perubahan otomatis: Daftar Proyek`, bukan `planner_projects`), serta pindahkan token ketik ulang konfirmasi ke label terstruktur / detail konfirmasi tanpa mengekspos nama tabel mentah di permukaan umum.
- **`[RENDAH]`:**
  - Fix argumen `isPlatformAdmin` (cek `user` dari `adminService.ts`!), sanitasi Markdown table pipe `|` & `screenshotPath` di `reportBuilder.ts`, perluas regex `sk-` di `redaction.ts` & `20261209130500`, tambahkan guard penulisan saat Time Machine aktif di `BackupAuditSettingsPanel.tsx` & `SuperAdmin.tsx`.

VERDICT: FAIL (Ronde 1) -> Masuk fase perbaikan sebelum re-audit Ronde 2.

---

## Laporan Audit Ronde 2 (`6a83ed2a`)

- **Temuan Kode Worktree (`scratch/fase-i`):** **0 `[KRITIS]`**, **0 `[TINGGI]`**, **1 `[SEDANG]`** (`backup_restore_copies.status = "rusak"` vs CHECK `'siap'|'gagal'|'dibatalkan'` di `planner-backup-ops/index.ts:896`), **3 `[RENDAH]`** (R-1 fallback `verifySnapshotHybrid`, R-2 `create_audit_correction` org_id check, R-3 tombol `Batalkan (Undo)` & `Koreksi` saat `readOnlyLocked`).
- **Temuan Runtime Live (`zzwqfmdyncxbolestkqp`):** Migrasi SQL `20261209133000_i1_i5_security_hardening` terpasang dan terverifikasi (`pg_proc`, `routine_privileges`, `cron.job`), namun 4 Edge Functions (`planner-backup-ops`, `planner-agent-execute-plan`, `planner-agent-run`, `planner-ai-answer`) belum di-deploy ulang ke server live.
- **VERDICT Ronde 2:** `FAIL` (menunggu perbaikan `status: "gagal"` + deploy live 4 Edge Functions → Ronde 3).
- **Tindakan Korektif Diterapkan:** Seluruh `[SEDANG]` (`"rusak"` → `"gagal"`) dan `[RENDAH]` R-1, R-2, R-3 sudah diperbaiki di `planner-backup-ops/index.ts` dan `BackupAuditSettingsPanel.tsx`.

---

## Laporan Audit Ronde 3 — Final (`6a83ed2a`)

- **Temuan Baru:** **0 `[KRITIS]`**, **0 `[TINGGI]`**, **0 `[SEDANG]`**.
- **Catatan `[RENDAH]` non-blocking:** (1) organisasi salinan gagal (`copyErrors > 0`) dipertahankan dengan status jujur `'gagal'` terisolasi pada `userId` pemanggil tanpa menyentuh org asal; (2) pemulihan sebagian pada `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`) terkunci fail-closed `403` kecuali pemilik menyetel secret env server `INTERO_WRITTEN_APPROVAL_SECRET` (`>= 24` karakter).
- **Verifikasi Runtime Live (`zzwqfmdyncxbolestkqp`):**
  - `planner-backup-ops` (`ACTIVE` v2, `ezbr_sha256: c626e835...`, `verify_jwt: true`, `401` tanpa JWT)
  - `planner-agent-execute-plan` (`ACTIVE` v5, `ezbr_sha256: 7f95c164...`, `verify_jwt: true`, `401` tanpa JWT)
  - `planner-agent-run` (`ACTIVE` v34, `ezbr_sha256: 685c70f5...`, `verify_jwt: true`, `401` tanpa JWT)
  - `planner-ai-answer` (`ACTIVE` v2, `ezbr_sha256: 4ae89fdf...`, `verify_jwt: true`, `401` tanpa JWT)
- **Keputusan Akhir Audit Independen:** **`VERDICT: PASS`**
