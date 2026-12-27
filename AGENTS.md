## 0. Aturan Sesi Baru: Wajib Bahasa Indonesia & Auto-Skill dev-os-reporter

- Semua agen (OpenCode, Zed Native Agent, maupun sub-agen pekerja) **WAJIB berkomunikasi dalam Bahasa Indonesia** yang jelas dan lugas sejak pesan pertama.
- Pada setiap sesi yang membaca/mengubah kode, mengaudit fitur, memperbaiki bug, atau men-deploy di repositori ini, agen **WAJIB memanggil tool `skill` untuk memuat `dev-os-reporter`** sebelum mengubah kode (protokol Read-First) dan sebelum menyelesaikan tugas (penilaian jujur & pelaporan `dev-admin-report.mjs --verify-auto`). Skill: `.opencode/skills/dev-os-reporter/SKILL.md` / `.agents/skills/dev-os-reporter/SKILL.md`.
- **Aturan Anti-Bengkak Konteks:** Formasi dua router: Orchestrator/plan/build `claude-opus-5-6` (aicheap), small_model & scout `deepseek-v4.1-flash` (ambarouter), worker `gpt-6.2-sol` (ambarouter), reviewer `glm-5.4` (ambarouter). Orchestrator hanya memegang rencana, keputusan, dan edit kecil kritis. Pembacaan file besar (`data/readiness/*.json`, `*.generated.json`) dan eksplorasi repo **WAJIB lewat sub-agen `scout`** (`deepseek-v4.1-flash`, read-only) atau filter CLI ringkas (`rg`/`node -e`) dengan ringkasan ≤25–30 baris; refactor multi-file/boilerplate/unit test lewat **`worker`** (`gpt-6.2-sol`); audit diff akhir lewat **`reviewer`** (`glm-5.4`, read-only) hanya di tahap akhir dengan `git diff` terfokus — langsung audit bug, regresi, tipe, keamanan secara ringkas; dilarang overthinking panjang atau membuat sub-agen baru.
- Pekerjaan dilarang dinyatakan selesai sebelum laporan masuk ke `froyek // dev-os` dan seluruh gerbang (`index-system-graph --check`, `sync-readiness --check`, `readiness-drift-gate`, `docs-gate-check`, `git diff --check`) lulus `exit 0`.
- Kait yang sama juga tertulis di `.opencode/instructions/00-bahasa-dan-dev-os.md` (dimuat via `opencode.json`), `~/.config/opencode/AGENTS.md` (global), dan `.cursorrules`/`.rules` (Zed).

---

# AGENTS.md — Protokol Wajib Agent (Read-First, Dynamic Graph & Penilaian Jujur Froyek.com)

Setiap agent AI di chat baru yang mengerjakan perbaikan bug, fitur baru, audit, atau upgrade pada repositori `monefyi` (maupun sub-modul terkait seperti `intero/3d-intero-app`) **WAJIB** mengikuti 3 tahapan berikut tanpa terkecuali.

---

## Langkah 0 — READ-FIRST (Wajib Sebelum Merencanakan atau Mengubah Kode)

Sebelum menulis atau mengubah 1 baris kode pun:
0. Baca `data/readiness/froyek-system-index.generated.json`, `data/readiness/froyek-feature-tree.json`, dan `data/readiness/froyek-kanban-snapshot.json` terlebih dahulu. Jika snapshot kanban belum ada, catat bahwa statusnya belum tersedia.
1. Baca [`data/readiness/froyek-readiness.json`](data/readiness/froyek-readiness.json) untuk memahami kondisi terkini skor jujur, `stageGroups`, `relations[]`, blocker kritis terbuka, dan dokumen kontekstual di seluruh ekosistem.
2. Baca dokumen modul yang relevan di [`docs/readiness/modules/`](docs/readiness/modules/) beserta dokumen kontekstualnya (`contextualDocs[]`, misalnya dokumen audit, arsitektur, atau prompt aktif).
3. Periksa apakah pekerjaan Anda menambah fitur baru di luar 7 modul yang ada atau menghubungkan dua modul yang sebelumnya belum terhubung di `relations[]`.

---

## Peta Modul Saat Ini (Dinamis — Dapat Ditambah Agent)

