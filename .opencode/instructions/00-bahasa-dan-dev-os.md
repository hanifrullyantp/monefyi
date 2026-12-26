# 00 · Bahasa Indonesia & Auto-Skill `dev-os-reporter`

Petunjuk selalu-aktif untuk OpenCode (dimuat lewat `opencode.json → instructions[]`) dan seluruh agen di repositori Froyek.

## Aturan 1 — Bahasa
- Selalu gunakan **Bahasa Indonesia** yang jelas dan lugas sejak pesan pertama di setiap sesi baru, termasuk saat bertanya, menyusun rencana, melaporkan hasil tes, dan mengisi teks readiness/Kanban.

## Aturan 2 — Auto-Load Skill
- Pada setiap sesi yang membaca/mengubah kode, mengaudit fitur, memperbaiki bug, atau men-deploy di repositori ini, agen **WAJIB memanggil tool `skill` untuk memuat `dev-os-reporter`**:
  - sebelum mengubah kode (untuk protokol Read-First), dan
  - sebelum menyelesaikan tugas (untuk penilaian jujur & pelaporan `dev-admin-report.mjs --verify-auto`).
- Skill tersedia di `.opencode/skills/dev-os-reporter/SKILL.md` dan mirror `.agents/skills/dev-os-reporter/SKILL.md` (juga `~/.config/opencode/skills/` & `~/.agents/skills/`).

## Aturan 3 — Definisi Selesai
- Pekerjaan **dilarang dinyatakan selesai** sebelum laporan perubahan masuk ke `froyek // dev-os` (`node scripts/dev-admin-report.mjs --stdin`, `verifyAuto: true`) dan seluruh gerbang lulus `exit 0`:
  - `node scripts/index-system-graph.mjs --check`
  - `node scripts/sync-readiness.mjs --check`
  - `node scripts/readiness-drift-gate.mjs`
  - `node scripts/docs-gate-check.mjs`
  - `git diff --check`

## Catatan Penting
- Jangan mengklaim deploy/produksi tanpa bukti nyata; laporan lokal wajib `local_presence_only` dan `capReason` eksplisit.
- Jangan mengedit `*.generated.json` manual; ubah sumber kanonik di `data/readiness/` lalu jalankan generator resmi.
- Jangan menyentuh Landing Page publik (`froyek-home.html`, `froyek-landing-app.js`, `images/hero-stage/*`) kecuali diminta eksplisit.
