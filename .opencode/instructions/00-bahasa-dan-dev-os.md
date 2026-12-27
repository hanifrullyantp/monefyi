# 00 · Bahasa Indonesia & Auto-Skill `dev-os-reporter`

Petunjuk selalu-aktif untuk OpenCode (dimuat lewat `opencode.json → instructions[]`) dan seluruh agen di repositori Froyek.

## Aturan 1 — Bahasa
- Selalu gunakan **Bahasa Indonesia** yang jelas dan lugas sejak pesan pertama di setiap sesi baru, termasuk saat bertanya, menyusun rencana, melaporkan hasil tes, dan mengisi teks readiness/Kanban.

## Aturan 2 — Auto-Load Skill
- Pada setiap sesi yang membaca/mengubah kode, mengaudit fitur, memperbaiki bug, atau men-deploy di repositori ini, agen **WAJIB memanggil tool `skill` untuk memuat `dev-os-reporter`**:
  - sebelum mengubah kode (untuk protokol Read-First), dan
  - sebelum menyelesaikan tugas (untuk penilaian jujur & pelaporan `dev-admin-report.mjs --verify-auto`).
- Skill: `.opencode/skills/dev-os-reporter/SKILL.md` dan mirror `.agents/skills/dev-os-reporter/SKILL.md` (juga mirror global `~/.config/opencode/skills/` & `~/.agents/skills/`).

## Aturan 3 — Anti-Bengkak Konteks (Wajib)
- Formasi dua router: Orchestrator/plan/build `claude-opus-5-6` (aicheap); small_model & scout `deepseek-v4.1-flash` (ambarouter); worker `gpt-6.2-sol` (ambarouter); reviewer `glm-5.4` (ambarouter, read-only). Orchestrator hanya memegang rencana, keputusan, dan edit kecil kritis.
- **Dilarang** membaca penuh file JSON besar (`data/readiness/*.json`, `*.generated.json`) di thread utama.
- Pembacaan file besar & eksplorasi repo **WAJIB lewat sub-agen `scout`** (`deepseek-v4.1-flash`, read-only) atau filter CLI ringkas (`rg` / `node -e`) dengan hasil ringkas ≤25–30 baris.
- Refactor multi-file, boilerplate, dan unit test → sub-agen **`worker`** (`gpt-6.2-sol`).
- Audit diff akhir → sub-agen **`reviewer`** (`glm-5.4`, read-only), hanya di tahap akhir dengan `git diff` terfokus; langsung audit bug, regresi, tipe, keamanan secara ringkas; **dilarang overthinking panjang atau membuat sub-agen baru** (hindari timeout 125 detik).

## Aturan 4 — Definisi Selesai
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
