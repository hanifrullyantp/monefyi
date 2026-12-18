# LAPORAN FASE H — Mesin Jawab, Pengetahuan Tunggal, Izin Server & Belajar

**Mulai:** 2026-12-09  
**Branch:** `feat/fase-h-mesin-jawab` (basis `origin/main` `f869cdf9`)  
**Status Saat Ini:** **H0–H8 Selesai Terverifikasi, Migrasi & Edge Functions Terdeploy ke Produksi (`zzwqfmdyncxbolestkqp`), Audit Independen `VERDICT: PASS`, Siap Rilis `main`** *(Skor Modul `08` jujur tetap `82/100 SIAP_TERBATAS`; `0` mutasi data `Intero`; uji live end-to-end dengan sesi pemilik nyata belum terbukti)*

---

## Log Kemajuan Sub-Fase

| Sub-Fase | Status | Ringkasan & Evidensi |
|---|---|---|
| **H0 & H0b** | ✅ SELESAI | Audit mesin AI ([`H-AUDIT-DAN-ARSITEKTUR.md`](H-AUDIT-DAN-ARSITEKTUR.md) + [`handoff/out/H-01-hasil.md`](handoff/out/H-01-hasil.md)): ditemukan 26 titik fallback & 18 alat SOP tak terdaftar, `10/15` kegagalan `ai_usage_logs` di produksi, dan `baidu/ernie-5.5-flash-preview:free` hilang dari katalog OpenRouter. Kalibrasi 3 tingkat model di [`H-MODEL-ROUTING.md`](H-MODEL-ROUTING.md). |
| **H1** | ✅ SELESAI | Inventaris **286 berkas** ([`H-INVENTARIS-PENGETAHUAN.md`](H-INVENTARIS-PENGETAHUAN.md): 80 pertahankan, 18 gabung, 162 arsipkan, 26 perbarui). Ditulis **17 dokumen kanonik** di `knowledge/` (**57 bagian `##` mandiri**), lalu `scripts/build-ai-knowledge.mjs --check` membangkitkan **77 potongan** tervalidasi (`S0=20, S1=38, S2=17, S3=2, S4=0, S5=0`) + peta cakupan. `sync-agent-shared.mjs --check` (`93` berkas) memastikan indeks `S2–S3` **hanya** masuk `_shared/agent/answer/` (tidak masuk bundle browser). |
| **H2** | ✅ SELESAI | Matriks peran × sensitivitas, DLP penyaring secret/JWT/UUID asing/istilah internal, dan penolak netral `NEUTRAL_REFUSAL` di `agent-core/src/answer/permissions.ts`; matriks kemampuan per modul di `capabilities.ts` & [`H-MATRIKS-CAKUPAN.md`](H-MATRIKS-CAKUPAN.md). |
| **H3–H5** | ✅ SELESAI | Mesin Jawab 7 tahap (`pipeline.ts`, `router.ts`, `semanticMetrics.ts`, `knowledgeSearch.ts`, `verify.ts`), perbaikan fallback mesin lama (`llmEngine.ts`, `llmEngine.test.ts` `7/7`, `planner-agent-run` AbortController 20s, `planner-ai-proxy` A7 org-owner fallback), migrasi `20261209090000_h_answer_engine.sql`, Edge Function `planner-ai-answer` (SSE streaming), serta integrasi chat (`answerEngineService.ts`, `chatCommandEngine.ts`, `FroyekChatWorkspace.tsx`, & `apps/landing/.../customerSupportService.ts`). |
| **H6–H7** | ✅ SELESAI | Tabel jejak (`service_role` write-only pasca audit), exemplar (trigger `feedback='up'`), cache `min_role` (`service_role` + isolasi `super_admin`), dan proposal celah super admin (`planner_ai_cluster_gaps`/`planner_ai_weekly_summary`). Tes unit `answerEngine.test.ts` (**14/14**) & uji asap `answerSmoke.test.ts` / `scripts/ai-answer-smoke.mjs` (**23/23 skenario + 0 kebocoran S3/S4/S5**, [`h7-smoke-report.json`](uji/h7-smoke-report.json)). |
| **H8** | ✅ SELESAI | Panel "Mesin Jawab (Fase H)" di `AdminAgentAiPanel.tsx` (+ `AdminAgentAiPanel.test.ts` `2/2`), `.github/workflows/agent-eval.yml`, & ledger kesiapan; `tsc --noEmit` (`0` error), Vitest penuh **`165/165` (`1123/1123` tes)**, `vite build` (`dist/index.html 16.57 MB`), `NO_KB_LEAK_OK`, Audit Independen (`FAIL` awal 1C/4H/3M/2L → **`VERDICT: PASS`** pasca perbaikan #1–#9; residual INFO: `%` belum dijaga & proxy 500 pada `org_id` non-UUID), migrasi `h_answer_engine` (versi bebas-`DROP`) terpasang via MCP `apply_migration` (`0 ERROR`, `1 INFO` + `1 WARN` diterima), & 3 Edge Functions terdeploy via CI `supabase-planner-deploy.yml` (`planner-ai-answer` **v1** `48213175979`, `planner-ai-proxy` **v17** `48213320224`, `planner-agent-run` **v33** `48213437441`, `401` tanpa JWT). Uji live end-to-end dengan sesi pemilik nyata belum terbukti. |

---

## Catatan Keputusan Otonom Orchestrator

1. **Arsip Dokumen Lama Tanpa Memindahkan Berkas (`H1`):**
   - *Konteks:* H0 mengidentifikasi 162 berkas berstatus `arsipkan` di `docs/`.
   - *Opsi:* (a) memindahkan 162 berkas ke `docs/archive/`, atau (b) membiarkan lokasi aslinya dan membatasi pengindeksan hanya dari `knowledge/`.
   - *Pilihan:* **(b) Tidak memindahkan berkas.**
   - *Alasan:* Tautan `contextualDocs[]` di `froyek-readiness.json` tetap utuh tanpa mematahkan Admin Document Viewer maupun link lintas dokumen. "Arsipkan" berarti keluar dari indeks AI aktif.

2. **Pemindahan Harness Uji Asap `H7` ke Vitest (`H7`):**
   - *Konteks:* `scripts/ai-answer-smoke.mjs` di Node v24 gagal resolving import relatif tanpa ekstensi `.ts` pada rantai `pipeline.ts → runtime.ts → packages/domain/src/money.ts` (`ERR_MODULE_NOT_FOUND`).
   - *Opsi:* (a) mengubah seluruh import `packages/domain/src/*.ts`, atau (b) menjalankan harness lewat Vitest (`apps/web/src/lib/answer/answerSmoke.test.ts`) dan membungkusnya di `scripts/ai-answer-smoke.mjs`.
   - *Pilihan:* **(b) Harness di Vitest (`answerSmoke.test.ts`) + wrapper `ai-answer-smoke.mjs`.**
   - *Alasan:* Tidak menyentuh domain keuangan `packages/domain/` yang diikat docs-gate, tetap mengimpor indeks nyata `knowledgeIndex.generated.ts` tanpa menyalin ke `apps/web/src` atau vendor, dan menghasilkan keluaran identik `H7_SMOKE_OK` + JSON laporan.

3. **Pemisahan Ketat `STRICT_HOW_TO` & Deteksi `proyek_terlambat` (`H7`):**
   - *Konteks:* Pada putaran pertama H7, `"Bagaimana cara mencatat pengeluaran proyek?"` dan `"Bagaimana cara absen..."` terserap menjadi `data` lalu ditolak untuk `worker`, sedangkan `"Proyek mana yang lewat tenggat?"` jatuh ke `cara_pakai`.
   - *Pilihan:* Memisahkan `STRICT_HOW_TO` di `router.ts` (kata `bagaimana/gimana/cara/di mana menu` sebelum pengecekan metrik) dan memperluas regex `proyek_terlambat` serta fallback perintah `catat_biaya`/`terima_uang_klien` di `pipeline.ts`.
   - *Alasan:* Mengakomodasi kalimat alami Indonesia tanpa melonggarkan satu pun aturan keselamatan (`sensitif` tetap di atas segalanya).

4. **Konfigurasi Model `Intero` Tidak Dimutasi Secara Langsung (`H8`):**
   - *Konteks:* DB produksi menunjukkan `planner_agent_model_configs` milik `Intero` (`072144fe`) masih menyimpan `baidu/ernie-5.5-flash-preview:free` pada `fallback_models`.
   - *Pilihan:* Sesuai larangan mutasi pada org `Intero`, baris config tidak diubah langsung dari migrasi/skrip; runtime `planner-ai-answer` menyaring `VALID_FREE_MODELS`, `llmEngine.ts` membersihkan rantai default, dan temuan dicatat pada `08-R9` untuk pemilik.