| Kode | Bagian / Fitur | Area Kode Utama | Dokumen Modul |
|---|---|---|---|
| `01` | Akuisisi Klien, CRM & Onboarding | `apps/landing/src/app/`, `apps/web/src/pages/auth\|onboarding\|join/` | [`docs/readiness/modules/01-akuisisi-onboarding.md`](docs/readiness/modules/01-akuisisi-onboarding.md) |
| `02` | Studio 3D Arsitek, Kabinet & AI | `intero/3d-intero-app/`, `apps/web/src/services/froyek3dBridge.ts`, `components/studio3d/` | [`docs/readiness/modules/02-studio-3d-ai.md`](docs/readiness/modules/02-studio-3d-ai.md) |
| `03` | Engine RAB Deterministik & AHSP | `modul-rab-arena/`, `data/katalog/`, `data/harga/` | [`docs/readiness/modules/03-engine-rab-ahsp.md`](docs/readiness/modules/03-engine-rab-ahsp.md) |
| `04` | Estimator Penawaran & Sales | `apps/web/src/pages/estimator/`, `components/estimator/`, `services/rabService.ts` | [`docs/readiness/modules/04-estimator-penawaran.md`](docs/readiness/modules/04-estimator-penawaran.md) |
| `05` | Eksekusi Proyek, RAP, Gantt & SDM | `apps/web/src/pages/Projects.tsx`, `HrEmployees.tsx`, `WorkerDashboard.tsx`, `components/projects/` | [`docs/readiness/modules/05-eksekusi-proyek-sdm.md`](docs/readiness/modules/05-eksekusi-proyek-sdm.md) |
| `06` | Keuangan Terpadu & Analitik CFO | `apps/web/src/pages/finance-v2/`, `services/financeV2/`, `packages/domain/` | [`docs/readiness/modules/06-keuangan-cfo.md`](docs/readiness/modules/06-keuangan-cfo.md) |
| `07` | Fondasi Data Master, RLS & Infra | `DatabaseMaster.tsx`, `AhspImport.tsx`, `my-supabase-project/supabase/`, `.github/workflows/` | [`docs/readiness/modules/07-fondasi-data-infrastruktur.md`](docs/readiness/modules/07-fondasi-data-infrastruktur.md) |

---

## Langkah Penutup — Wajib Sebelum Selesai

1. **Verifikasi nyata:** Jalankan typecheck, unit/integration test, dan build sesuai lingkup perubahan (catat hanya output yang benar-benar terlihat di terminal).
2. **Ekspansi Dinamis (Jika Ada Fitur / Hubungan / Dokumen Baru):**
   - Jika menambah modul/bagian baru: buat `docs/readiness/modules/XX-<slug>.md`, tambahkan entri baru ke `modules[]` (dalam `stageGroup` `"extensions"` atau yang relevan — skrip otomatis menormalisasi bobot).
   - Jika menambah koneksi antar-modul baru (alur data, sync 2 arah, feedback loop, atau fondasi): tambahkan ke array `relations[]` (`{ id, from, to, kind, label, protocol, description }`).
   - Jika menambah dokumen audit/arsitektur/panduan `.md` baru: daftarkan di `contextualDocs[]` modul terkait (atau `globalDocs[]`) agar otomatis ikut dibundel ke Admin Document Viewer.
3. **Update Dokumen Modul & Ledger JSON:**
   - Perbarui `docs/readiness/modules/0X-*.md` (dan `data/readiness/froyek-readiness.json`): pindahkan item ke `doneItems` hanya jika kode + test + deploy sesuai syarat lulus. Perubahan DB/Edge Function/domain yang belum di-deploy ke server produksi **wajib tetap di `remainingItems`**.
   - Sesuaikan `subScores`, tambahkan entri `agentHistory`, dan perbarui `updatedAt` + `updatedBy`.
4. **Sinkronkan Dashboard Admin & Diagram Dinamis:** Jalankan:
   ```bash
   node scripts/sync-readiness.mjs
   node scripts/sync-readiness.mjs --check
   ```
   Skrip ini menghitung skor jujur (*Blocker Cap*: `>=2` blocker `KRITIS` maksimal `52`, `1` blocker `KRITIS` maksimal `74`), menghasilkan diagram SVG dinamis dari `modules[]` + `relations[]`, membundel seluruh dokumen kontekstual untuk Admin Viewer, dan menyinkronkan ke `apps/web`, `apps/landing`, serta `docs/readiness/READINESS-SUMMARY.md`.
5. **Laporan Developer Admin Track E:** Setelah verifikasi, wajib jalankan `node scripts/dev-admin-report.mjs --stdin` dengan payload JSON yang memuat ringkasan, modul, bukti, dan hasil tes. Perintah ini memperbarui report kanonik dan snapshot kanban, serta hanya mengupsert Supabase bila diminta eksplisit dengan kredensial service/admin lengkap.

## Aturan Anti-Penggelembungan Nilai

- **Dilarang** menaikkan skor atau mengubah status menjadi `SIAP_PAKAI` / `SIAP_PRODUKSI` tanpa bukti verifikasi terbaru.
- **Dilarang** meloloskan PR/commit ke `main` bila `node scripts/sync-readiness.mjs --check` gagal.
