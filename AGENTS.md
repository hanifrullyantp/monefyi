# AGENTS.md — Protokol Wajib Agent (Read-First, Dynamic Graph & Penilaian Jujur Froyek.com)

Setiap agent AI di chat baru yang mengerjakan perbaikan bug, fitur baru, audit, atau upgrade pada repositori `monefyi` (maupun sub-modul terkait seperti `intero/3d-intero-app`) **WAJIB** mengikuti 3 tahapan berikut tanpa terkecuali.

---

## Langkah 0 — Read-First Terdelegasi (Wajib Sebelum Merencanakan atau Mengubah Kode)

- Gunakan **Bahasa Indonesia** sejak pesan pertama. Muat skill `dev-os-reporter` sebelum mengubah kode dan sebelum menutup tugas. Skill tersedia di `.opencode/skills/dev-os-reporter/SKILL.md` dan `.agents/skills/dev-os-reporter/SKILL.md`; OpenCode memuat petunjuk tetap dari `.opencode/instructions/00-bahasa-dan-dev-os.md` lewat `opencode.json`.
- Orchestrator/plan/build (`gpt-6.2-sol`) menangani rencana, keputusan, dan edit kecil kritis. Inspeksi readiness, pemetaan kode, pembacaan lebih dari dua file, atau audit multi-modul wajib lewat `scout` (`deepseek-v4.1-flash`, hanya-baca) atau filter CLI (`rg` / `node -e` / `jq`). Batasi ringkasan hingga 30 baris yang relevan dan jangan baca seluruh JSON readiness besar atau `*.generated.json` di thread utama.
- Delegasikan refactor multi-file, boilerplate, dan unit test ke `worker` (`gpt-6.2-sol`). Gunakan `reviewer` (`glm-5.4`, hanya-baca) pada tahap akhir dengan diff terfokus untuk memeriksa bug, regresi, tipe, dan keamanan. Reviewer mengembalikan ringkasan singkat tanpa memanggil sub-agen baru.

1. Jalankan `git status --short` dan `git branch --show-current` untuk mengidentifikasi perubahan pengguna dan cabang aktif.
2. Lewat `scout` atau filter CLI, periksa `data/readiness/froyek-system-index.generated.json`, `data/readiness/froyek-feature-tree.json`, dan `data/readiness/froyek-kanban-snapshot.json`. Jika snapshot belum ada, catat statusnya sebagai belum tersedia.
3. Dengan cara yang sama, periksa [`data/readiness/froyek-readiness.json`](data/readiness/froyek-readiness.json) untuk skor jujur, `stageGroups`, `relations[]`, blocker kritis terbuka, dan dokumen kontekstual. Jika perubahan menyentuh koneksi antar-fitur, periksa juga `data/readiness/froyek-workspace.json`.
4. Baca bagian yang relevan dari [`docs/readiness/modules/`](docs/readiness/modules/) beserta `contextualDocs[]`-nya. Periksa apakah perubahan menambah modul atau menghubungkan modul yang belum tercatat di `relations[]`.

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

## Aturan Anti-Penggelembungan Nilai

- **Dilarang** menaikkan skor atau mengubah status menjadi `SIAP_PAKAI` / `SIAP_PRODUKSI` tanpa bukti verifikasi terbaru.
- **Dilarang** meloloskan PR/commit ke `main` bila `node scripts/sync-readiness.mjs --check` gagal.
