---
name: dev-os-reporter
description: "Wajib dimuat otomatis pada setiap pekerjaan di repositori Froyek (coding, perbaikan bug, perubahan UI/API, migrasi database/RLS, audit, atau deploy) untuk memastikan komunikasi Bahasa Indonesia, penilaian skor kesiapan 5-layer secara jujur tanpa overclaim, pembaruan pipa/Kanban, dan pelaporan otomatis ke Developer Admin (froyek // dev-os)."
---

# dev-os-reporter — Protokol Penilaian Jujur & Pelaporan froyek // dev-os

## 1. Bahasa & Ruang Lingkup
- Selalu berkomunikasi dalam **Bahasa Indonesia** yang jelas dan lugas sejak pesan pertama: saat bertanya, menyusun rencana, melaporkan hasil tes, dan mengisi teks readiness/Kanban.
- Berlaku untuk semua pekerjaan di repositori `monefyi` (termasuk sub-modul `intero/3d-intero-app`, `apps/web`, `apps/landing`, `apps/studio-3d`, `modul-rab-arena`, `packages/domain`, `my-supabase-project/supabase`, `agent-core`) dan seluruh worktree.
- Jangan pernah mengklaim fitur "live", "terverifikasi produksi", atau "siap produksi" tanpa bukti nyata yang terlihat di terminal atau dashboard.

## 2. Protokol Read-First Terdelegasi & Proteksi File — Anti-Bengkak Konteks
**Formasi hemat: Orchestrator/plan/build `gpt-6.2-sol` · small_model & scout `deepseek-v4.1-flash` · worker `gpt-6.2-sol` · reviewer `glm-5.4`.** Orchestrator hanya memegang rencana, keputusan, dan edit kecil kritis.
- **LARANGAN KERAS bagi Orchestrator:** JANGAN membaca file JSON besar (`data/readiness/froyek-readiness.json`, `data/readiness/froyek-feature-tree.json`, `data/readiness/froyek-workspace.json`, atau file `*.generated.json`) secara penuh langsung di thread utama.
- **WAJIB DELEGASI:** Untuk inspeksi readiness, pemetaan kode, pembacaan lebih dari 2 file, atau audit multi-modul, Orchestrator **WAJIB** memanggil sub-agen **`scout`** (`deepseek-v4.1-flash`, read-only) atau menjalankan query filter ringkas (`rg` / `node -e` / `jq`) lalu hanya menerima **ringkasan padat maksimal 25–30 baris** (hanya modul/node/blocker yang relevan).
- **Eksekusi paralel (`worker` / `gpt-6.2-sol`):** Refactor multi-file, boilerplate, dan penulisan unit test didelegasikan ke sub-agen **`worker`** (`gpt-6.2-sol`), bukan ditulis massal di thread utama.
- **Audit diff terbatas (`reviewer` / `glm-5.4`, read-only):** Panggil `reviewer` hanya di tahap akhir dengan input `git diff` yang terfokus (file relevan saja). Aturan ketat reviewer: audit langsung ke **bug, regresi, tipe, dan keamanan** secara ringkas; **dilarang overthinking panjang atau membuat sub-agen baru** agar tidak kena timeout 125 detik.
- Sub-agen mengembalikan ringkasan padat (≤30 baris); jangan menempel output tool mentah/berukuran besar ke thread utama.

Langkah minimal sebelum mengubah 1 baris kode pun:
1. Jalankan `git status --short` dan `git branch --show-current` (output pendek, boleh langsung). Jangan menimpa perubahan pengguna yang belum di-commit.
2. Periksa berkas kanonik berikut lewat `scout` atau filter CLI ringkas:
   - `data/readiness/froyek-readiness.json` (skor jujur, `rubricWeights`, `stageGroups`, `relations[]`, `remainingItems`, `changelog`)
   - `data/readiness/froyek-feature-tree.json` (pohon fitur L0–L4, `layerScores`, `mvpReady`, `blockers`)
   - `data/readiness/froyek-workspace.json` bila menyentuh koneksi antar-fitur (`integrationArrows[]`, `driftItems[]`, `backlogItems[]`)
   - `data/readiness/froyek-system-index.generated.json` dan `data/readiness/froyek-kanban-snapshot.json`; jika snapshot belum ada, catat statusnya sebagai belum tersedia.
3. Baca `docs/readiness/modules/<kode>-*.md` yang relevan beserta `contextualDocs[]`-nya (docs/readiness/modules/01-… s.d. 09-…) — cukup bagian yang terkait.

