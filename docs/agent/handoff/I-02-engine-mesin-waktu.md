# I-02 — Shared Core Engine Backup, Mesin Waktu, Diff, & Report Builder (K2)

**Tujuan:** Implementasikan modul deterministik murni di `agent-core/src/backup/` untuk katalog tabel & sensitivitas, redaksi secret + anti prompt-injection, SHA-256 & gzip, pembuatan/verifikasi snapshot, kalkulasi diff Mesin Waktu, penyusun laporan `uji_catatan` + `audit_events`, dan logger audit server.

**Input:**
- `docs/agent/I-AUDIT-BACKUP.md`
- `scripts/sync-agent-shared.mjs`

**Batasan:**
- Zero angka karangan pada `reportBuilder.ts` (seluruh metrik dihitung dari tabel input).
- Tabel sensitif (`LOCKED_EXCLUDED_TABLES`) tidak pernah boleh dimasukkan ke cakupan snapshot.
- Semua file tersinkron ke `_shared/agent/backup/` dan `apps/web/vendor/agent-core/` via `node scripts/sync-agent-shared.mjs --check`.

**Definisi selesai:** 7 modul di `agent-core/src/backup/` terpasang, `sync-agent-shared.mjs --check` lulus, dan teruji di Vitest.

**Path keluaran:**
- `agent-core/src/backup/{catalog,redaction,checksum,snapshotEngine,diffEngine,reportBuilder,auditLogger}.ts`
- `scripts/sync-agent-shared.mjs`