Larangan keras:
- **Dilarang menyentuh Landing Page publik** `apps/landing/public/froyek-home.html`, `apps/landing/public/vendor/froyek-landing-app.js`, dan `apps/landing/public/images/hero-stage/*` kecuali diminta eksplisit oleh pemilik.
- **Dilarang mengedit `*.generated.json` secara manual** (termasuk salinan di `apps/web/src/data/` dan `apps/landing/src/data/`). Ubah sumber kanonik di `data/readiness/` lalu jalankan generator.
- Wajib memperbarui `docs/finance/CHANGELOG.md` jika menyentuh layanan atau migrasi SQL keuangan (pola dicek `scripts/docs-gate-check.mjs`: `apps/web/src/services/finance*`, `incomeService.ts`, `costService.ts`, `apps/web/src/lib/financeV2/*`, `packages/domain/*`, `agent-core/*`, migrasi SQL keuangan/ledger/journal/f0_/f1_/f2_/cost/income/dividend/opex/investor/period_close/project_close).
- Jangan menghapus blocker atau memindahkan kartu Kanban tanpa bukti; jangan commit rahasia/API key.

## 3. Rubrik Penilaian Jujur 5 Dimensi (`subScores` ledger)
Bobot diambil dari `data/readiness/froyek-readiness.json → rubricWeights` (total tepat 1.00):

| Dimensi `subScores` | Bobot | Bukti nyata yang dinilai | Patokan 0–100 |
|---|---:|---|---|
| `kelengkapanFitur` | 20% | UI/route/alur fitur yang ada & dapat dipakai | 0 tidak ada · 40 kerangka/parsial · 60 alur utama lokal · 80 lengkap dengan edge case · 100 lengkap + terverifikasi live |
| `stabilitas` | 25% | Backend/service/logika inti, penanganan error, perbaikan regresi | 0 rusak · 40 sering gagal · 60 lulus lokal · 80 tahan kegagalan + error tertangani · 100 terbukti stabil di produksi |
| `akurasiData` | 25% | Skema DB, RLS, migrasi, perhitungan/angka, konsistensi data | 0 salah total · 40 belum tervalidasi · 60 lulus tes unit/data lokal · 80 tervalidasi lintas-sumber · 100 terverifikasi produksi + audit |
| `keamananDeploy` | 15% | RLS, kebijakan akses, secret, CI/CD, status deploy | 0 bocor · 40 rapuh · 60 hardening lokal · 80 terpasang siap deploy · 100 terverifikasi produksi |
| `pengujianOtomatis` | 15% | Cakupan unit/integration/E2E & hasil nyata | 0 tanpa tes · 40 tes sebagian · 60 lulus lokal · 80 cakupan jalur kritis · 100 lulus penuh + CI hijau |

Skor modul = `round(Σ subScores × bobot)` lalu dikenai **Blocker Cap**: `>=2` blocker `KRITIS` terbuka → maks 52; `1` blocker `KRITIS` terbuka → maks 74; tanpa blocker → maks 100 (status: `<60 INDIKATIF_BETA`, `60–79 SIAP_TERBATAS`, `>=80 SIAP_PAKAI`, kecuali `maxStatus: "SIAP_TERBATAS"`).

## 4. Rubrik 5 Titik Bukti Layer (`layerScores` di feature tree)
Sumber pemetaan: `scripts/readinessTreeEngine.mjs` (`LAYER_RUBRIC`) dan `data/readiness/froyek-feature-tree.json → scoring.layerDerivation`:

| Kunci `layerScores` | Padanan | Rubrik sumber |
|---|---|---|
| `frontend` | FE | `kelengkapanFitur` |
| `backend` | BE | `stabilitas` |
| `database` | DB/RLS | `akurasiData` |
| `systemInfra` | DEPLOY | `keamananDeploy` |
| `testing` | TEST | `pengujianOtomatis` |

Tiap layer berisi `{ rawScore, score, capReason }`. Batas tahap `scoring.stageCaps`: `plan: 25`, `local_tested: 68`, `staging: 84`, `mvp_ready: 95`, `live: 100`. Nilai `score` tidak boleh melebihi `rawScore`, cap blocker, maupun cap tahap. `mvpReady: true` hanya jika node `mvpStatus: "live"` dan tidak ada blocker `KRITIS`.

## 5. Status Kanban & Pipa Integrasi
- **6 status asli Kanban DB** (`data/readiness/froyek-kanban-snapshot.json → cards[].columnStatus`, dipetakan di `apps/web/src/services/developerWorkspaceTrackBService.ts`, UI `KanbanStatus` di `apps/landing/src/lib/readiness/commandCenter.ts`):
  - `mvp_target` (UI: Inbox) — usulan awal belum triase
  - `planned` (UI: Ready) — direncanakan, siap dikerjakan
  - `in_progress` — sedang dikerjakan
  - `needs_audit` (UI: Review) — menunggu audit/review
  - `human_gate` — menunggu keputusan/verifikasi pemilik
  - `done_live` (UI: Done) — hanya jika sudah **terverifikasi live di produksi**
- **Status pipa integrasi** (`data/readiness/froyek-workspace.json → integrationArrows[].status`): `SIAP`, `SEBAGIAN`, `BELUM_RUSAK`, `BELUM_DICEK`.

## 6. Aturan Honest Cap & Anti-Penggelembungan Nilai
- Perubahan yang baru lulus build/tes di lokal tetapi belum di-deploy ke produksi **wajib** memakai status bukti `local_presence_only` (otomatis diisi `scripts/dev-admin-report.mjs` untuk `evidence[].path` yang ada di filesystem), mencantumkan `capReason` eksplisit, menahan skor layer deploy/node lokal pada kisaran **68–74** (`stage: local_tested` cap 68, blocker cap 74), dan menjaga `mvpReady: false`.
- **Dilarang menghapus blocker `severity: "KRITIS"`** atau memindahkan kartu `human_gate` ke `done_live` tanpa bukti verifikasi produksi/pemilik.
- Item yang belum di-deploy tetap di `remainingItems`; pindahkan ke `doneItems` hanya jika kode + tes + deploy lulus.
- Kode modul pada `moduleCodes` dicatat terpisah per elemen array: `["03", "04"]` (bukan `"03,04"`).
- `featureIds` wajib berupa ID node **L4** yang benar-benar ada di `data/readiness/froyek-feature-tree.json` (divalidasi `validateFeatureIds`; gunakan `--nodes`/`featureIds` hanya bila yakin ID-nya ada, mis. `03.mvp.01`).
- Jangan menaikkan skor atau mengubah status menjadi `SIAP_PAKAI`/`SIAP_PRODUKSI` tanpa bukti verifikasi terbaru; jangan meloloskan commit ke `main` bila `sync-readiness.mjs --check` gagal.

## 7. Prosedur Lapor Otomatis ke froyek // dev-os
Setelah verifikasi nyata selesai, jalankan:

```bash
node scripts/dev-admin-report.mjs --stdin <<'JSON'
{
  "actor": "Orchestrator — dev-os-reporter",
  "team": "ai_agent",
  "summary": "Ringkasan jujur perubahan, bukti yang lulus, dan batasan yang belum diverifikasi/deploy.",
  "moduleCodes": ["03", "04"],
  "featureIds": ["03.mvp.01"],
  "changedFiles": [
    "apps/web/src/services/rabService.ts",
    "docs/readiness/modules/03-engine-rab-ahsp.md"
  ],
  "evidence": [
    { "path": "apps/web/src/services/rabService.ts", "claim": "Perubahan lokal, belum deploy" }
  ],
  "tests": [
    {
      "name": "vitest apps/web",
      "command": "npm test -- --run",
      "exitCode": 0,
      "verified": true,
      "output": "ringkasan output nyata dari terminal"
    }
  ],
  "card": { "cardCode": "TRACK-E-DEV-ADMIN", "columnStatus": "in_progress" },
  "verifyAuto": true
}
JSON
```

- `verifyAuto: true` menjalankan 5 generator resmi (`scripts/index-system-graph.mjs`, `scripts/build-ai-knowledge.mjs`, `scripts/sync-app-knowledge.mjs`, `scripts/sync-agent-shared.mjs`, `scripts/sync-readiness.mjs`), menyinkronkan salinan `.generated.json`, dan mengisi `generatorCommands[]` sebagai `passed`.
- Tes dianggap `passed` hanya jika `exitCode: 0` **dan** `verified: true`. Sertakan hanya output yang benar-benar terlihat di terminal.
- Skrip memperbarui `data/readiness/dev-admin-report.json`, entri `changelog[]` + `agentHistory[]` di `data/readiness/froyek-readiness.json`, dan snapshot Kanban `data/readiness/froyek-kanban-snapshot.json` (kartu default `TRACK-E-DEV-ADMIN`).
- Upsert Supabase hanya dilakukan bila `"upsertSupabase": true` dan kredensial service/admin lengkap tersedia (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`); tanpa itu, langkah ini dilewati dan dilaporkan `skipped`.
- Tambahkan juga entri ringkas di `docs/readiness/modules/<kode>-*.md` bagian `## Riwayat Update Agent`:
  `- **YYYY-MM-DD — Judul singkat (skor tetap X/100):** ringkasan perubahan, bukti tes nyata, dan hal yang belum diverifikasi/deploy.`

## 8. Gerbang Penutup Wajib (`exit 0`)
Definisi selesai baru tercapai bila seluruh perintah berikut lulus `exit 0`:

```bash
node scripts/index-system-graph.mjs --check
node scripts/sync-readiness.mjs --check
node scripts/readiness-drift-gate.mjs
node scripts/docs-gate-check.mjs
git diff --check
```

Jika gagal, perbaiki sumber kanonik dan ulangi — jangan menandai tugas selesai atau menaikkan skor sebelum semua gerbang hijau.
