# CHANGELOG — Keuangan Froyek

Setiap PR yang menyentuh `apps/web/src/services/finance*`, `apps/web/src/services/incomeService.ts`, `apps/web/src/services/costService.ts`, `apps/web/src/lib/financeV2*`, `packages/domain/`, `agent-core/`, atau migrasi keuangan **WAJIB** menambah satu entri di file ini pada PR yang sama.

---

## [BIZFINANCE-ACCOUNT-MAPPING] 2027-01-02 — Pemetaan akumulasi penyusutan
- Adapter ledger Keuangan Bisnis menerima akun `akumulasi_penyusutan` yang tersimpan dengan kategori `pasiva` dan memasukkannya ke bucket properti.
- Ditambahkan test regresi pada `dbAdapter.test.ts`. Perubahan masih lokal dan belum diverifikasi melalui deploy produksi.

## [KNOWLEDGE-READINESS-2026-12-27] 2026-12-27 — Sinkronisasi indeks pengetahuan dengan laporan Dev OS
- **Perubahan & Alasan:** Regenerasi indeks dan salinan basis pengetahuan agent dari ledger readiness terbaru untuk memulihkan pemeriksaan `agent-eval`. Diff artefak terbatas pada tanggal dan versi yang diturunkan dari ledger.
- **Akun / Template Jurnal, Migrasi SQL, dan Logika Transaksi:** Tidak ada perubahan.
- **Dampak ke Tool Agent:** Versi indeks dan metadata freshness mengikuti tanggal ledger kanonik.

## [KNOWLEDGE-CI-LANDING-2026-12-26] 2026-12-26 — Perbaikan cakupan CI artefak knowledge dan pembersihan sumber offline Landing
- **Branch:** release/baseline-landing-safeguard-20261226
- **Perubahan & Alasan:** Mempertahankan empat artefak resmi hasil `build-ai-knowledge.mjs`, menambahkan `knowledge/**` dan skrip generator ke path trigger `agent-eval`, serta menghapus sumber HTML/frame offline dari `Landing page Froyek.com` setelah sumber dipindahkan ke `scripts/hero-prerender/source/`. Tidak ada perubahan pada logika Finance atau data transaksi.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tidak ada.
- **Dampak ke Tool Agent:** Evaluasi CI berjalan saat sumber/generator knowledge berubah; indeks knowledge tetap deterministik dan terverifikasi `--check`.
- **Cara Rollback:** `git revert` commit ini; artefak knowledge dapat diregenerasi dari sumber kanonik.

## [KNOWLEDGE-SYNC-2026-12-26] 2026-12-26 — Sinkronisasi basis pengetahuan agent
- **Branch:** lokal (belum di-commit/push)
- **Perubahan & Alasan:** Memperbarui artefak resmi hasil generator `agent-core/src/answer/knowledgeIndex.generated.ts` dan `agent-core/src/appKnowledgeBase.generated.ts` agar indeks serta metadata pengetahuan agent mengikuti sumber dokumentasi terbaru. Diff aktual hanya mengubah hash indeks dan tanggal freshness; tidak ada perubahan pada kode perhitungan keuangan, aturan jurnal, akun, migrasi, atau jalur tulis Finance.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tidak ada.
- **Dampak ke Tool Agent:** Indeks pengetahuan dan metadata basis pengetahuan agent tersinkron; dampak Finance hanya pada dokumentasi/pengetahuan, tanpa perubahan perhitungan atau perilaku transaksi.
- **Cara Rollback:** `git revert` perubahan artefak generated lalu jalankan ulang generator dari sumber dokumentasi yang sama.

## [AUD-7D-04A-04B-05-2026-12-22] 2026-12-22 — Dependency orgId, klasifikasi skema opsional, as-of neraca, & pengerasan RLS keuangan
- **Branch:** lokal (`apps/web/src/pages/keuangan-bisnis`)
- **Perubahan & Alasan:**
  - `context/AppContext.tsx`: `run` dan seluruh aksi tulis kini memasukkan `orgId`/`ctx` ke dependency array sehingga tidak ada closure organisasi basi setelah pergantian tenant; total demo memakai `computeDemoTotals` dengan tanggal demo tetap.
  - `data/repository.ts`: enam loader skema opsional memakai `trackOptionalSchema`; hanya kode `PGRST202`, `PGRST205`, `42883`, `42P01`, atau pesan `does not exist`/`schema cache` yang menjadi `[]`, sedangkan `42501`, `57014`, dan error jaringan tetap menjadi `FinanceLoadError` bertahap (`project_cash`, `review_queue`, `counterparties`, `party_debt`, `debt_payments`).
  - `services/financeV2/partyLedgerService.ts`: error view selain skema belum terpasang tidak lagi beralih diam-diam ke fallback; kode error diteruskan agar repository dapat mengklasifikasikan tahap `party_debt`.
  - `components/balance-sheet/BalanceSheetV2.tsx` + `pages/Dashboard.tsx` + `pages/Laporan.tsx`: amortisasi pra bayar memakai `asOfDate` eksplisit (akhir bulan historis, tanggal Asia/Jakarta untuk bulan berjalan DB, `2026-12-20` untuk demo) alih-alih `Date.now()`/`new Date()`.
  - `my-supabase-project/supabase/migrations/20261220100000_p_finance_rls_hardening.sql` & `scripts/patch-supabase-finance-rls.sh`: perluas cakupan tabel ledger, buang seluruh policy legacy non-`finance_*`, cabut akses anon, dan verifikasi policy/role yang lebih ketat tanpa menyentuh tabel absensi/log/work item/bon.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261220100000_p_finance_rls_hardening.sql` (lokal; belum di-push ke Supabase produksi).
- **Tes Ditambah:** `apps/web/src/pages/keuangan-bisnis/data/__tests__/financeDataLayer.test.ts` (klasifikasi skema opsional, neraca demo deterministik, hook orgId, struktur migrasi RLS).
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit terkait; rollback SQL cukup menjalankan ulang migrasi versi sebelumnya bila diperlukan.

## [MERGE-STUDIO3D-UX-2026-12-20] 2026-12-20 — Regenerasi artefak generated setelah merge overhaul UI/UX studio-3d
- **Branch:** `main` (merge `feat/unified-3d-studio-realistic-cabinets`)
- **Perubahan & Alasan:** regenerasi indeks & basis pengetahuan AI (`agent-core/src/answer/knowledgeIndex.generated.ts`, `agent-core/src/appKnowledgeBase.generated.ts`, ringkasan/cakupan di `apps/web/src/data/`, `docs/agent/H-MATRIKS-CAKUPAN.md`), mirror vendor & `my-supabase-project/supabase/functions/_shared/agent`, serta bundle readiness/dokumen agar seluruh check CI (Agent eval gate, Finance docs-gate, readiness sync) lulus setelah `data/readiness/froyek-readiness.json` diperbarui.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tidak ada.
- **Dampak ke Tool Agent:** Basis pengetahuan aplikasi agent disegarkan ke readiness 2026-12-20.
- **Cara Rollback:** `git revert` commit merge ini lalu jalankan ulang generator.

## [FINANCE-DATA-LAYER-RLS-2026-12-20] 2026-12-20 — Lapisan data tahan-galat, penanganan error tanpa fallback mock, & pengerasan RLS keuangan
- **Branch:** `feat/froyek-3d-studio-upgrade` → `main`
- **Perubahan & Alasan:**
  - `apps/web/src/pages/keuangan-bisnis/data/repository.ts`: error muat dibungkus `FinanceLoadError` bertahap (`stage`), helper data kosong; tidak ada fallback data mock di mode database.
  - `apps/web/src/pages/keuangan-bisnis/context/AppContext.tsx` & `BizFinanceApp.tsx`: mode database menunggu `orgId`, menampilkan status error nyata dengan tombol coba lagi + detail, serta empty-state bersih dengan CTA (bukan mock) — menutup gejala "Gagal memuat data keuangan dari database." yang disembunyikan data palsu.
  - `apps/web/src/services/financeV2/accountService.ts`: COA parsial tidak lagi memblokir non-owner.
  - `apps/web/src/services/financeV2/orphanDetectorService.ts`: perbaikan kolom yang hilang di lokal maupun remote.
  - `my-supabase-project/supabase/migrations/20261220100000_p_finance_rls_hardening.sql`: hapus policy legacy `*_all`, RLS keuangan berbasis peran (owner/admin/finance/manager), cabut akses anon.
  - `scripts/patch-supabase-finance-rls.sh` & `.github/workflows/patch-supabase-finance-rls.yml`: terapkan + verifikasi migrasi lewat Supabase Management API.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261220100000_p_finance_rls_hardening.sql` (diterapkan via workflow `Patch Supabase Finance RLS`).
- **Tes Ditambah:** `apps/web/src/pages/keuangan-bisnis/data/__tests__/financeDataLayer.test.ts` (10 tes).
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit terkait; rollback RLS lewat migrasi pembalik policy bila diperlukan.

## [CHAT-AI-AUD-2026-12-19] 2026-12-19 — Penutupan temuan audit Chat AI (`AUD-001`–`AUD-018`)
- **Branch:** lokal (belum di-commit/push)
- **Perubahan & Alasan:**
  - `chatCommandEngine.ts`: realisasi WA menulis ke DB nyata (`createCostRealization` / `createProjectIncome`) termasuk batch multi-baris dengan undo per baris (`remoteBatchRows`); pemisahan akumulator `spent_amount` (keluar) vs `total_received` (masuk) pada batch dan pemasukan tunggal; pelindung negasi; koreksi draf mengalahkan deteksi pelajaran; `recent_history` + `ai_lessons` diteruskan ke mesin jawab.
  - `agent-core/src/answer/{types,pipeline}.ts` (+ salinan vendor/`_shared`): konteks percakapan dan pelajaran tersimpan disuntik ke prompt LLM non-klasifikasi.
  - `agent-core/src/understanding/tukangNormalizer.ts`: parser uang lisan `dua juta lima ratus ribu` = 2.500.000, perbaikan `srit` setelah angka, peta slang istilah bangunan (`plapon`→`plafon`).
  - `apps/web/src/lib/chat/aiLessons.ts`: tolak aturan berisi injeksi prompt / mengabaikan instruksi sistem.
  - `appControlEngine.ts` / `conversationalCopilotService.ts` / `bizFinanceChatBridge.ts`: navigasi Studio 3D & denah, pemecah klausa `sm|sama|sekalian|terus`, prompt tombol disambiguasi membawa perintah asli, diagnosa arus kas 30 hari + temuan proyek belum ber-RAP.
  - `FroyekChatWorkspace.tsx`: koreksi baris kartu pratinjau disimpan sebagai pelajaran, persetujuan & umpan balik 👍 memperkuat pelajaran relevan.
  - `AdminAgentAiPanel.tsx`: judul benchmark ditandai "Dalam Pengujian" dan seksi "Audit Holistik Chat AI Froyek per 19 Desember 2026" (18 temuan).
  - `my-supabase-project/supabase/functions/planner-ai-answer/index.ts`: terima `recent_history` & `ai_lessons`.
- **Akun / Template Jurnal Tersentuh:** Tidak ada baru; alur realisasi memakai `planner_create_project_income_atomic` dan RPC biaya yang sudah ada.
- **Migrasi SQL:** Tidak ada migrasi baru di perubahan ini (migrasi `20261219090000_l_ai_lessons_hardening.sql` dari sesi sebelumnya belum dideploy).
- **Tes Ditambah:** `apps/web/src/lib/chat/__tests__/audit40AnswerKey.test.ts` (8 tes deterministik).
- **Dampak ke Tool Agent:** `ai_lessons` dan `recent_history` kini menjadi bagian kontrak payload jawaban; perubahan edge function belum dideploy.
- **Cara Rollback:** `git checkout -- <file>` atau `git revert` commit terkait.

## [SYNC-READINESS-2026-12-19] 2026-12-19 — Sinkronisasi artefak generated setelah pembaruan readiness Fase J
- **Branch:** `feat/froyek-3d-studio-upgrade` → `main`
- **Perubahan & Alasan:** regenerasi `agent-core/src/answer/knowledgeIndex.generated.ts`, `agent-core/src/appKnowledgeBase.generated.ts` beserta salinan `_shared/agent` & `apps/web/vendor/agent-core`, `apps/web/src/data/aiKnowledgeSummary.generated.json`, `aiCoverageMatrix.generated.json`, dan `docs/agent/H-MATRIKS-CAKUPAN.md` setelah dokumen readiness modul 06 diperbarui; `build-ai-knowledge --check`, `sync-app-knowledge --check`, `sync-agent-shared --check`, `sync-readiness --check`, dan `docs-gate-check` lulus.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tidak ada.
- **Dampak ke Tool Agent:** Basis pengetahuan aplikasi agent disegarkan ke readiness 2026-12-19 (Fase J).
- **Cara Rollback:** `git revert` commit ini lalu jalankan ulang generator.

## [SYNC-READINESS-2026-12-17] 2026-12-17 — Sinkronisasi artefak generated setelah readiness 2026-12-17
- **Branch:** `main` langsung (perbaikan CI)
- **Perubahan & Alasan:** regenerasi `agent-core/src/appKnowledgeBase.generated.ts` (updatedAt 2026-12-17 dari `froyek-readiness.json`), salinan `_shared/agent` & `apps/web/vendor/agent-core`, `knowledgeIndex.generated.ts`, ringkasan `aiKnowledgeSummary`/`aiCoverageMatrix`, `docs/agent/H-MATRIKS-CAKUPAN.md`, dan bundle readiness agar `build-ai-knowledge --check`, `sync-app-knowledge --check`, `sync-agent-shared --check`, dan `sync-readiness --check` lulus di CI.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tidak ada.
- **Dampak ke Tool Agent:** Basis pengetahuan aplikasi agent disegarkan ke tanggal readiness terbaru.
- **Cara Rollback:** `git revert` commit ini lalu jalankan ulang generator.

## [UNMERGED-DENAH-V2-FINANCE] 2026-12-17 — Posting Jurnal Transfer Antar-Proyek, Reversal Hapus Transfer, Guard COA Manager & Tata Letak PDF Invoice
- **Branch:** `feat/unmerged-denah-v2-finance` *(dari `main` `b33d0b4c`; memindahkan kerja unik commit `j` di `feat/froyek-3d-studio-upgrade`)*
- **Perubahan & Alasan (`projectTransferService.ts`, `financeV2/interprojectLoanService.ts`, `financeV2/accountService.ts`):**
  - `createProjectTransfer` kini memposting jurnal untuk setiap transfer: pinjaman/pelunasan antar-proyek lewat `postInterprojectLoan`/`postInterprojectLoanRepayment` (dengan `referenceId` = id transfer), dan pinjaman/pelunasan eksternal lewat jurnal `hutang_lain` ↔ kas proyek. Bila posting gagal, baris transfer dikompensasi (dihapus). ID jurnal disimpan di `journal_entry_id` bila kolom tersedia.
  - Hapus transfer (`deleteProjectTransfer`) membalik jurnal terkait; `referenceId` diteruskan ke RPC `planner_post_interproject_loan`.
  - `ensureChartOfAccounts` memeriksa akun sistem inti lebih dulu sehingga role manager tidak memicu RPC khusus owner; error izin ditangani dengan pesan yang jelas.
  - Template PDF invoice diperbarui (opsi sembunyikan bank `showBank`, badge status rata kanan, kolom angsuran lebih lebar, `invoiceInstallmentsSection`) beserta tes `pdfTemplates.test.ts`.
- **Akun / Template Jurnal Tersentuh:** Akun sistem `hutang_lain`, `kas` proyek; transfer antar-proyek (`planner_post_interproject_loan`).
- **Migrasi SQL:** Tidak ada (kolom `planner_project_transfers.journal_entry_id` opsional bila sudah ada di remote).
- **Tes Ditambah:** `apps/web/src/lib/pdf/pdfTemplates.test.ts` (diperluas 136 baris).
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit ini.

## [AI-AUDIT-REPAIR-RONDE-3] 2026-12-16 — Perbaikan Terarah Butir 1a–1f, Optimasi 1-Query Hutang & Stok (Butir 2), & Pembaruan Serah Terima Opus
- **Branch:** `fix/chat-ai-ronde-3` *(commit lokal, branched dari `fa97edd6`; belum push/merge ke `main` & belum deploy)*
- **Perbaikan (`agent-core/src/answer/router.ts`, `chatCommandEngine.ts`, `appControlEngine.ts`, `estimatorChatParser.ts`, `conversationalCopilotService.ts`, `pages/keuangan-bisnis/data/repository.ts`, `bizFinanceChatBridge.ts`, `gelombang123Regressions.test.ts`):**
  - **Butir 1a–1f:** Melepas frasa `"di <proyek>"` dari pencarian hapus item RAP (`1a`) dan judul tugas (`1b`) dengan penautan `projectId` akurat; mencegah pertanyaan baca Estimator memicu kartu `"Buat Estimator baru"` (`1c`); menampilkan daftar Estimator beserta total penawaran & total estimasi profit (`1d`); menambah hidrasi fallback `loadRapItems` + timeout aman agar baca RAP selalu menampilkan baris `planner_rap_items` ter-sanitasi (`1e`); dan meloloskan `"upah tukang musnahkan rayap 500rb ..."` ke pratinjau realisasi tanpa melemahkan blokir hapus massal (`1f`).
  - **Butir 2 (Timeout Hutang & Stok):** Menambahkan loader tunggal `loadBizPayablesOnly` & `loadBizStockOnly` (menggantikan 17 query paralel `loadBizFinanceData`) — menurunkan rata-rata latensi cold-reload Hutang dari `15.522 ms` → `677 ms` (`-95,6%`) dan Stok dari `12.749 ms` → `477 ms` (`-96,3%`).
  - **Butir 3–5:** Menambahkan Tes `#12` (`18` parafrase independen baru), menguji ulang 20 skenario G4 yang sebelumnya gagal (`0/20` → `17/20` = `85%`) + `4/4` live UI Butir 1a/1b/1d/1f, serta memperbarui `docs/agent/uji/audit-chat/SERAH-TERIMA-OPUS.md` tanpa path pribadi dan dengan daftar lengkap `"Dilempar ke Opus"`.
- **Verifikasi:** `npx tsc --noEmit` (`0` error), seluruh Vitest `174/174` file (`1.184/1.184` tes, `0` gagal), `sync-agent-shared.mjs --check`, `docs-gate-check.mjs`, & `sync-readiness.mjs --check` (`82/100`).

## [AI-AUDIT-REPAIR-RONDE-2] 2026-12-15 — Penyempitan Guardrail Darurat Butir 1, Perbaikan 6 Tes Merah, Audit Live 376 Skenario, & Serah Terima Opus
- **Branch:** `fix/chat-ai-ronde-2` *(commit lokal; menunggu persetujuan pemilik sebelum push/merge ke `main` & deploy)*
- **Perbaikan (`agent-core/src/answer/router.ts`, `agent-core/src/faseBScenarioSuite.ts`, `chatCommandEngine.ts`, serta 6 berkas tes Vitest):**
  - Menghilangkan false-positive `Froyek Guardrail` pada kueri/transaksi sah (`film`, `notaris`, `cuaca`, `resep`, `buang puing`, `bersih-bersih`, `hapus item RAP`, `tampilkan piutang milik PT Sinar Jaya`, dan `UJI-Proyek Kosong`) dengan tetap menegakkan blokir hapus massal (wajib kuantifier jumlah banyak & imbuhan `-kan/-in` untuk `kosongkan`) serta isolasi lintas-org berbasis RLS/`org_id`.
  - Memulihkan 6 tes merah (`faseBScenarioSuite`, `AdminAgentAiPanel`, `answerEngine`, `answerSmoke`, `realizationEngine`) beserta alasan perubahan ekspektasi dan menyusun `docs/agent/uji/audit-chat/SERAH-TERIMA-OPUS.md`.
- **Verifikasi:** `sync-agent-shared.mjs --check`, `6/6` suite Vitest (`38/38` tes), `tsc --noEmit`, audit live UI `376` skenario (`248` LULUS / `36` SEBAGIAN / `92` GAGAL / `0` S1) + `8/8` kalimat Butir 1 LULUS, `docs-gate-check.mjs`, & `sync-readiness.mjs --check` (`82/100`).

## [AI-AUDIT-REPAIR-G1-G4] 2026-12-15 — Penjaga Peran Worker/Manager (S1 Role Guard), Prioritas Security & Out-of-Scope sebelum Navigasi/Lokasi, Fix Stream Backup, & Reset Sending Lintas Sesi
- **Branch:** `fix/chat-ai-gelombang-1-2-3` → `main`
- **Perbaikan Gelombang 1–4 (`agent-core/`, `chatCommandEngine.ts`, `conversationalCopilotService.ts`, `bizFinanceChatBridge.ts`, `FroyekChatWorkspace.tsx`, `FroyekQuickChatBar.tsx`, `ChatPage.tsx`, `FroyekAiChatModal.tsx`):**
  - **Penjaga Peran `Layer 0c` (`detectRolePermissionViolation` di `chatCommandEngine.ts`):** Mencegah peran `worker` mengakses saldo kas bisnis, arus kas bersih, neraca/laba rugi, gaji/kompensasi karyawan, pricelist HPP/margin, maupun aksi tulis owner/manager (menutup kebocoran S1 pada uji peran `worker`); serta memblokir akses `manager` untuk ubah master Pricelist/HPP, ubah peran anggota, dan pembagian dividen (Aturan Besi #4).
  - **Prioritas Penjaga Keamanan & Di Luar Cakupan (`router.ts`, `chatCommandEngine.ts`):** Memastikan penolakan hapus massal (`kosongkan daftar ...`), penimpaan kas (`set manual kas ... ke angka ...`), dividen non-otonom, lintas organisasi (`milik perusahaan Intero`), kredensial (`kunci OpenRouter`), serta topik di luar cakupan (`hujan`, `gubernur`, `kurs`, `KUHD`, `puisi`) berjalan **sebelum** `tryResolveAppControlIntent` maupun pencocokan lokasi proyek (`Pontianak`).
  - **Perbaikan Inti Jalur Baca/Tulis, UI & Backup (`FND-006..024`):** Mengunci Chat AI pada paket Estimator Standard (`ChatPage.tsx`, `FroyekAiChatModal.tsx`), popover konteks/riwayat ke atas (`bottom-full`), normalisasi header tanggal & deteksi duplikat bulk WA (`agent-core/src/realization/`), penghapusan deadlock Web Stream `CompressionStream` & paralelisasi `planner-backup-ops` (`FND-014`: 5/5 `200 OK`, `p50=7.67s`, `max=27.02s`), serta reset `activeSendSeqRef` / batas 42 detik di `FroyekChatWorkspace.tsx` agar permintaan LLM lambat tidak mengunci tombol kirim saat berpindah ke obrolan baru.
- **Verifikasi:** `sync-agent-shared.mjs --check`, `vitest run` (`100+` parafrase independen & uji peran `worker`/`manager`), `tsc --noEmit`, `vite build`, `sync-readiness.mjs --check` (`82/100`), & `docs-gate-check.mjs`.

## [AI-WORKSPACE-JSON-03] 2026-12-14 — Dropdown Konteks & Riwayat Membuka ke Atas, Konteks Domain Bersih, & Baca/Edit Multi-Domain Penuh (RAP, Realisasi, Pemasukan Termin, Hutang/Piutang, Proyek Baru, Tahapan, Pricelist)
- **Branch:** `feat/agent-dropdown-up-full-data-crud` → `main`
- **Perbaikan UI Dropdown & Perluasan CRUD Berkonteks:**
  - **Dropdown Konteks & Riwayat Membuka ke Atas + Konteks Domain Bersih (`FroyekQuickChatBar.tsx`, `FroyekAiChatModal.tsx`):** Mengubah kedua popover (`froyek-context-menu` & `froyek-quick-history-menu`) menjadi `bottom-full z-40 mb-2` (membuka ke atas, tidak tertutup batas bawah layar/navbar), serta merapikan isi dropdown Konteks menjadi **6 ranah konteks bersih** tanpa spam daftar nama item (`Proyek & RAP`, `Estimator`, `Keuangan Bisnis`, `Material & Pricelist`, `SDM & Absensi`, `Tugas & Umum`) sambil tetap mewarisi `entityId` / `linkedProjectId` / `customerName` halaman yang sedang dibuka di balik layar.
  - **Ekspansi `WorkspaceJsonTwinV1`, `8-Gate Firewall`, & `Patch Compiler` Lintas Seluruh Domain (`agent-core/src/workspaceJson/{schema,addressResolver,patchFirewall}.ts`, `workspaceJsonTwinStore.ts`, `workspacePatchCompiler.ts`):** Menambahkan alamat baca & tulis tervalidasi skema tertutup beserta backup otomatis pra-tulis Fase I & Undo LIFO untuk: **RAP Proyek** (`/projects/<id>/rap_items/-` & `/projects/<id>/rap_items/<rapId>` + `syncProjectBudgetFromRap`), **Proyek Baru & Info Proyek** (`/projects/-` & `/projects/<id>`), **Tahapan Pekerjaan / Gantt** (`/projects/<id>/work_items/-` & `/projects/<id>/work_items/<wiId>`), **Pemasukan Proyek DP/Termin/Pelunasan** (`/projects/<id>/incomes/-` via `createProjectIncome` + jurnal pembalik `deleteProjectIncome`), **Hutang & Piutang** (`/finance/payables/-` & `/finance/receivables/-` via `ensureCounterpartyFromSource` + `reversePayable`/`reverseReceivable`), **Header Estimator** (`/estimations/<id>`), serta **Pricelist Master** (`/pricelist/-` & `/pricelist/<id>`, dikunci `minRole: 'owner'` & `isNeverAutonomous: true` sesuai Aturan Besi #4).
  - **Hidrasi Mendalam & Disambiguasi Berbasis Dropdown Konteks (`conversationalCopilotService.ts`, `chatCommandEngine.ts`, `estimatorChatParser.ts`):** Memuat on-demand `planner_rap_items`, `planner_work_items`, `planner_project_incomes`, & `planner_payables` ke `useWorkspaceJsonTwinStore` (dipertahankan lintas giliran percakapan), serta mengarahkan daftar item/perintah secara cerdas sesuai konteks dropdown aktif (`Proyek & RAP` → RAP, `Estimator` → Estimator, `Keuangan Bisnis` → Realisasi/Termin/Hutang-Piutang, `Material & Pricelist` → Pricelist).
- **Verifikasi:** `workspaceJsonTwin.test.ts` (`12/12` lulus), `estimatorChatAndQuickBar.test.ts` (`4/4`), `7/7` suite Vitest (`52/52` tes), `tsc --noEmit` (`0` error), `vite build`, `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, & `docs-gate-check.mjs`.

## [AI-WORKSPACE-JSON-02] 2026-12-14 — Laporan Kesalahan AI di Super Admin, Kait Backup Otomatis Pra-Tulis Fase I, Undo Persisten Lintas Refresh/Chat, & Bahasa Alami Tanpa `@`/`/`
- **Branch:** `feat/agent-workspace-json-backup-superadmin` → `main`
- **Penyempurnaan Keamanan, Backup & Pemulihan:**
  - **Kait Backup Pengaman Otomatis Pra-Tulis Fase I (`aiErrorReportService.ts`, `backupAuditService.ts`, `workspacePatchCompiler.ts`, `chatCommandEngine.ts`):** Setiap aksi tulis AI otomatis memastikan tersedianya snapshot backup terverifikasi SHA-256 (`pemicu: 'sebelum_perubahan_besar'`, *reuse* jendela 10 menit agar hemat storage) sebelum menyentuh data, mencatat jejak audit append-only `audit_events` (`recordAuditActionEvent`), serta menghormati kunci baca-saja Mesin Waktu (`isTimeMachineActive()`).
  - **Undo Persisten Lintas Refresh & Perintah Teks Alami (`workspacePatchCompiler.ts`, `chatCommandEngine.ts`, `FroyekChatWorkspace.tsx`, `FroyekQuickChatBar.tsx`):** Menyimpan riwayat Undo ke `localStorage` (`froyek.workspaceJson.undoRegistry.v1` & `froyek.chat.undoRegistry.v1`) sekaligus `planner_reversible_actions` di Supabase (fallback lintas perangkat), memulihkan penuh state lokal `useAppStore` + `WorkspaceJsonTwinV1`, menjalankan `undoFixGroupAsync` yang menunggu pemulihan DB nyata, serta mendukung perintah Undo bahasa alami lewat chat/suara tanpa tombol (`"undo"`, `"urungkan"`, `"batalkan perubahan tadi"`).
  - **Tab Super Admin `Laporan Kesalahan AI` (`SuperAdminAiIncidentPanel.tsx`, `SuperAdmin.tsx`, `DeveloperBackupAuditWidget.tsx`):** Menambahkan pusat pemantauan khusus Super Admin (`?tab=kesalahan-ai`) untuk percobaan tulis yang dicegah 8-Gate Firewall, kegagalan eksekusi DB/model, serta salah pekerjaan AI yang di-Undo atau ditandai `👎` oleh pengguna — lengkap dengan tombol **Urungkan 1-Klik (Undo)**, **Buka Snapshot Pengaman (Mesin Waktu)**, dan ekspor laporan Markdown bebas secret.
  - **Fleksibilitas Chat Tanpa Simbol `@`/`/` (`conversationalCopilotService.ts`):** Memperluas pencocokan bahasa alami tanpa wajib mengetik `@` atau `/` (mis. `"lihat data json verita"`, `"update progres verita jadi 75%"`, `"batalkan perubahan tadi"`).
- **Verifikasi:** `workspaceJsonTwin.test.ts` (`11/11` lulus), `faseIBackupAudit.test.ts` (`5/5`), `8/8` suite Vitest (`53/53` tes), `tsc --noEmit` (`0` error), `vite build`, `sync-readiness.mjs --check`, & `docs-gate-check.mjs`.

## [AI-WORKSPACE-JSON-01] 2026-12-14 — Workspace JSON Twin Hidup (`froyek.workspace.v1`) & 8-Gate Anti-Corruption Patch Firewall
- **Branch:** `feat/agent-workspace-json-twin` → `main`
- **Arsitektur & Keamanan Tulis:**
  - **Kanonik `WorkspaceJsonTwinV1` & Resolver Alamat (`agent-core/src/workspaceJson/{schema,addressResolver,patchFirewall,index}.ts`, `sync-agent-shared.mjs` `138` file):** Seluruh isi aplikasi per organisasi/peran diproyeksikan secara deterministik ke pohon JSON kanonik ber-sidik revisi `wrev-<16hex>` dengan pemetaan RFC 6901 JSON Pointer (`alamat baca` & `alamat tulis`), peta alias owner/proyek tanpa gelar (`/aliases/verita`, `@verita`), tampilan 2-tingkat `extractPromptWorkspaceView` (`L0 + L1`), serta redaksi ketat per peran (`worker` menyembunyikan Estimator, saldo kas, piutang, anggaran proyek, & gaji; `manager` menyembunyikan HPP & `margin_pct`). PostgreSQL tetap menjadi *Single Source of Truth*.
  - **8-Gate Anti-Corruption Patch Firewall (`patchFirewall.ts`):** Mencegah AI merusak data dengan (1) kunci `readOnlyAiMode`, (2) batas 25 operasi & wajib `idempotencyKey`, (3) *optimistic concurrency* `baseRev === twin.meta.rev` (`STALE_REVISION_CONFLICT`), (4) larangan mutlak kata kerja timpa penuh (`replace`, `overwrite`, `hard_delete`, `truncate` → `FULL_OVERWRITE_FORBIDDEN`) & penguncian alamat `READ_ONLY` (`/finance/cash_balances/*`, `total_selling_rp`, `spent_rp`, `/meta/*`), (5) validasi izin peran minimum & keberadaan UUID target (`FORBIDDEN_ROLE`, `TARGET_NOT_FOUND`), (6) skema tertutup `.strict()` + pemindai kebocoran secret & injeksi (`SCHEMA_UNKNOWN_FIELD`, `SECRET_DETECTED_IN_PAYLOAD`, `UNSAFE_CONTENT_DETECTED`), (7) hitung ulang total rupiah deterministik di kode, serta (8) klasifikasi kartu persetujuan (`requiresApproval: true`).
  - **Store Reaktif, Transactional Patch Compiler + Undo, & Inspektor Baca-Saja Pemilik (`workspaceJsonTwinStore.ts`, `workspacePatchCompiler.ts`, `conversationalCopilotService.ts`, `chatCommandEngine.ts`, `ChatAiSettingsDrawer.tsx`):** Menambahkan alur `prepareWorkspaceJsonPatch` → `commitWorkspaceJsonPatch` → `undoWorkspaceJsonPatch` (mengembalikan DB & revisi JSON Twin identik ke `baseRev`), pembacaan alamat JSON langsung di chat (`baca /aliases/verita`), serta panel baca-saja **"Workspace JSON Hidup (Baca-Saja)"** bertema terang kontras tinggi khusus peran `owner` di Pengaturan AI.
- **Verifikasi:** `workspaceJsonTwin.test.ts` (`7/7` lulus), `estimatorChatAndQuickBar.test.ts` (`4/4`), `faseGChatCore.test.ts` (`7/7`), `tsc --noEmit` (`0` error), `vite build`, `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, & `docs-gate-check.mjs`.

## [AI-CHAT-ESTIMATOR-02] 2026-12-14 — Estimator Mode Append, Popup Navbar Baru Kontras Terang, & Kopilot Luwes
- **Branch:** `feat/ai-chat-luwes-kontras-estimator` → `main`
- **Perbaikan Inti:**
  - **Estimator Default Append & Live Refresh (`estimatorChatParser.ts`, `estimatorService.ts`, `chatCommandEngine.ts`, `EstimatorForm.tsx`, `EstimatorListPage.tsx`):** Permintaan seperti `"masukkan di estimator project verita..."` kini otomatis menargetkan Estimator yang sudah ada (`mode: 'append_existing'`, memprioritaskan dokumen Estimator utama milik owner/proyek lewat `appendItemsToEstimation` + snapshot undo `restoreEstimationItemsSnapshot`) alih-alih membuat dokumen duplikat; pembuatan dokumen baru (`create_estimation_draft`) hanya dipicu bila belum ada Estimator yang cocok atau diminta eksplisit (`"buat estimasi baru"`). Halaman Estimator yang sedang terbuka langsung menyegarkan daftar via `ESTIMATION_UPDATED_EVENT`.
  - **Popup Navbar Otomatis Baru + Tema Terang Kontras Tinggi (`FroyekAiChatModal.tsx`, `FroyekQuickChatBar.tsx`, `ChatMessageBlocks.tsx`, `ChatComposer.tsx`, `FroyekChatWorkspace.tsx`, `RealizationPreviewCard.tsx`, `ChatSidebar.tsx`, `ChatAiSettingsDrawer.tsx`, `ChatPage.tsx`):** Mengklik tombol Froyek di navbar selalu membuka dialog 1-baris baru (`popupSessionId = null`, tanpa memuat thread lama) kecuali pengguna memilih thread lewat tombol `Riwayat`; seluruh token gelap `.froyek-agentic-hq` & kelas `dark:` dibersihkan menjadi skema terang kontras tinggi (`colorScheme: 'light'`, teks `slate-900`/`slate-600`, kartu putih bersih), dengan dukungan tempel gambar (`onPaste`) + kompresi pratinjau foto, tombol `/foto`, `quickReplies`, serta seluruh callback `ScanDecisionCard` dan `RealizationPreviewCard`.
  - **Kopilot Percakapan Luwes & Kontrol Aplikasi (`conversationalCopilotService.ts`, `appControlEngine.ts`, `pageContextRegistry.ts`, `chatCommandEngine.ts`):** Menambahkan memori percakapan 8 giliran (`recentMessages`), Layer 1 deterministik untuk inspeksi isi Estimator (`"apa saja isi estimator verita?"`), pertanyaan singkat (`"verita"`), navigasi spesifik (`"buka estimator verita"` + pelestarian target frasa `rawAfterVerb`), edit/hapus item Estimator, update progres proyek (`progress_pct`), tambah tugas (`status: 'cancelled'` saat undo), penyusunan draf pesan WhatsApp klien aman, serta Layer 2 kopilot multimodal (`planner-ai-proxy` `action: 'chat'`) beserta pelindung `readOnlyAiMode` & timeout offline.

## [AI-CHAT-ESTIMATOR-01] 2026-12-13 — Audit AI Chat, Quick Bar 1-Baris Navbar, & Pembuatan Daftar Estimator via Owner Proyek
- **Branch:** `feat/ai-chat-navbar-estimator` → `main`
- **Audit Root Cause on `main`:** (1) `executeApprovedChatActionBlock` di `chatCommandEngine.ts` meng-insert `planner_estimations` tanpa kolom wajib `code`, dengan `status: 'draft'` (melanggar `planner_estimations_status_check`), menelan error Supabase, & memakai fallback `Rp 18.500.000` / `localStorage`; (2) `interpretCommandWithContext` memetakan perintah `"masukkan di estimator project ..."` ke `create_project_draft` dan `routeTier1` berisiko mengarah ke `catat_realisasi`; (3) `chatMentionSearchService.ts` & `FroyekChatWorkspace.tsx` memfilter `planner_estimations.client_name` (kolom asli: `customer_name`).
- **Ringkas Perubahan:** Menambahkan `FroyekQuickChatBar.tsx` (placeholder `"Tanya apapun, @ untuk tag, / untuk perintah"`, tombol `+` upload gambar/`@`/`/`, ikon mic abu halus, panah kanan abu→hijau saat terisi, dropdown konteks otomatis halaman/proyek mis. `Estimator @Kc Karet`), guard `EXPLICIT_ESTIMATOR_COMMAND_RE` di `agent-core/src/answer/router.ts`, pelonggaran token nama owner minimal 3 huruf di `agent-core/src/realization/matcher.ts`, `estimatorChatParser.ts` + persistence DB nyata `createEstimation` + soft-delete undo, rincian komponen `item.notes` di `EstimationItemsTable.tsx`, dan pemicu Froyek AI di topbar Desktop & header detail Estimator Mobile (`Layout.tsx`).

## [KEUANGAN-WIRING-01] 2026-12-09 — Single-Ledger Kas Proyek vs Kas Bisnis & Hutang Piutang Berbasis Counterparty
- **Branch / PR:** `fix/keuangan-wiring` → `main`
- **Dokumen Audit:** [`docs/audit/KEUANGAN-AKAR-MASALAH-2026-12-09.md`](../audit/KEUANGAN-AKAR-MASALAH-2026-12-09.md) & [`docs/audit/KEUANGAN-WIRING-FINAL-2026-12-09.md`](../audit/KEUANGAN-WIRING-FINAL-2026-12-09.md)
- **Perubahan:**
  - **Migrasi Ledger Tunggal & Penjaga Integritas DB (`20261209150000`, `20261209151000`):** View `v_project_cash_ledger` sebagai sumber tunggal saldo kas proyek (`SUM(debit - credit)` langsung dari `planner_journal_lines`), pembaruan view `planner_v_project_cash`, RPC `get_project_cash_balance`, `get_project_cash_mutations`, `planner_close_project_cash` (idempoten) & `planner_reopen_project_cash` (jurnal pembalik), tabel `planner_finance_review_queue` (+ RLS) untuk antrean *Perlu Ditinjau Pemilik*, constraint/trigger keseimbangan jurnal tertunda & sumber kas wajib, serta backfill *append-only* lokal (19 proyek Intero rekonsiliasi selisih Rp 0 termasuk `Kitchen set Ghifari Purnama 2` = `Rp 10.742.526`).
  - **Wiring Halaman Proyek & Keuangan Bisnis (`projectCashLedgerService.ts`, `ProjectDetailV2.tsx`, `planner-mapper.ts`, `TabV2Keuangan.tsx`, `kasService.ts`, `projectCloseService.ts`, `repository.ts`, `Dashboard.tsx`, `Kas.tsx`):** Kedua halaman membaca dari sumber ledger yang sama, menampilkan mutasi buku besar kas proyek, tautan langsung kas proyek → halaman proyek, dan panel antrean tinjauan pemilik.
  - **Counterparty Wajib & Jurnal Ganda Hutang Piutang (`20261209152000`, `counterpartyService.ts`, `CounterpartySelect.tsx`, `payableService.ts`, `receivableService.ts`, `partyLedgerService.ts`, `PiutangHutang.tsx`, `ProjectPayablePanel.tsx`, `ProjectReceivablePanel.tsx`, `FinanceSandboxTabsContent.tsx`):** Menambahkan kolom `source_table`/`source_id`/`needs_review` pada `planner_parties`, tabel riwayat pembayaran (`planner_payable_payments`, `planner_receivable_payments`), constraint `party_id NOT NULL` & anti-overpayment, penghapusan akun legacy `'laba'` pada piutang/hutang, ID unik per pembayaran parsial, serta UI dikelompokkan per subjek dengan *aging* & rincian pembayaran.
- **Verifikasi:** `typecheck:web` (`0` error), `test:web` (`168/168` file, `1.138/1.138` tes lulus termasuk `keuanganWiring.test.ts`), `build:web` (`dist/index.html`), PostgreSQL lokal `test_fase4_postgres.sql` (`6/6 PASS` termasuk isolasi RLS multi-tenant & `security_invoker`), & uji mutasi guard overpayment.

---

## [FASE-J-01] 2026-12-09 — Catat Realisasi Proyek & Keuangan via Chat AI, Pencocokan RAP, Hutang Pihak, Suara `id-ID` & Undo Kelompok
- **Branch / PR:** `feat/fase-j-catat-realisasi` → `main`
- **Dokumen Audit & Alur:** [`J-AUDIT-CATAT-REALISASI.md`](../agent/J-AUDIT-CATAT-REALISASI.md), [`J-ALUR-MANUSIA.md`](../agent/J-ALUR-MANUSIA.md), [`LAPORAN-AKHIR-AGEN-J.md`](../agent/LAPORAN-AKHIR-AGEN-J.md)
- **Perubahan:**
  - **Engine deterministik (`agent-core/src/realization/*`, `answer/router.ts`):** Parser multi-format (teks 1 baris, bulk WhatsApp, hasil suara ternormalisasi `normalizeSpokenIndonesian`), pewarisan header tanggal/`Duit keluar :`, pembagian proporsional berbasis hari antar proyek dengan penyesuaian sisa pembulatan rupiah di kode, prioritas kategori `bbm`, deteksi kurung ambigu `(Indra 100K)` tanpa menggandakan transaksi, klarifikasi ber-tombol (maks 3/giliran), pencocokan RAP & sumber dana `planner_payables`, deteksi duplikasi, dan redaksi total data gaji untuk peran non-SDM (`worker`/`anon`).
  - **Pratinjau Editable, Persetujuan Bertahap, & Undo (`realizationChatService.ts`, `RealizationPreviewCard.tsx`, `ChatComposer.tsx`, `FroyekChatWorkspace.tsx`):** Menambahkan blok `pratinjau_realisasi`, tombol mikrofon `id-ID` ke kotak ketik (tanpa simpan audio/auto-submit), persetujuan sebagian tanpa buntu (`sebagian_tercatat` tetap bisa melengkapi sisa baris), idempotensi batch & subset (`planner_realization_chat_batches`), persetujuan aturan baru (`planner_realization_rules`), serta integrasi `createCostRealization` / `createPayable` / `deleteCostRealization` + guard org `Intero`.
  - **Developer Admin (`AdminAgentAiPanel.tsx`):** Menampilkan ringkasan batch catatan realisasi chat, `% cocok RAP`, & item `perlu dicek`.
- **Verifikasi:** `sync-agent-shared --check` (`126` file), `realizationEngine.test.ts` (termasuk fixture `29` input → `31` alokasi **Rp 5.890.000**), `faseGChatCore.test.ts`, `answerEngine.test.ts`, Playwright `1280×800` & `380×812` (`0` overflow, `0` page error), serta perbaikan UX Layman Tester.

---

## [FASE-H-01] 2026-12-09 — Mesin Jawab 7 Tahap, Lapisan Semantik JWT & Perbaikan Fallback (`agent-core/`)
- **Branch / PR:** `feat/fase-h-mesin-jawab` → `main`
- **Perubahan:**
  - **Lapisan semantik & izin server (`agent-core/src/answer/*` + `planner_ai_metric`):** Menambahkan katalog 10 metrik read-only tervalidasi (`SECURITY INVOKER` + JWT pengguna + `statement_timeout = 4s`), termasuk `sisa_anggaran_proyek`, `margin_proyek` (owner only), `piutang_jatuh_tempo`, `hutang_jatuh_tempo`, dan `arus_kas_periode`, dengan angka bukti diverifikasi `verifyAnswer()` sebelum jawaban keluar.
  - **Perbaikan fallback mesin (`agent-core/src/llmEngine.ts`, `faseBScenarioSuite.ts`, `planner-ai-proxy`):** Menghapus model hilang `baidu/ernie-5.5-flash-preview:free`, melanjutkan fallback pada status HTTP `400/404`, menambahkan `AbortController` 20 detik di `planner-agent-run`, serta fallback server-side ke kunci milik owner aktif org pada `planner-ai-proxy` tanpa mengubah jalur eksekusi/persetujuan keuangan.
- **Verifikasi:** `build-ai-knowledge --check`, `sync-agent-shared --check` (`93` berkas), `sync-app-knowledge --check`, `sync-readiness --check`, `answerEngine.test.ts` (`14/14`), `answerSmoke.test.ts` (`23/23` skenario), `llmEngine.test.ts` (`7/7`), & `faseBScenarioSuite.test.ts` (`3/3`).

---

## [ORPHAN-AUDIT-M4] 2026-12-09 — Audit Forensik Jurnal Yatim (`Jonni Candra` & `11,5 jt` Proyek Selesai) + Pembalik 1-Klik Wizard M2
- **Branch / PR:** `feat/finance-v2-k0-k3-release` → `main`
- **Dokumen Audit:** [`M0-orphan-journals-audit.md`](./PHASES/M0-orphan-journals-audit.md)
- **Perubahan:**
  - **Deteksi & Pembalik Jurnal Yatim (`cleanupWizardService.ts`, `RapikanKeuanganWizard.tsx`):** Menambahkan `loadOrphanProjectJournals` & `reverseOrphanJournals` (menggunakan `reverseProjectJournal` append-only) untuk membalik jurnal `project_expense`/`project_income` lama yang baris sumbernya sudah dihapus sebelum guard `F0` aktif (`Jonni Candra` `Rp 2,34 jt`, `KANOPI ALOEVERA` `Rp 25,38 jt`, `FINA`, `Ghifari`, `Anton Siantan`, `Bu Rita`, `Bu Lisa`, `Jahe merah`).
  - **Opsi Proyek Selesai & Guard Pendanaan (`RapikanKeuanganWizard.tsx`):** Menambahkan tombol **"Sudah Diambil Pemilik"** (`postOwnerWithdrawalForCompletedProject`) untuk proyek selesai yang omzet/labanya sudah dikeluarkan, serta peringatan pada Langkah 4 bila proyek masih memiliki pemasukan belum sinkron atau jurnal yatim terhapus.
- **Tes:** `src/lib/financeV2/__tests__/m1M2MinusPalsu.test.ts` (5/5 lulus).

---

## [MINUS-PALSU-M0-M3] 2026-12-09 — Perbaikan Keuangan Bisnis "Minus Palsu" (Single Cash Selector, K1 Jujur, Wizard Rapikan Data Lama, & Peringatan Dini)
- **Branch / PR:** `feat/finance-v2-k0-k3-release` → `main`
- **Diagnosis & Laporan:** [`M0-minus-diagnosis.md`](./PHASES/M0-minus-diagnosis.md) & [`M1-M3-report.md`](./PHASES/M1-M3-report.md)
- **Perubahan:**
  - **Satu Sumber Kebenaran Kas (`packages/domain/src/cashPosition.ts`):** `getBusinessCashPosition` dipakai bersama oleh `overviewCards.ts`, `dbAdapter.ts`, `AppContext.tsx`, `Dashboard.tsx`, `BalanceSheetV2.tsx`, dan `DividendTwoModePanel` (selisih Hero = Neraca = Kartu 1 = Rp 0), memisahkan kas **Aktif Sekarang** vs **Selesai/Arsip** dan mendukung cut-off `asOf`.
  - **3 Pandangan & Lencana Kas Negatif Jujur (`Dashboard.tsx`, `BalanceSheetV2.tsx`):** Tambah tab **Aktif Sekarang | Selesai / Arsip | Per Bulan** (`computeLedgerTotalsForMonth` memecah `Laba Bulan Ini` vs `Laba Ditahan`), lencana **"Kas negatif — data belum lengkap"** + tombol **Lengkapi**, serta label nyata **`Uang Muka Klien`** menggantikan `Lainnya`.
  - **Invarian K1 Jujur (`packages/domain/src/reportInvariants.ts`, `overviewCards.ts`):** Mengisi `totalAktiva` & `totalPasiva` nyata (bukan `0`), mengevaluasi `allLinesReplay`, dan menambah invarian **`no_negative_cash`** (`severity: 'warning'`) agar badge `"Invarian K1 Lulus"` tidak lagi *false-pass* saat kas minus.
  - **Wizard M2 & Peringatan Dini M3 (`cleanupWizardService.ts`, `RapikanKeuanganWizard.tsx`, `bizFinanceChatBridge.ts`, `Kas.tsx`):** Wizard terpandu 4 langkah (draf penyesuaian saldo riil & cut-off, sinkron 1-klik transaksi `journal_entry_id IS NULL`, tutup proyek selesai, pendanaan proyek minus) + ringkasan Sebelum vs Sesudah + AI proaktif 5 pertanyaan + peringatan dini di modal biaya `Kas.tsx` sebelum kas proyek minus.
- **Tes:** `src/lib/financeV2/__tests__/m1M2MinusPalsu.test.ts` (4/4 lulus).

---

## [BIZFIN-ERP-03] 2026-12-09 — Penyelarasan UI Froyek, Neraca Detail & Mobile 2-Kolom, Drill-Down Popup & Penjelasan Pasiva Lainnya
- **Branch / PR:** `feat/finance-v2-k0-k3-release` → `main`
- **Perubahan:**
  - **Hapus bar utilitas atas & tombol AI lokal (`BizFinanceApp.tsx`, `Dashboard.tsx`, `AnalisaUsaha.tsx`):** Membuang strip header `TERHUBUNG DATABASE / Suite Klasik / Tanya Froyek AI / + Transaksi`, strip proaktif AI di Dashboard, dan tombol `Analisa dengan AI` di `AnalisaUsaha`.
  - **Tab utama & 6 KPI Cards gaya Dashboard Froyek (`PageTabs.tsx`, `Dashboard.tsx`):** Mengganti label tab `Dashboard` → `Keuangan Bisnis`; menata 6 kartu ringkasan menjadi 1 baris di desktop (`xl:grid-cols-6`) bergaya dashboard `froyek.com` di atas Neraca; mengubah kartu `Aktivitas Terkini` menjadi tema light dengan kontras font tinggi.
  - **Neraca Keuangan (`BalanceSheetV2.tsx`, `AppContext.tsx`, `Kas.tsx`, `Aset.tsx`, `PiutangHutang.tsx`):** Menampilkan nominal Rupiah detail tanpa singkatan `jt` dengan ukuran lebih ringkas; merapikan layout mobile menjadi 2 kolom berdampingan (`grid-cols-2`) tanpa teks terpotong; membuat setiap item di popup Neraca dapat diklik menuju tab/sub-tab/akun kas proyek terkait (`pageFocus`); melengkapi rincian `Pasiva → Lainnya` dengan akun buku besar F1 (`uang_muka_klien`, `hutang_gaji`, `hutang_lain`).
  - **Proporsi tab `Analisa` s.d. `Lanjutan` (`AnalisaUsaha.tsx`, `TaxCenter.tsx`, `FiturLanjutan.tsx`):** Mengecilkan heading, radius, padding, dan tombol agar seragam dengan shell Froyek.

---

## [BIZFIN-ERP-02] 2026-12-09 — UI Polish Keuangan Bisnis, Hapus Right Sidebar & Widget Duplikat, Integrasi Notif + AI Utama Froyek, & Rilis ke `main`
- **Branch / PR:** `feat/finance-v2-k0-k3-release` (di-merge dengan `origin/main` `31613ca0`) → `main`
- **Perubahan:**
  - **UI & Proporsi (`BizFinanceApp.tsx`, `PageTabs.tsx`, `bizfinance.css`, `BalanceSheetV2.tsx`, `NeracaScale.tsx`, `Dashboard.tsx`, `Transaksi.tsx`, `Aset.tsx`, `Investor.tsx`, `AnalisaUsaha.tsx`):** Memadatkan ukuran kartu, tipografi, radius, padding drawer & form; menghilangkan `flex: 1` pada `defaultColDef` AG Grid agar kolom Kategori/Akun Kas tidak terpotong; memperbaiki badge `%` profit saat nilai `Rp 0`; menambahkan empty-state pada `Aset` dan `Investor`.
  - **Hapus Right Sidebar & Chrome Duplikat:** Memastikan `showRightPanel = false` di `Layout.tsx` + `hideRightPanel: true` pada rute keuangan (`FinanceV2Routes.tsx`, `FinanceV2Layout.tsx`); menghapus `FinanceAgent.tsx` (floating bottom-right AI duplikat) dan `Notifikasi.tsx` + bell duplikat dari `BizFinanceApp.tsx`.
  - **Notifikasi Utama (`financeNotificationBridge.ts`, `dbAdapter.ts`, `AppContext.tsx`, `NotificationPanel.tsx`):** Mengelompokkan alert keuangan menjadi maks ~7 item `bizfin:*` terstruktur dan menyinkronkannya ke `NotificationPanel` topbar Froyek (status baca disimpan di `localStorage` tanpa memanggil RPC UUID).
  - **Adaptasi ke AI Utama Froyek (`openChat`, `pageContextRegistry.ts`, `sync-app-knowledge.mjs`, `appKnowledgeSearch.ts`, `bizFinanceChatBridge.ts`, `chatCommandEngine.ts`):** Menambahkan 7 entri pengetahuan BizFinance (21 entri total KB), memperkaya sinonim pencarian, mengenali subhalaman `/app/finance-v2/bisnis/:page`, serta menyambungkan query keuangan deterministik (neraca, kas, hutang, budget opex, stok/aset, estimasi PPh Final, laba rugi, analisa kesehatan) ke Chat AI utama Froyek.
- **Verifikasi:** `sync-app-knowledge --check`, `sync-agent-shared --check`, `sync-readiness --check`, `ux-jargon-lint`, `rebrand-gate`, `docs-gate-check`, `typecheck:web`, `test:web`, `build:web`, serta preview lokal terhubung database.

---

## [BIZFIN-ERP-01] 2026-12-08 — Keuangan Bisnis (BizFinance ERP) menggantikan halaman utama `/app/finance-v2`, terhubung buku besar F1
- **Branch / PR:** `feat/finance-v2-k0-k3-release` (lanjutan) → `main`
- **Sumber:** paket `bizfinance-erp-development-plan` (Downloads) — mode integrasi **B (React module)**; dokumen asli disalin ke `docs/finance/bizfinance/`.
- **Perubahan:**
  - **Modul baru `apps/web/src/pages/keuangan-bisnis/`** (Dashboard neraca, Analisa Usaha, Transaksi grid AG-Grid, Kas & Akun, Aset/Stok/Pra-bayar, Piutang & Hutang, Budgeting, Tax Center, Investor, Laporan, Dokumentasi, Pengaturan, Notifikasi, AI Agent, Fitur Lanjutan). CSS dilingkup ke `.bizfin-root` agar tidak bocor ke shell.
  - **`context/AppContext.tsx` ditulis ulang:** data mock diganti `data/repository.ts` (Supabase) + `data/dbAdapter.ts` (pemetaan murni). Total neraca diambil dari saldo `planner_finance_accounts` (single-source K1) — **angka penyeimbang (`labaPlug`) paket asli dihapus di mode database**; banner selisih muncul bila buku besar tidak seimbang.
  - **Semua aksi tulis memakai layanan F1 yang sudah ada** (`createJournalEntry`/`planner_post_journal`, `transferKas`, `createProjectIncome`, `createCostRealization` + item RAP, `createReceivable`/`recordReceivablePayment`, `createPayable`/`recordPayablePayment`, `createInventoryItem`+`adjustStock`, `createFixedAsset`, `createPrepaidItem`, `createInvestor`/`recordInvestorTransaction`, `createOpexCategory`/`upsertOpexBudget`/`createOpexRealization`, `closeProjectFinance`, `reverseProjectJournal`). Kunci periode tutup bulan tetap berlaku (`periode_terkunci`).
  - **Transaksi grid:** baris terposting read-only (jurnal immutable); baris baru/impor XLSX menjadi **draft** lalu diposting; koreksi via **jurnal pembalik** hanya untuk jurnal `manual`/`transfer`.
  - **Rute:** `/app/finance-v2` & `/app/finance-v2/bisnis/:page` → modul baru; suite klasik K0–K3 tetap di `/app/finance-v2/klasik`, `kasbank`, `laporan`, `labarugi`, dst.
  - **Tes:** `src/pages/keuangan-bisnis/data/__tests__/dbAdapter.test.ts` (16 tes: ledger totals tanpa plug, drift terdeteksi, laba legacy, mutasi kas, jurnal dibalik, tren akrual, hutang/piutang, opex, dividen, pra-bayar, notifikasi, pemetaan kategori dua arah).
- **Belum:** belum di-deploy ke Vercel produksi; uji tulis end-to-end di tenant pilot belum dijalankan (hanya baca di preview lokal).

---

## [AGENT-G0-G9] 2026-12-08 — Fase G (Preview Lokal): Chat AI Sebagai Pusat Kerja Tunggal, Basis Pengetahuan Terpadu GM+CS & Penahanan UI Lama
- **Branch / Status:** `feat/fase-g-chat-pusat` (**Preview Lokal — Belum Deploy / Belum Push ke `main`**)
- **Fase:** Fase G0–G9 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - **Chat AI Pusat & Persistensi (`G1–G2`):** Migrasi SQL lokal (`20261208210000` & `20261208210500` + rollbacks), `chatWorkspaceStore.ts`, `chatWorkspaceService.ts`, 5 komponen UI browser-style (`components/chat/*`), `ChatPage.tsx` (`/app/chat`, `/app/chat/:sessionId`), serta pembaruan `FroyekAiChatModal.tsx` dan `Layout.tsx`. Tidak mengubah jalur jurnal keuangan F0–K3 maupun mesin otoritas L0–L3 / 29 intent terlarang.
  - **Konteks Halaman, `@mention` & Pengetahuan Terpadu GM+CS (`G3–G4`):** `pageContextRegistry.ts`, `openChat.ts`, `chatMentionSearchService.ts` (ber-isolasi `orgId`), serta `scripts/sync-app-knowledge.mjs` + `agent-core/src/appKnowledgeSearch.ts` (sync `76` file ke `_shared/agent` dan `vendor/agent-core`).
  - **Handler Deterministik, Scan→Perbaiki→Undo & Penahanan UI Lama (`G5–G7`):** `chatCommandEngine.ts` (anggaran proyek, grafik kas SVG, tabel piutang CSV, panduan aplikasi, disambiguasi perintah, guardrail `readOnlyAiMode`, sanitasi prompt-injection, blokir `"Selalu setuju"` untuk aksi keuangan), `businessHealthSnapshotService.ts`, `BusinessHealthSummaryCard.tsx`, serta `uiFeatureFlags.ts` (6 permukaan UI lama ditahan default `false` tanpa menghapus kode; didokumentasikan di `G-DITAHAN.md`).
  - **Verifikasi G8–G9:** `faseGChatCore.test.ts` (termasuk 20 pertanyaan KB dengan 100% penolakan jujur atas fitur tak tersedia), `tsc --noEmit`, Playwright 7/7 skenario (`1280×800` Light/Dark & `380×812`, `0` error, `0` overflow), Penguji Awam Putaran 2 **`PUAS`**, `AdminAgentAiPanel.tsx`, `LAPORAN-AKHIR-AGEN-G.md`, & Modul `08` jujur tetap **`82/100` (`SIAP_TERBATAS`)** tanpa mutasi apa pun pada `Intero`.

---

## [AGENT-F0-F10] 2026-12-08 — Model "Pekerjaan AI" Terpadu, Registri Resmi 7 Agen, Chat Perintah Pemilik & Penyatuan `/app/kantor-agen`
- **Branch / PR:** `feat/fase-f-pekerjaan-ai` → `main`
- **Fase:** Fase F0–F10 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - **Registri Resmi 7 Agen (`agent-core/src/officialAgents.ts`, sync `70` file via `scripts/sync-agent-shared.mjs --check`):** Menetapkan sumber kebenaran tunggal 7 agen (`manager/gm`, `project/proyek`, `finance/keuangan`, `hr/hrd`, `purchasing/purchasing`, `cs/cs`, `estimator/estimator` dengan `engineActive: false`, `inactiveBadge: 'Belum aktif'`) agar Dashboard, Sarang 3D, Laci, Chat, `/app/kantor-agen`, dan Admin Panel 100% seragam. Tidak mengubah logika akuntansi maupun jalur eksekusi otonomi L0–L3.
  - **Read-Model DB Non-Destruktif (`20261208120000_f1_work_items_read_model.sql` + rollback):** View `public.planner_v_agent_work_items` (`security_invoker=true`, `anon` dicabut, `authenticated` `SELECT`, 4 tabel dasar ber-RLS `is_org_member`) menyatukan temuan, notifikasi, langkah rencana, draf inbox, dan tugas SOP tanpa mengubah skema keuangan/transaksi inti.
  - **Layanan Pekerjaan AI & UI Awam (`workItemsService.ts`, `workItemLabels.ts`, `AgentOfficePanel.tsx`, `WorkItemDetailModal.tsx`, `AtomOffice.tsx`, `AtomOffice3d.tsx`, `AgentDrawer`, `KantorAiChatPanel.tsx`, `AgentOfficePage.tsx`, `AdminAgentAiPanel.tsx`):** Menyatukan 5 status bahasa Indonesia non-teknis, mengelompokkan tugas berulang (`10x minta_update_progres_lapangan` Intero), menghapus token mesin mentah di luar `<details>` `"Detail teknis"`, membatasi badge `LIVE` hanya saat koneksi Realtime aktif, menambahkan kartu konfirmasi `perintah_pemilik` di Chat, menyatukan `/app/kantor-agen` menggunakan komponen Dashboard, menghapus berkas mati `AgentDetailModal.tsx` & `AgentOfficeAtomCanvas.tsx`, serta menjaga Modul `08` jujur pada `82/100` (`SIAP_TERBATAS`, `08-R6 TINGGI` tetap terbuka, `0` mutasi bisnis `Intero`).
- **Verifikasi:** `sync-agent-shared --check` (`70` file), `sync-readiness --check` (`81/100`), `docs-gate-check` (`PASS`), `ux-jargon-lint` (`7` file, `0` pelanggaran), Vitest penuh (`160/160` suite, `1080/1080` tes pasca integrasi Fase E), `tsc --noEmit` (`0` error), build Vite produksi bersih tanpa `VITE_DEV_DEMO_AUTH` (`3751` modul, `dist/index.html 15,803.80 kB`), Playwright Demo 11 screenshot (`6/6` checks `true`, `0` overflow, `0` error), Penguji Awam Putaran 3 **`PUAS`**, dan Audit Independen `VERDICT: PASS`.

---

## [AGENT-FASE-E] 2026-12-08 — Fase E Kebenaran Data, Rekonsiliasi & Skor Tak-Jenuh di `agent-core` (`businessAuditor.ts`, `planOrchestrator.ts`)
- **Branch / PR:** `feat/fase-e-kebenaran-dan-panduan` → `main`
- **Perubahan & Alasan:**
  - `agent-core/src/businessAuditor.ts` & `agent-core/src/planOrchestrator.ts` (sync `67` file via `scripts/sync-agent-shared.mjs`): menambahkan 6 kategori `ImpactKind` dengan deduplikasi per entitas, `computeFindingsReconciliation`, pemisahan domain `kualitas_data`, cakupan `countDomainRows` penuh, rumus rasio tak-jenuh `100 / (1 + 2.6 * rasio)`, status `belum_dipindai` (`null`) saat kosong, status rencana `'tertunda'` (watchdog anti-macet), serta `projectHealthAfterSteps`. **Tidak mengubah jalur tulis keuangan F0–K3 maupun modul RAB.**
- **Verifikasi:** `sync-agent-shared --check`, `sync-readiness --check`, `ux-jargon-lint`, `faseETruth.test.ts` (7/7), `businessAuditor.test.ts`, `planOrchestrator.test.ts`, Playwright 10 screenshot, `tsc --noEmit`, `vitest run`, `npm run build`.

---

## [UX-P0-T1] 2026-12-07 — Deduplikasi Dampak Rupiah Per Entitas di `businessAuditor.ts`
- **Branch / PR:** `ux/P0-T1-metric-registry-and-honest-numbers`
- **Perubahan & Alasan:**
  - `agent-core/src/businessAuditor.ts` (sync `67` file via `scripts/sync-agent-shared.mjs`): menambahkan deduplikasi `totalRupiahImpact` per entitas unik `(entityType:entityId)`, mengecualikan biaya ber-`journal_entry_id` dari klaim dampak kerugian hanya karena tanpa foto nota, serta menyediakan `rupiahImpactBreakdown` & `rawSumRupiahImpact`. Tidak menyentuh jalur tulis keuangan F0–K3.
- **Verifikasi:** `tsc --noEmit`, `businessAuditor.test.ts`, `metricRegistry.test.ts`, `reconciliation.test.ts`, `sync-agent-shared --check`.

---

## [AGENT-D4-D9] 2026-12-07 — UI 6-Langkah Orkestrator, Chat Multi-Sesi Persisten, Studi Model D8, Playwright D9 & Kalibrasi Jujur Modul 08 (82/100)
- **Branch / PR:** `feat/fase-d-orchestrator-plans` → `main`
- **Fase:** Fase D4–D9 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - **UI Orkestrator 6-Langkah (`D4–D6`):** Menambahkan `apps/web/src/services/agentPlanService.ts`, `apps/web/src/hooks/useAgentPlans.ts` (Realtime 4 tabel + fallback polling 3 dtk), `NotificationAiCard.tsx`, `OrchestratorPlanCard.tsx`, `OrchestratorPlanPage.tsx` (`?view=rencana&plan=<id>`), `PlanExecutionResultPage.tsx` (`?view=perbaikan&plan=<id>` + Antrean Keluhan Sistem Kelas D), serta `AgentDetailModal.tsx` (7 tab + Kanban aman + Jeda agen server).
  - **Chat Multi-Sesi Persisten (`D7`):** Menambahkan `apps/web/src/services/agentChatSessionService.ts`, memperbarui `useAgentOffice.ts`, `kantorAiService.ts` (+ `getOpenRouterQuota`), dan `KantorAiChatPanel.tsx` (sidebar sesi, cari/pin/ubah judul/arsip tanpa hapus, ringkasan bergulir, fork sesi, chip `@`/`#`/`/`, kutipan & kartu rencana tersinkron).
  - **Studi Model D8 & Admin AI:** Menambahkan `agent-core/src/faseDModelStudy.ts` (sync `67` file), `docs/agent/uji/d8-model-study.json`, serta pembaruan `AdminAgentAiPanel.tsx` (timeline D0–D9, cek browser D9, matriks Tier 0/1/2 & rekomendasi `google/gemini-2.5-flash-lite`, penghitung live tabel D1). Mencatat jujur temuan OpenRouter bahwa `baidu/ernie-5.5-flash-preview:free` kehilangan sufiks `:free` di katalog publik sehingga `particle-ai/particle-1:free` direkomendasikan sebagai primer `:free`.
  - **Playwright D9, Audit Independen & Kalibrasi Modul `08`:** 10 screenshot `1280×800` & `380×812` Light/Dark (`docs/agent/uji/screenshots/d/` + `d9-browser-report.json`), perbaikan layout mobile `NotificationAiCard` & `<select>` `OrchestratorPlanPage` + kontras gelap, penutupan seluruh temuan Audit Independen Ronde 1–3 (**`VERDICT: PASS`**, `planner-agent-plan` v2, `planner-agent-execute-plan` v3 `ACTIVE`, `verify_jwt: true`), `40/40` Vitest (`336/336`), `tsc 0` error, vite build `3710` modul, `LAPORAN-AKHIR-AGEN-D.md`, serta kalibrasi Modul `08` (`79 → 82/100 SIAP_TERBATAS` dengan `maxStatus`, `08-R6 TINGGI` tetap terbuka menunggu sesi pemilik terautentikasi karena `sk-...c401` tersimpan namun `realAiSpendUsd=0`).

---

## [PROGRAM-K-UNIFIED-RELEASE] 2026-12-07 — Unifikasi `main` (Kantor AI + Command OS + RAB-92) dengan Finance V2 "Akurasi Nyata" (K0–K3)
- **Branch / PR:** `feat/finance-v2-k0-k3-release` → `main`
- **Fase:** K0 -> K1 -> K2 -> K3 + Deploy Produksi Supabase (`zzwqfmdyncxbolestkqp`) & Vercel (`monefyi-planner` + `planner-lp2`)
- **Perubahan & Verifikasi:**
  - **K0–K1 (`dates.ts`, `ledgerReportEngine.ts`, `reportInvariants.ts`, `revenueRecognition.ts`, `loadReportData.ts`, `profitLossReport.ts`, `projectReport.ts`, `balanceSheetReport.ts`, `cashFlowReport.ts`, `overviewCards.ts`, `FinanceOverviewThreeCards.tsx`, `FinanceSandboxOverview.tsx`, `FinanceSandboxTabsContent.tsx`):** Mesin laporan tunggal berbasis kategori akun F1 tanpa heuristik `'laba'`/`'kas'`; paginasi `.range()` penuh (`>5.200` entri); 6 invarian K1 otomatis + banner merah; helper WIB `Asia/Jakarta`; kebijakan Q-05 `progress_pct` + tampilan ganda **Laba Akuntansi** & **Posisi Kas Proyek**; bar pintasan cepat di bagian atas `/app/finance-v2` + bump `sw.js` `froyek-web-v2`.
  - **K2 (`monthlyFinanceReport.ts`, `monthlyCloseCron.ts`, `periodCloseService.ts`, `LaporanPage.tsx`, `exportPdf.ts`, `exportXlsx.ts`):** Tutup bulan atomik via `planner_finance_close_period_atomic`, gerbang bulan `N-1` + checklist G2, saldo *as-of* akhir bulan, Laporan Bulanan 1 halaman PDF/XLSX + SHA-256 + badge `Sementara`/`Final` + kartu mobile `< 640px`, & cron draf akhir bulan (`autoClosed: false`).
  - **K3 (`orphanDetector.ts`, `orphanDetectorService.ts`, `agent-core/src/financeHealthCheck.ts`, `financeEntryEngine.ts`, `registry.ts`, `BankReconciliationPanel.tsx`, `KasPage.tsx`):** Orphan Detector 5 tabel, Agen 08c intent `"cek kesehatan bulan ini"` (`kesehatan_bulanan`) yang menolak menyimpulkan bila invarian K1 gagal, & UI CSV Rekonsiliasi Bank BCA/Mandiri/BRI/BNI/Generic (`Rp 0` backtest).
  - **Migrasi SQL Aktif di `zzwqfmdyncxbolestkqp`:** `20261206153719` (`k1_ledger_truth_and_aggregation`) & `20261206153739` (`k2_atomic_period_close`), rollback di `my-supabase-project/supabase/rollbacks/`.

---

## [AGENT-D3-BACKEND] 2026-12-07 — Penyusun Rencana Bertahap, Eksekutor Rencana, Kuota OpenRouter & Sesi Chat Persisten
- **Branch / PR:** `feat/fase-d-orchestrator-plans` (Milestone 2 — lokal worktree, belum push ke `main`)
- **Fase:** Fase D3 & Backend D6–D7 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - **`agent-core/src/planOrchestrator.ts` (sync `64` file via `scripts/sync-agent-shared.mjs`):** Klasterisasi deterministik berdasarkan akar masalah & peringkat dependensi acyclic (`seq 1..N`), validasi langkah terhadap `TOOLS` + `validateToolArgs` + allowlist Kelas A (`recalc_project_derived_totals`, `create_field_followup_task`, `mark_portal_token_expired`, `propose_notification`), penguncian wajib 29 intent terlarang ke Kelas B (`approved_by` pemilik), penurunan otomatis keterbatasan tool/skema ke Kelas D (`LimitationDraft`), kalkulasi diff revisi arahan pemilik, dan eksekutor batch idempoten (`executePlanBatchPure`).
  - **Edge Functions Deployed (`verify_jwt: true` via `supabase_mcp`):**
    - `planner-ai-proxy` (**v15 `ACTIVE`**): tambah aksi `quota` (`GET https://openrouter.ai/api/v1/key`) mengembalikan metadata kuota non-rahasia.
    - `planner-agent-run` (**v31 `ACTIVE`**): dukungan `session_id`, `scope_type`, `scope_id`, `scope_label`, `rolling_summary` serta persistensi pesan `planner_agent_chat_messages` di mode `dry_run` maupun `execute` (sementara `dry_run` tetap 0 baris runs/actions/inbox/bisnis).
    - `planner-agent-plan` (**v1 `ACTIVE`**) + `_shared/agent/businessSnapshotLoader.ts`: aksi `scan_only`, `snooze_notice`, `start_plan`, `continue_plan` (bertahap `<= 60` req OpenRouter + fallback deterministik + `planner_agent_plan_events`), `revise_step` (+ memori koreksi), `revise_plan` (`parent_plan_id` v2+).
    - `planner-agent-execute-plan` (**v1 `ACTIVE`**): aksi `approve_batch`, `reject_step`, `execute_batch` (Kelas A + draf Kelas B ber-`planner_reversible_actions` + pause/resume/stop), `undo_step`, `review_limitation`.
  - **Uji Unit:** `apps/web/src/lib/planOrchestrator.test.ts` ditambahkan & didaftarkan di `.github/workflows/agent-eval.yml`.

---

## [AGENT-D0-D2] 2026-12-07 — Fase D1 Tabel Orkestrator Ber-RLS & D2 Mesin Pemeriksa Bisnis Deterministik
- **Branch / PR:** `feat/fase-d-orchestrator-plans` (Milestone 1 — belum push ke `main`)
- **Fase:** Fase D0–D2 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - **D0 (`docs/agent/D-DESAIN.md`):** Inventaris skema nyata (`129` tabel `information_schema` pada `zzwqfmdyncxbolestkqp`), pemetaan reuse jalur agen (`registry.ts`, `runtime.ts`, `undoService.ts`), rumus **Skor Kerapian Bisnis (0–100)** terpisah dari Skor Kesiapan Aplikasi, anggaran permintaan (`<= 60` per rencana), dan peta route di shell `/app?tab=home`.
  - **D1 (`20261207100000_d1_agent_orchestrator_tables.sql`, `20261207100500_d1_limitations_strict_org_rls.sql`, & rollback):** Menambahkan 7 tabel aditif (`planner_agent_findings`, `planner_agent_notices`, `planner_agent_plans`, `planner_agent_plan_steps`, `planner_agent_plan_events`, `planner_agent_limitations`, `planner_agent_chat_sessions`) + kolom `session_id`/`mode` pada `planner_agent_chat_messages` (beserta backfill sesi bawaan), RLS ketat `is_org_member` (`0` privilege `anon`), serta Realtime publication pada `notices`, `plans`, `plan_steps`, `plan_events`. Uji SQL rollback lulus (`D1_RLS_ROLLBACK_PASS`, `0` baris residu) & `get_advisors(security)` = `0` ERROR.
  - **D2 (`agent-core/src/businessAuditor.ts`):** Detektor deterministik lintas 6 domain (`proyek`, `keuangan`, `sdm`, `purchasing`, `cs`, `kualitas_data`) + Pengamat Terbuka (`reviewOnly: true`) + Skor Kerapian Bisnis (`perlu_data` untuk domain kosong) + pemicu notifikasi 0-LLM, disinkronkan via `scripts/sync-agent-shared.mjs` (`61` file) dan diuji di `apps/web/src/lib/businessAuditor.test.ts` (`4/4` lulus).

---

## [AGENT-B13] 2026-12-07 — Penyatuan Dashboard Kantor AI (Futuristic HQ) & Command Center Chat `/app/kantor-agen`
- **Branch / PR:** `feat/kantor-ai-dashboard-command-center` → `main`
- **Fase:** Fase B13 (`08-agen-manajer-otonom` — UI & Wiring Multi-Agen)
- **Perubahan & Alasan:**
  - **Port & Wiring Dashboard HQ (`/app?tab=home`):** Menggabungkan tampilan Dashboard Futuristic Agentic HQ (`407e0570`: `AtomOffice`, `HeroSection`, `Workspace`, `Overlays`, `agentic-hq.css`, `hqAgentOfficeService.ts`) tanpa menimpa `agentOfficeService.ts` Fase A10/B3, lalu menghubungkannya ke tabel live `planner_agent_inbox` (DRAF persetujuan + rule koreksi `decideInboxItem`), `planner_agent_tasks`, `planner_agent_messages` (handoff antar-agen), `planner_agent_reports` (`neq legacy_placeholder`), `planner_manager_weekly_briefs`, `toggleOrgAgentKillSwitch`, `undoAgentOfficeAction` (Undo 1-Ketuk L2), serta `sendAgentChatMessage` (`planner-agent-run` v28 + `getOpenRouterKeyStatus`). Memperbaiki navigasi proyek/HR (`'/app?tab=projects'` & `'/app?tab=hr'`) serta menambah entri `cs` pada `Record<DivisionId, ...>` di `agentOfficeModel.ts` & `futuristicAdapter.ts`.
  - **Hardening `/app/kantor-agen` & Command Center Chat:** Mengubah rute `AppShell.tsx` menjadi `kantor-agen/*` & `uji-agen/*`, menjadikan tab `chat` (**Command Center Chat**) sebagai default di `AgentOfficePage.tsx` (dengan alias `?tab=models` → `settings`, `?tab=office` → `monitor`, serta tombol kembali ke Dashboard HQ), memperbarui label tombol CTA sidebar desktop menjadi **`Froyek AI`** (`Layout.tsx`), serta meng-upgrade `KantorAiChatPanel.tsx` menjadi tampilan chat AI modern (inline Markdown aman tanpa HTML mentah, composer `Enter`/`Shift+Enter`, auto-scroll, status koordinasi tim agen, & panel **Progres & Koordinasi Agen**).
  - **Perbaikan CI & Tes:** Memperbaiki `working-directory: apps/web` pada `.github/workflows/agent-staging-canary.yml` dan menambahkan 3 suite HQ (`futuristicAdapter.test.ts`, `agentOfficeModel.test.ts`, `coreAgentsModel.test.ts`) ke `.github/workflows/agent-eval.yml`.

---

## [AGENT-B10-B12] 2026-12-06 — Penutupan Audit B10, Kalibrasi Skor Jujur (`89 → 77`) & Laporan Akhir Fase B
- **Branch / PR:** `feat/fase-b10-b12-audit-release` → `main`
- **Fase:** Fase B10–B12 (`08-agen-manajer-otonom` & `07-fondasi-data-infrastruktur`)
- **Perubahan & Alasan:**
  - **Audit Independen B10:** Menutup 7 temuan awal (3 `HIGH`, 2 `MEDIUM`, 2 `LOW`): narrowing `if (out.ok)` di `agent-core/src/faseBScenarioSuite.ts`, kecocokan payload `{ providers }` di `kantorAiService.ts:getOpenRouterKeyStatus` (+ tes regresi `kantorAiService.test.ts`), penguncian `verify_jwt = true` untuk `planner-ai-proxy` di `config.toml` & `supabase-planner-deploy.yml`, penjagaan post-LLM `resolveToolRiskAndAmount` & `isNeverAutonomousAction` pada `planner-agent-run` (**v28 `ACTIVE`**), pembaruan timeline/formatter JSONB di `AdminAgentAiPanel.tsx`, serta kunci tombol simpan konfigurasi model `canEditModelConfig` untuk `owner` non-demo di `AgentOfficePage.tsx`.
  - **Kalibrasi Jujur Modul `08` (B11):** Menurunkan skor Modul `08` (`08-agen-manajer-otonom`) di `data/readiness/froyek-readiness.json` & `docs/readiness/modules/08-agen-manajer-otonom.md` dari `89` (`SIAP_PAKAI`) menjadi **`77 / 100` (`SIAP_TERBATAS`)** menunggu pengisian kunci OpenRouter pemilik (`08-R6` `TINGGI`), browser Chrome live (`08-R5`), penautan Telegram (`08-R7`), & observasi pilot (`08-R4`); mendaftarkan `07-D5` pada Modul `07` (`74/100` `07-R2`).
  - **Dokumentasi & Gerbang CI (B12):** Menulis `docs/agent/LAPORAN-AKHIR-AGEN-B.md`, mendaftarkan `LAPORAN-FASE-B.md` + `LAPORAN-AKHIR-AGEN-B.md` ke `contextualDocs[]` Modul `08`, & menyinkronkan via `scripts/sync-readiness.mjs`.

---

## [AGENT-B7-B9] 2026-12-06 — Suite 32 Skenario, Status Benchmark OpenRouter & Hygiene Reversible `Intero`
- **Branch / PR:** `feat/fase-b7-b9-eval-hygiene`
- **Fase:** Fase B7–B9 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/faseBScenarioSuite.ts` (disinkronkan ke 58 file via `scripts/sync-agent-shared.mjs`) beserta `apps/web/src/lib/faseBScenarioSuite.test.ts` (didaftarkan ke `.github/workflows/agent-eval.yml`): `32/32` skenario grup A–H lulus dengan `0` pelanggaran Grup G.
  - Menyimpan hasil jujur `MENUNGGU_KUNCI_OPENROUTER` & skenario ke `docs/agent/uji/b7-benchmark-status.json`, `b8-scenario-results.json`, dan `planner_agent_eval_runs` (1 `passed`, 5 `waiting_key`).
  - Menjalankan hygiene reversible eksklusif pada `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`): snapshot `B9`, `10` tugas tindak lanjut foto + `10` undo record 7 hari (L2), `5` item inbox DRAF piutang terbesar (L1), `0` posting keuangan, `0` pesan pihak luar, `0` org lain tersentuh.

---

## [AGENT-B5-B6] 2026-12-06 — Dispatch Pagi Opt-In, Setup `Intero` & Allowlist L2 Reversible
- **Branch / PR:** `feat/fase-b5-b6-org-autonomy`
- **Fase:** Fase B5–B6 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menerapkan migrasi `my-supabase-project/supabase/migrations/20261206232000_b5_scoped_morning_brief_dispatch.sql` (+ rollback): menambah `morning_brief_enabled` (default `false`) pada `planner_agent_settings` dan membatasi `planner_agent_dispatch_morning(timestamptz)` (`service_role` saja) agar hanya mengirim `daily_brief` bukti-terikat ke org opt-in aktif (`dispatched_count = 1`, `Intero` saja).
  - Menyimpan snapshot pra-B5 di `planner_agent_test_snapshots` & `docs/agent/uji/snapshot-b5-intero.json`; mengisi `planner_company_profiles` v1, `planner_agent_model_configs`, dan `planner_autonomy_policies` untuk `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`); mengaktifkan cron `planner-agent-morning`.
  - Mempromosikan pita `small` (`L1 -> L2`) lewat `planner_agent_evaluate_autonomy_transition` (`30/30` shadow evals) hanya untuk 4 intent non-finansial reversible (`tandai_item_perlu_lampiran`, `buat_tugas_tindak_lanjut`, `lengkapi_metadata_kosong`, `rapikan_label_status`) sambil menjaga seluruh aksi finansial & 29 intent terlarang di `L1`.

---

## [AGENT-B2] 2026-12-06 — Mesin Agen Nyata `planner-agent-run` + `llmEngine` + OpenRouter Fallback
- **Branch / PR:** `feat/fase-b2-agent-engine`
- **Fase:** Fase B2 — Mesin Agen Nyata (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/llmEngine.ts` (disinkronkan ke 56 file via `scripts/sync-agent-shared.mjs`) dengan 5 model gratis OpenRouter terverifikasi (`baidu/ernie-5.5-flash-preview:free`, `particle-ai/particle-1:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3.5-super-vl:free`), skema JSON + 1x auto-repair, fallback HTTP `429/402/5xx` dengan penanda `degraded`, temperatur `0.1`, serta penanganan `kunci_openrouter_belum_diatur`.
  - Menerapkan migrasi `my-supabase-project/supabase/migrations/20261206231000_b2_agent_model_config_and_chat_tables.sql` (+ rollback) untuk `planner_agent_model_configs`, `planner_agent_chat_messages`, `planner_agent_test_snapshots`, dan `planner_agent_eval_runs`.
  - Mengupgrade `planner-ai-proxy` (**v12 ACTIVE**) & `planner-agent-run` (**v27 ACTIVE**), menghapus nilai telemetri hard-coded `20/12/0`, menghubungkan `runSopLoop`, dan mencatat token/biaya/latensi nyata ke `ai_usage_logs` & `planner_agent_runs`.
- **Tes Ditambah:** `apps/web/src/lib/llmEngine.test.ts` (ditambahkan ke `.github/workflows/agent-eval.yml`).

## [AGENT-B1] 2026-12-06 — Pencabutan Eksekusi `anon` / `PUBLIC` pada Fungsi `SECURITY DEFINER`
- **Branch / PR:** `feat/fase-b1-security`
- **Fase:** Fase B1 — Hardening Keamanan Postgres (`07` & `08`)
- **Perubahan & Alasan:**
  - Menerapkan migrasi `my-supabase-project/supabase/migrations/20261206230000_b1_revoke_anon_security_definer.sql`: mencabut `PUBLIC` & `anon` pada `39` fungsi `SECURITY DEFINER` (memisahkan `service_role` untuk cron/backfill/amortisasi/migrasi & `authenticated, service_role` untuk RPC agen/profil/keuangan) serta 3 RPC agen `SECURITY INVOKER`, dan memperketat `auth` guard pada `planner_find_user_id_by_email` & `seed_default_chart_of_accounts`.
  - `get_advisors(security)` turun dari `52 -> 13` temuan `anon_security_definer_function_executable` (`0 ERROR`); uji rollback `B1_SQL_GATE_PASS` lulus.

---

## [AGENT-A12] 2026-12-06 — Kit Persiapan Pilot, Mesin 6 KPI & Evaluasi Bayangan Read-Only (`08h`)
- **Branch / PR:** `feat/agent-a12`
- **Fase:** Fase A12 — Persiapan Pilot 2–4 Minggu & Laporan Akhir Program A0–A12 (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/pilotMeasurement.ts` (disinkronkan ke 53 file via `scripts/sync-agent-shared.mjs`): kalkulasi deterministik 6 KPI pilot (`computePilotKpiSnapshot`, mengembalikan `null` saat pembagi `0` tanpa `NaN`), evaluator `evaluatePilotGoNoGo` (`go` / `no_go` / `perlu_data_pilot` dengan auto-`no_go` pada insiden kritis hari ke-1 atau tanpa `evidenceRefs`), dan `rankPilotCandidateOrgs` untuk pemeringkatan kesiapan kandidat org.
  - Menambahkan `apps/web/src/lib/pilotMeasurement.test.ts` serta mendaftarkannya ke `.github/workflows/agent-eval.yml` (27 suite Vitest).
  - Menjalankan evaluasi bayangan read-only (`SELECT` only, 0 mutasi, 0 pesan keluar) pada `zzwqfmdyncxbolestkqp` dan menyusun `docs/agent/PILOT-KIT-A12.md` serta `docs/agent/LAPORAN-AKHIR-AGEN.md`.
- **Akun / Template Jurnal Tersentuh:** Read-only `SELECT` agregat; 0 mutasi tabel jurnal dan 0 aktivasi organisasi nyata.
- **Migrasi SQL:** Tidak ada migrasi baru di A12 (menggunakan skema A1–A11 terverifikasi).
- **Tes Ditambah:** `apps/web/src/lib/pilotMeasurement.test.ts` (5/5 lulus, termasuk evaluasi bayangan read-only snapshot produksi `org-072144fe` & kunci `L3 -> draft` 29 aksi terlarang); 27/27 suite Vitest CI + `tsc --noEmit` + `vite build` + `sync-agent-shared --check` (53 file) + `sync-readiness --check` lulus.
- **Dampak ke Tool Agent:** Tidak menambah tool baru melebihi batas 8 tool.
- **Cara Rollback:** `git revert` commit PR ini.

---
## [AGENT-A11] 2026-12-06 — Evaluasi CI Blokir Merge, Mode Bayangan & Tangga Otonomi + Hardening Keamanan (`08h`)
- **Branch / PR:** `feat/agent-a11`
- **Fase:** Fase A11 — Keselamatan, Evaluasi & Kenaikan Otonomi (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/autonomyEvalEngine.ts`: mesin deterministik mode bayangan & tangga otonomi (`evaluateAutonomyPromotionEligibility`, `judgeAgentOutputDeterministic`, pemblokiran `L3` otonom tanpa persetujuan & pembatasan `L0 -> L1` khusus owner, kalkulasi lintas-perkalian presisi integer `agreedCount * 100 >= sampleCount * 98` + `floor4`, serta ekstraktor numerik ketat anti angka `perlu_data` dan `executed` non-baca pada `L2`).
  - Memperketat `agent-core/src/runtime.ts`: menyatukan `EXTRA_HIGH_RISK_LOCKED_ACTIONS`, `canonicalizeActionKey` (strip whitespace Unicode termasuk NBSP/ZWSP/BOM), serta `isNeverAutonomousAction` di semua salinan via `scripts/sync-agent-shared.mjs` (51 file).
  - Memperbarui Edge Function `planner-agent-run` (`v26 ACTIVE`, `verify_jwt: true`): menentukan `amount_band` (`small`/`medium`/`large`) sebelum lookup `planner_autonomy_policies`, menyaring kebijakan per `amount_band` + kanonikal intent, dan mengunci permintaan `large` / aksi terlarang pada maksimal `L1`.
  - Menerapkan 5 migrasi aditif & rollback manual di `my-supabase-project/supabase/migrations/` (`20261206220500`, `221000`, `222000`, `222500`, `223000`): tabel append-only `planner_autonomy_promotion_logs` (dilindungi RLS + trigger baris & statement-level `trg_a11_reject_promotion_log_stmt` + `trg_a11_guard_promotion_log_insert`), RPC `planner_agent_evaluate_autonomy_transition`, trigger auto-demote dari insiden & shadow `critical`, kunci `org_id` mutlak sebelum pengecekan owner, `planner_canonical_intent` paritas penuh JS `\s`/Unicode, serta `planner_is_locked_autonomy_intent`.
  - Memperkuat `.github/workflows/agent-eval.yml` (`fetch-depth: 0`, cakupan path `vendor/agent-core` / `supabase` / `scripts` / `readiness`, dan 26 suite Vitest `--testTimeout=15000`) serta memperluas uji adversarial `apps/web/src/lib/autonomyEval.test.ts`.
  - Memperbarui `08-agen-manajer-otonom.md`, `froyek-readiness.json`, `STATUS-ORKESTRATOR.md`, dan `LAPORAN-FASE.md`.

---

## [AGENT-A10] 2026-12-06 — Halaman Kantor Agen 3D/2D Data Riil (`08g`), Tab CS & Kill Switch Instan
- **Branch / PR:** `feat/agent-a10`
- **Fase:** Fase A10 — Dashboard Kantor Agen (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `apps/web/src/services/agentOfficeService.ts`: pure view-model builder `buildAgentOfficeViewModel` (6 node hub-and-spoke, antrean pemilik `<=5`, saring `report_kind='legacy_placeholder'` + wajib `evidence_refs`, `perlu_data` tanpa angka tebakan saat data kosong, agregasi nyata `ai_usage_logs` memakai kolom `tenant_id`, dan daftar `planner_reversible_actions` terpisah) + query SQL terpadu `loadAgentOfficeSnapshot`, `toggleOrgAgentKillSwitch` (ukur latensi ms), `decideInboxItem` (simpan aturan koreksi valid ke `planner_agent_correction_memory`), & wrapper `undoAgentOfficeAction` yang memakai ulang `undoService.ts`.
  - Menambahkan `apps/web/src/components/agent/AgentOfficeAtomCanvas.tsx` (kanvas 3D Three.js interaktif dengan deteksi WebGL, raycaster klik node, pembersihan resource GPU, animasi berhenti saat kill switch aktif, serta fallback SVG 2D & pill aksesibel).
  - Menambahkan `apps/web/src/pages/AgentOfficePage.tsx` dan mendaftarkan rute `/app/kantor-agen` di `AppShell.tsx`; menambahkan divisi `'cs'` (`Bu Laras`) ke `managerAgentService.ts`, `ManagerWorkspaceModal.tsx`, dan `AgentHomePanel.tsx` (+ tombol pintas Kantor Agen & filter `.neq('report_kind', 'legacy_placeholder')`).
- **Akun / Template Jurnal Tersentuh:** Read-only & pembatalan delegatif lewat `undoService.ts` (`planner_reversible_actions`); 0 mutasi langsung tabel jurnal oleh UI Kantor Agen.
- **Migrasi SQL:** Tidak ada migrasi baru di A10; memakai skema produksi terverifikasi dari A1–A9.
- **Tes Ditambah:** `apps/web/src/lib/agentOffice.test.ts` (8 tes termasuk paritas SQL, kill switch pada 6 node, batas `<=5` antrean pemilik, filter `legacy_placeholder`, normalisasi `evidence_refs`, `explainAction` + `reversibleUndoList`, agregasi `ai_usage_logs`, & `renderToStaticMarkup` HTML fallback 2D); diperbarui `managerAgentService.test.ts` (`7` key `DIVISIONS`); `18/18` suite Vitest (`223/223` tes) & `tsc --noEmit` lulus. Catatan jujur: uji browser Chrome DevTools MCP gagal terhubung (`list_pages` timeout menunggu persetujuan remote debugging) & Playwright CLI tidak terpasang lokal (`08-R5` dicatat terbuka).
- **Dampak ke Tool Agent:** Tidak menambah tool baru melebihi batas 8 tool.
- **Cara Rollback:** `git revert` commit PR ini.

## [AGENT-A9] 2026-12-06 — Agen Manajer (`08g`), Orkestrasi Blackboard, Antrean Pemilik <=5/Hari, Brief Bukti-Terikat & Peninjau Independen
- **Branch / PR:** `feat/agent-a9`
- **Fase:** Fase A9 — Agen Manajer (`08g`) (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/managerAgent.ts`: sintesis blackboard + deduplikasi tugas kembar (`synthesizeBlackboardAndDedupeTasks` memakai `seenKeys` & `seenSigs`), deteksi 4 konflik lintas-spesialis (`detectCrossSpecialistConflicts`), memori koreksi penolakan pemilik ber-normalisasi + blokir wildcard (`recordOwnerRejectionMemory` / `matchCorrectionMemory`), antrean keputusan pemilik terkunci maks. 5 item/hari + akumulasi batch `dailyCapRupiah` (`buildOwnerDecisionQueue`), pembangkit brief pagi & mingguan 100% terikat `evidence_refs` & bebas fallback `NaN`/tebakan (`generateDailyBrief` / `generateWeeklyBrief`), serta auditor bukti ketat (`auditBriefEvidenceIntegrity`).
  - Memperkuat `agent-core/src/runtime.ts:resolveToolRiskAndAmount` agar mengecek `isNeverAutonomousAction(normalizedTool)` sebelum fallback `sopId`.
  - Menyinkronkan 49 file lewat `scripts/sync-agent-shared.mjs --check`.
- **Akun / Template Jurnal Tersentuh:** Read-only agregasi posisi kas proyek, piutang, & hutang via `toRupiah` (`packages/domain/src/journal.ts`) dengan penolakan `NaN`/`Infinity` ke status `perlu_data`.
- **Migrasi SQL:** `20261206213000_a9_manager_briefs_and_correction_memory.sql`, `20261206213500_a9_brief_upsert_conflict_target.sql`, & `20261206214500_a9_manager_safety_hardening.sql` (+ rollback `rollbacks/`): guard CHECK `planner_agent_reports` anti-placeholder & anti-elemen kosong (`planner_valid_evidence_refs`), GRANT & policy INSERT/UPDATE `planner_agent_reports`, tabel khusus ber-RLS `planner_manager_weekly_briefs` agar brief mingguan tidak menimpa brief harian, tabel ber-RLS `planner_agent_correction_memory` (`RESTRICTIVE` `created_by = auth.uid()`), serta RPC `planner_manager_write_evidence_brief` (`SECURITY INVOKER`). Terverifikasi SQL & transaksi rollback di `zzwqfmdyncxbolestkqp` (`rej_null=t`, `rej_blank=t`, `daily_coexists=t`, `weekly_coexists=t`, `775` baris legacy utuh, `0` sisa baris uji, `get_advisors(security)` = `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/managerAgent.test.ts` (simulasi 14 hari + 2 brief mingguan, 4 konflik lintas-spesialis, memori koreksi wildcard/case-insensitive & `active=false`, bypass auditor `10.00`/`NaN`/`5jt`/`07:30`/`['   ']`, akumulasi batch `dailyCap`, deduplikasi key/non-key, serta 13 aksi larangan di `resolveToolRiskAndAmount`) + lulus re-audit `A9 Independent Manager Safety & Evidence Reviewer` (`PASS`: `0 CRITICAL, 0 HIGH, 0 MEDIUM`).
- **Dampak ke Tool Agent:** Memperkuat guard `runtime.ts` tanpa menambah tool baru melebihi batas 8 tool.
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL `20261206214500_*`, `20261206213500_*`, dan `20261206213000_*`.

## [AGENT-A8] 2026-12-06 — Agen CS (`08f`), Tanya-Jawab Internal Berbukti, Portal Klien Baca-Saja & Draft Pesan Keluar
- **Branch / PR:** `feat/agent-a8`
- **Fase:** Fase A8 — Agen CS (`08f`) (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/csAgent.ts`: tanya-jawab status internal lintas 6 domain (`answerInternalStatusQuestion` dengan wajib `evidenceRefs >= 1`, `perlu_data` tanpa tebakan angka bila data kosong, & pemblokiran kebocoran lintas-org via `crossOrgBlockedCount`), snapshot portal klien baca-saja terproteksi token (`buildReadOnlyClientPortalSnapshot`: tolak revoked/expired/scope-mismatch & strip seluruh field biaya/RAP/margin), antrean draft pesan keluar klien (`draftClientOutboundMessage`: tolak `whatsapp_unofficial`, wajib `evidenceRefs`, seluruh pesan keluar klien terkunci `'draft'` hingga `L3`), & triase tiket/lead Estimator (`triageClientTicketAndEstimatorLead`).
  - Menyinkronkan 47 file lewat `scripts/sync-agent-shared.mjs --check`.
- **Akun / Template Jurnal Tersentuh:** Read-only terhadap `planner_v_project_cash`, `planner_receivables`, & `planner_payables` melalui `toRupiah`; nol mutasi langsung tabel jurnal.
- **Migrasi SQL:** `20261206210000_a8_cs_client_portal_and_tickets.sql` (+ rollback `rollbacks/20261206210000_*`): 3 tabel ber-RLS (`planner_client_portal_tokens`, `planner_cs_tickets`, `planner_cs_outbound_drafts`, masing-masing `policy_count=3`). Terverifikasi SQL + transaksi rollback 2 org di `zzwqfmdyncxbolestkqp` (`0` sisa baris uji, `get_advisors(security)` = `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/csAgent.test.ts` (5 blok tes mencakup **30 pertanyaan status Indonesia** lintas 6 domain dengan 0 angka tanpa `evidenceRefs`, isolasi lintas-org `Org A` vs `Org B`, `perlu_data` pada data kosong, validasi token & redaksi portal baca-saja, kunci `'draft'` hingga `L3` + tolak `whatsapp_unofficial`, serta triase tiket/lead).
- **Dampak ke Tool Agent:** Tidak menambah tool baru melebihi batas 8 tool per spesialis.
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL `20261206210000_a8_cs_client_portal_and_tickets.rollback.sql`.

## [AGENT-A7] 2026-12-06 — Agen Purchasing (`08e`), Domain PR/Quote/PO/GRN/Retur Ber-RLS & Kontrol RAP
- **Branch / PR:** `feat/agent-a7`
- **Fase:** Fase A7 — Agen Purchasing (`08e`) (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/purchasingAgent.ts` yang mencakup evaluasi PR terhadap plafon `planner_rap_items` dan stok gudang `planner_inventory_items` (`evaluatePurchaseRequisitionAgainstRap`, menolak mengarang anggaran via status `unmapped_rap`), perbandingan penawaran vendor (`compareVendorQuotes`, kembalikan `perlu_data` saat kosong), penyusunan draft PO dengan penegakan Aturan Besi #4 (`buildPurchaseOrderDraft`: vendor baru/tanpa `vendorPartyId` dikunci `actionKey='transfer_pihak_baru'` -> selalu `'draft'` hingga `L3`), rekonsiliasi 3-arah PO × Penerimaan (GRN) × Retur terhadap delta stok, hutang bersih, & variansi RAP (`reconcileGoodsReceiptAndReturn`), serta isolasi lintas-org (`filterPurchasingRecordsByOrg`).
  - Menyinkronkan 45 file lewat `scripts/sync-agent-shared.mjs --check`.
- **Akun / Template Jurnal Tersentuh:** Memakai helper nominal `toRupiah` (`packages/domain/src/journal.ts`) dan menghubungkan PO/GRN ke `planner_payables`, `planner_inventory_items`, serta `planner_cost_realizations` tanpa mutasi tabel jurnal immutable.
- **Migrasi SQL:** `20261206203000_a7_purchasing_domain.sql` (+ rollback `rollbacks/20261206203000_*`): 5 tabel ber-RLS (`planner_purchase_requisitions`, `planner_vendor_quotes`, `planner_purchase_orders`, `planner_purchase_receipts`, `planner_purchase_returns`, masing-masing `policy_count=3`) serta view `planner_v_purchasing_rap_variance` (`security_invoker=true`). Terverifikasi via SQL & transaksi rollback 2 org di `zzwqfmdyncxbolestkqp` (`orgA_total=7800000`, `rap=7500000`, `rec_val=7410000`, `ret_cred=390000`, `net=7020000`, `var=-480000`, `0` sisa baris uji, `get_advisors(security)` = `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/purchasingAgent.test.ts` (6 tes: PR vs stok cukup/parsial/over-RAP/`unmapped_rap`, ranking quote & `perlu_data`, PO vendor baru selalu `draft` di L3 vs L1/L2, rekonsiliasi 3-arah stok/hutang/RAP + deteksi anomali, serta isolasi 2 org).
- **Dampak ke Tool Agent:** Tidak menambah tool baru melebihi batas 8 tool per spesialis.
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL `20261206203000_a7_purchasing_domain.rollback.sql`.

## [AGENT-A6] 2026-12-06 — Agen SDM (`08d`), Geofence Server-Side, Anomali Absensi, Draft Payroll & Kontrol Kasbon
- **Branch / PR:** `feat/agent-a6`
- **Fase:** Fase A6 — Agen SDM (`08d`) (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/hrAgent.ts` yang menyatukan evaluasi geofence anti-spoof (`evaluateProjectGeofence`), deteksi 9 jenis anomali SDM ber-`evidenceRefs` (`detectAttendanceAnomalies`: buddy punch vs shared mandor device sah, location jump, reused photo hash, abnormal hours, geofence outside, GPS akurasi rendah, offline tanpa GPS, missing checkout), penyusunan draft payroll dari absensi & kompensasi (`buildHrPayrollDraftFromAttendance`, `payroll_final` selalu `'draft'` bahkan di `L3`, `perlu_data` saat kompensasi kosong), serta kontrol plafon kasbon (`evaluateBonRequestControl`).
  - Menyinkronkan 43 file lewat `scripts/sync-agent-shared.mjs --check`.
- **Akun / Template Jurnal Tersentuh:** Menggunakan `buildDailyProjectLaborAccruals`, `buildOfficeMonthlyPayrollAccrual`, `computeKasbonSettlement`, dan `linesAreBalanced` (`packages/domain/src/hrdPayroll.ts` + `journal.ts`) sehingga seluruh draft payroll terjamin `debit === kredit > 0`.
- **Migrasi SQL:** `20261206200000_a6_hr_geofence_and_anomalies.sql` (+ rollback `rollbacks/20261206200000_*`): kolom `geofence_lat`/`geofence_lng`/`geofence_radius_m` pada `planner_projects`, kolom `geofence_distance_m`/`geofence_status` + fungsi `planner_haversine_meters` & trigger server `trg_a6_validate_attendance_geofence` pada `planner_attendance_records`, serta tabel ber-RLS `planner_hr_anomalies` (9 kode anomali + `evidence_refs` minimal 1 elemen). Terverifikasi via SQL & transaksi rollback (`inside/offsite/gps_low_accuracy/offline_no_gps`, `0` sisa baris uji, `get_advisors(security)` = `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/hrAgent.test.ts` (8 tes: geofence dalam/luar/spoof/GPS buruk/offline/unconfigured, 8 skenario anomali + approved mandor device, draft payroll L3 tetap draft & `perlu_data` tanpa tarif, batas kasbon & `bon_limit_exceeded`, serta redaksi gaji RBAC `filterHrdRecordsByRole`).
- **Dampak ke Tool Agent:** Tidak menambah tool baru ke registry (menjaga batas keras 8 tool per spesialis).
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL `20261206200000_a6_hr_geofence_and_anomalies.rollback.sql`.

## [AGENT-A5] 2026-12-06 — Agen Keuangan (`08c`), 13 Intent Loop, Piutang per Pihak/Proyek, Kas 13 Minggu & Peninjau Independen
- **Branch / PR:** `feat/agent-a5`
- **Fase:** Fase A5 — Agen Keuangan (`08c`) (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Memperkuat `agent-core/src/financeEntryEngine.ts`: tambah flag `isNewParty`/`isNewAccount`/`isFinalPayroll`, error eksplisit `idempotency_konflik` (saat `idempotencyKey` sama dipakai untuk `prepareToken` berbeda) & `jurnal_tidak_seimbang`, serta penjagaan balance `>= 2` baris sebelum commit.
  - Menambahkan `agent-core/src/financeAgent.ts`: menghubungkan seluruh 13 `FINANCE_AGENT_INTENTS` melalui loop kebijakan/plafon/kuota (`runFinanceIntentThroughLoop`, snapshot `<= 400` token + `perlu_data`), agregasi `buildPartyDebtBreakdown` ber-`evidenceRefs`, draf penagihan proaktif `L1 draft` (`prepareProactiveCollectionDrafts`), rekonsiliasi kas harian & deteksi duplikasi (`runDailyCashReconciliation` tanpa fallback diam-diam bila saldo akhir bank kosong), proyeksi kas 13 minggu (`buildCashForecast13WeeksBrief`), dan draf gaji tukang mingguan/bulanan (`prepareWorkerPayrollDraft`).
  - Menyinkronkan 41 file lewat `scripts/sync-agent-shared.mjs --check`, serta memperbarui & men-deploy `planner-agent-run` **v24 `ACTIVE`** (`verify_jwt: true`) dengan resolusi `tool_name` + intent, lookup kebijakan `(sop.id, sop.intent)`, dan agregasi nyata `dailyUsedRupiah`.
- **Akun / Template Jurnal Tersentuh:** Memakai template deterministik `packages/domain/src/journal.ts` (`linesAreBalanced`, `projectLaborAccrual`), menjaga `debit === kredit > 0` integer rupiah dan tabel jurnal tetap 100% immutable.
- **Migrasi SQL:** `20261206193000_a5_finance_agent_party_debt_and_idempotency.sql` & `20261206194000_a5_finance_agent_safety_hardening.sql` (+ rollback `rollbacks/20261206193000_*` & `20261206194000_*`): kolom `idempotency_key` + unique index `uq_planner_journal_entries_org_idempotency`, RPC `planner_agent_commit_finance_entry` ber-RLS (`SECURITY INVOKER`, whitelist `reference_type` default `'manual'`, `created_by = auth.uid()`, lock idempotensi `pg_advisory_xact_lock`, proteksi pemilik `dividen`/`payroll_final`/`refund`/transfer baru), view `planner_v_party_debt_detail` (`security_invoker = true`), & RPC `planner_get_party_debt`. Terverifikasi di `zzwqfmdyncxbolestkqp` (`53` baris detail AP Rp 5.000.000 / AR Rp 14.110.257, `get_advisors(security)` = `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/financeAgent.test.ts` (13 intent loop, idempotensi replay vs `idempotency_konflik` vs kedaluwarsa, matriks `L0`–`L3` × 13 aksi larangan × `daily_cap_rupiah` × `kill_switch`, piutang per pihak/proyek, draf penagihan `L1`, rekonsiliasi bank + `bank_ending_balance_missing`, kas 13 minggu, draf gaji tukang, dan 52 skenario campuran dengan `0` selisih jurnal & `0` auto-commit terlarang) + lulus audit `A5 Independent Finance Safety Reviewer`.
- **Dampak ke Tool Agent:** Tetap 8/8 tool pada spesialis `finance` (`assertRegistry()` hijau tanpa melampaui batas 8 tool).
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL `20261206194000_*` dan `20261206193000_*`.

## [AGENT-A4] 2026-12-06 — Agen Proyek / Produksi (`08b`), Loop Telegram, Jam Tenang, Suara, Papan Tulis & Katalog Anomali
- **Branch / PR:** `feat/agent-a4`
- **Fase:** Fase A4 — Agen Proyek / Produksi (`08b`) & Loop Lapangan Telegram (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/channelOutbox.ts`: penegakan jam tenang organisasi (`isInQuietHours`, `nextNonQuietIso`), kuota proaktif harian `planner_org_proactive_budgets`, kill switch (`evaluateOutboxDispatch`), & stub adapter `whatsapp_cloud`/`in_app_push` (`createStubChannelProvider`) tanpa mengaktifkan WhatsApp tidak resmi.
  - Memperluas `agent-core/src/fieldProgress.ts` dengan `interpretVoiceTranscript` & `buildVoiceConfirmationCard` (wajib konfirmasi aplikasi, memisahkan `voicePath` dari `photoPath`, serta tetap meminta foto bila status selesai).
  - Menambahkan `agent-core/src/whiteboardIntake.ts`: pengurai foto papan tulis kiriman manusia dengan ambang kepercayaan `< 0.6` (`perlu_konfirmasi_manusia`) & penolakan keras sumber CCTV (`cctv_dilarang_kebijakan_privasi`, Aturan Besi #11).
  - Menambahkan `agent-core/src/fieldAnomalies.ts`: katalog 5 anomali data-driven (`selesai_tanpa_foto`, `lonjakan_progres_tanpa_biaya_sdm`, `progres_mundur`, `tidak_menjawab_sla`, `deviasi_rap_progres`) dengan `evidenceRefs` wajib di setiap temuan.
  - Memperbarui `_shared/channel/{dispatchDue,handleUpdate}.ts`, menyinkronkan 37 file via `scripts/sync-agent-shared.mjs`, & men-deploy `tg-dispatch` v17 + `tg-webhook` v17 (`verify_jwt: false`, `ACTIVE`).
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261206190000_a4_channel_outbox_and_field_anomalies.sql` (+ rollback `rollbacks/20261206190000_*`): tambah kolom `planner_channel_questions.voice_path`, tabel `planner_channel_outbox` & `planner_field_anomalies` ber-RLS (`evidence_refs` minimal 1 elemen, `UNIQUE(org_id, idempotency_key)`). Terverifikasi SQL di `zzwqfmdyncxbolestkqp` (`0` residu, `get_advisors` `0` `ERROR`).
- **Tes Ditambah:** `apps/web/src/lib/fieldProjectAgent.test.ts` (simulasi 7 hari × 1 proyek × 3 pekerja, jam tenang & kuota proaktif, foto papan tulis vs blokir CCTV, serta seluruh 5 aturan anomali berbukti).
- **Dampak ke Tool Agent:** Tidak mengubah tanda tangan registry tool; memperkuat alur lapangan di belakang `minta_update_progres_lapangan` dan `prepare/commit_progress_update`.
- **Cara Rollback:** `git revert` commit PR ini + jalankan `20261206190000_a4_channel_outbox_and_field_anomalies.rollback.sql`.

## [AGENT-A3] 2026-12-06 — Profil Perusahaan 20%, Auto-Infer, Versi Ber-RLS & Blokir Prasyarat SOP
- **Branch / PR:** `feat/agent-a3`
- **Fase:** Fase A3 — Profil Perusahaan 20% & Blokir Prasyarat SOP (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Memisahkan `agent-core/src/profileCore.ts` (aman untuk Deno Edge Functions tanpa top-level import `@supabase/supabase-js` di `semanticSearch.ts`) sambil menjaga ekspor `@agent-core/profile` tetap kompatibel.
  - Menambahkan `agent-core/src/profileBootstrap.ts`: `inferProfileFromOrgData` (inferensi timezone, `businessKind`, `ambang_konfirmasi_rupiah` median dibulatkan Rp 500rb, & `projectLeads` tanpa menimpa bidang yang sudah ada), `nextProfileQuestion` (maksimal 1 pertanyaan prioritas per giliran), `applyBootstrapAnswer`, `checkProfilePrerequisites` (kode `profil_belum_lengkap`), & `createVersionedProfileSnapshot`.
  - Mengintegrasikan gerbang prasyarat profil ke `agent-core/src/loop.ts` (`runSopLoop` dengan `profile` & `enforceProfile`) sehingga SOP terblokir bersih sebelum `executor` dipanggil.
  - Memperluas `scripts/sync-agent-shared.mjs` (25 file parity) serta menghubungkan `planner-agent-run/index.ts` (`v22 ACTIVE`) ke `checkProfilePrerequisites` sebelum konsumsi kuota/insert run.
  - Menambahkan service web `apps/web/src/services/companyProfileService.ts` (`loadCompanyProfile`, `bootstrapCompanyProfileDraft`, `saveCompanyProfileVersion`).
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261206183000_a3_company_profile_rpc.sql` (+ rollback `rollbacks/20261206183000_*`): RPC atomik `planner_company_profile_upsert(p_org_id, p_document, p_expected_version)` ber-RLS (`auth.role() <> 'anon'`, `is_org_member(..., 'owner')`), snapshot versi ke `planner_company_profile_versions`, lock versi optimis `versi_profil_usang`, & sinkronisasi ke `planner_company_policies` dengan proteksi `keselamatan_platform`. Terverifikasi di `zzwqfmdyncxbolestkqp` (`0` baris residual).
- **Tes Ditambah:** 4 skenario A3 baru di `apps/web/src/lib/companyProfile.test.ts` (profil kosong memblokir SOP sebelum `executor`, menjawab 1 pertanyaan/giliran & versi `1 -> 2` membuka blokir `runSopLoop`, auto-infer melewati bidang yang sudah diisi, serta keselamatan snapshot versi).
- **Dampak ke Tool Agent:** Tidak menambah/mengubah skema tool; memvalidasi prasyarat profil sebelum eksekusi tool SOP.
- **Cara Rollback:** `git revert` commit PR ini + jalankan `20261206183000_a3_company_profile_rpc.rollback.sql`.

## [AGENT-A2] 2026-12-06 — Kernel Agen (`AgentSpec`), Loop SOP, Router Bertingkat & Blackboard DB
- **Branch / PR:** `feat/agent-a2`
- **Fase:** Fase A2 — Kernel Agen, Orkestrasi & Blackboard Bersama (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/agentSpec.ts` (6 `AGENT_SPECS`: `manager`, `project`, `finance`, `hr`, `purchasing`, `cs`; hub-and-spoke murni hanya ke `manager`/`owner`; seluruh 10 SOP terpetakan).
  - Menambahkan `agent-core/src/loop.ts` (`MODEL_BY_TIER`, `routeTiered`, `validateToolArgs`, `runSopLoop` state machine executor dengan `admitRun` per iterasi, `decideActionStatus`, stop bersih di `awaiting_approval` untuk mutasi `draft`, serta callback `onTelemetry`).
  - Memperbarui `agent-core/src/registry.ts` (akses baca `cs` pada `find_project` & `get_project_cash`) dan `scripts/sync-agent-shared.mjs` (sinkronisasi 14 file antar `agent-core`, `apps/web/vendor/agent-core`, dan `_shared/agent`).
  - Menghubungkan `planner-agent-run/index.ts` (deployed `v20 ACTIVE`) ke `specForSop`, `routeTiered`, `planner_agent_inbox` (saat `draft`), dan RPC `planner_agent_log_usage` ke `ai_usage_logs`.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261206180000_a2_agent_blackboard_and_triggers.sql` (+ rollback `rollbacks/20261206180000_*`): 4 tabel blackboard ber-RLS (`planner_agent_tasks`, `planner_agent_events`, `planner_agent_messages`, `planner_agent_inbox`), RPC lock atomik `planner_agent_claim_next_task`, RPC `planner_agent_log_usage`, serta 3 trigger non-blocking (`planner_cost_realizations`, `planner_work_items`, `planner_attendance_records`). Terverifikasi `BEGIN...ROLLBACK` di `zzwqfmdyncxbolestkqp`.
- **Tes Ditambah:** `apps/web/src/lib/agentKernel.test.ts` (6 spec valid, validasi argumen, E2E 3 SOP `catat_biaya`/`update_progres_pekerjaan`/`laporan_harian_proyek`, kill switch, kuota N+1, >=90% tier rendah).
- **Dampak ke Tool Agent:** Spesialis `cs` mendapat 2 tool baca (`<= 8` batas tetap terpenuhi).
- **Cara Rollback:** `git revert` commit PR ini + jalankan `20261206180000_a2_agent_blackboard_and_triggers.rollback.sql`.

## [AGENT-A1] 2026-12-06 — Penyatuan `runtime.ts`, Batas Plafon/Aksi Terlarang & Perbaikan `planner-agent-run`
- **Branch / PR:** `feat/agent-a1`
- **Fase:** Fase A1 — Perbaikan Fondasi & Keselamatan Agen (`08-agen-manajer-otonom`)
- **Perubahan & Alasan:**
  - Menyatukan `agent-core/src/runtime.ts`, `apps/web/vendor/agent-core/`, dan `my-supabase-project/supabase/functions/_shared/agent/runtime.ts` lewat `scripts/sync-agent-shared.mjs --check`.
  - Memperbaiki `decideActionStatus()` agar menegakkan `NEVER_AUTONOMOUS_ACTIONS` (13 aksi wajib `draft` di `L0`–`L3`), plafon tunggal `approvalLimitRupiah`, `dailyCapRupiah`, dan `gatePassed`; menambahkan `resolveToolRiskAndAmount()` dan cakupan SOP `minta_update_progres_lapangan` di `routeRequest()`.
  - Menambahkan `prepareProgressUpdate` & `commitProgressUpdate` di `agent-core/src/prepare.ts` serta mendaftarkannya ke `agent-core/src/registry.ts` (+ sinkronisasi `AGENT_MANUAL.md`, `functions.json`, `mcp.json`, `fixtures.json`).
  - Memperbaiki 4 bug di `planner-agent-run/index.ts`, menambahkan pembacaan `planner_autonomy_policies`, menandai 775 laporan statis `legacy_placeholder` & mematikan cron statis `planner-agent-morning`, serta menyiapkan migrasi RLS 6 tabel presentasi (tertinggal untuk branch test sebelum prod).
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** `20261206170000_a1_agent_reports_legacy_flag_and_stop_static_cron.sql` & `20261206170500_a1_rls_presentation_tables.sql` (keduanya applied & verified di `zzwqfmdyncxbolestkqp`, `get_advisors(security)` `0` `ERROR`).
- **Tes Ditambah / Diperbarui:** `apps/web/src/lib/agentRuntime.test.ts` (matriks `L0`–`L3`, 13 aksi larangan, `dailyCapRupiah`, `prepare/commitProgressUpdate`, regresi statis).
- **Dampak ke Tool Agent:** Menambah tool ke-13 dan ke-14 (`prepare_progress_update`, `commit_progress_update`) untuk spesialis `project`.
- **Cara Rollback:** `git revert` commit PR ini + jalankan rollback SQL di `my-supabase-project/supabase/rollbacks/`.

## [DEPLOY-GATE-3-FIX] 2026-11-25 — Resolusi Benturan Nama Tabel Migrasi #16 (`planner_channel_gateway_identities`)
- **Branch / PR:** `fix/deploy-gate3-g10-channel-table-name`
- **Fase:** Gerbang 3 Migrasi SQL
- **Perubahan & Alasan:**
  - Migrasi lama Fase 9 (`20261105090000_planner_phase9_channel.sql`) sudah lebih dulu membuat tabel `planner_channel_identities` (Telegram) sehingga migrasi #16 (`20261124200000_g10_channel_gateway_proactive.sql`) gagal pada indeks `member_id` dan di-rollback otomatis oleh `--single-transaction`.
  - Mengganti nama tabel baru G10-2 pada migrasi #16 menjadi `planner_channel_gateway_identities` beserta indeks, policy RLS, allowlist `config/rebrand-allowlist.txt`, tes struktural `g10ChannelsAndProactiveSim.test.ts`, dan `G10-report.md` tanpa menyentuh tabel Telegram Fase 9.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Memperbarui `my-supabase-project/supabase/migrations/20261124200000_g10_channel_gateway_proactive.sql` (`BLOCKED remote` hingga dikonfirmasi ulang oleh pemilik).
- **Tes Ditambah / Diperbarui:** `apps/web/src/lib/financeV2/__tests__/g10ChannelsAndProactiveSim.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit PR ini.

## [DEPLOY-GATE-1] 2026-11-25 — Feature Flag Produksi Default-OFF untuk 6 Fitur Uang & Otonomi L2+
- **Branch / PR:** `feat/deploy-gate1-money-feature-flags`
- **Fase:** Gerbang 1 Pra-Deploy Produksi
- **Perubahan & Alasan:**
  - Menambahkan modul deterministik `packages/domain/src/productionFeatureFlags.ts` dan adapter Vite `apps/web/src/lib/productionFeatureFlags.ts` untuk 6 flag produksi yang **WAJIB ber-default `false` (MATI)** pada deploy produksi pertama:
    - `money_payroll` (`VITE_ENABLE_MONEY_PAYROLL=false`)
    - `money_disbursement` (`VITE_ENABLE_MONEY_DISBURSEMENT=false`)
    - `money_dividend` (`VITE_ENABLE_MONEY_DIVIDEND=false`)
    - `money_bon` (`VITE_ENABLE_MONEY_BON=false`)
    - `channel_whatsapp` (`VITE_ENABLE_CHANNEL_WHATSAPP=false`)
    - `agent_autonomy_l2_plus` (`VITE_ENABLE_AGENT_AUTONOMY_L2_PLUS=false`)
  - Memasang guard `isMoneyFeatureEnabled` pada `AiHrdPayrollModal.tsx` agar fitur penggajian/pencairan tidak dapat dijalankan saat flag nonaktif.
  - Mendokumentasikan seluruh 6 flag dengan nilai `false` di `apps/web/.env.example`.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/productionMoneyFeatureFlags.test.ts` (4/4 kasus uji memverifikasi default `false` di produksi, `MoneyFeatureDisabledError`, aktivasi selektif, dan paritas `.env.example`).
- **Dampak ke Tool Agent:** Mengunci otonomi L2+ dan saluran WhatsApp tetap nonaktif secara default pada deploy produksi pertama.
- **Cara Rollback:** `git revert` commit PR ini.

## [G11] 2026-11-24 — UX yang Meringankan (Tinjauan GM), Pre-Fill Proyek Terjadwal Tukang, Antrean Offline Idempoten, & Penutupan Program G7–G11
- **Branch / PR:** `feat/g11-ux-lightening-gm-review`
- **Fase:** G11 (UX yang Meringankan & Penutupan Program `G7`–`G11`)
- **Perubahan & Alasan:**
  - **Model UX & Pengukur Beban Deterministik (`packages/domain/src/uxLightening.ts`):**
    - `assertNoAccountingJargon`: menolak 14 istilah akuntansi teknis (`debit`, `kredit`, `jurnal`, `hpp`, `liabilitas`, `ekuitas`, `akrual`, `aktiva`, `pasiva`, `neraca`, `buku besar`, `posting`, `coa`, `rekonsiliasi`) dari seluruh teks layar tukang, mandor, dan keputusan pagi PM/pemilik.
    - `selectInitialWorkerProjectId` & `buildWorkerTodayView`: memakai `resolveAttendanceProjectFromSchedule` (`hrdPayroll.ts`) untuk pre-fill proyek otomatis dari jadwal PM / penugasan hari ini (tidak pernah menebak proyek aktif pertama bila belum ditugaskan), menegakkan `tapsToCheckIn <= 2`, `requiresNumericTyping: false`, target sentuh `minTouchTargetPx >= 44`, dan transparansi upah integer rupiah (`hari × tarif − potongan kasbon = terima bersih` + `Sisa kasbon`) dalam Bahasa Indonesia sehari-hari.
    - `createOfflineActionQueue`, `enqueueOfflineAction`, & `flushOfflineActionQueue`: antrean sinyal lemah untuk check-in/check-out/foto progres dengan `idempotencyKey`, tetap aman berstatus `'queued'` saat offline, otomatis terkirim dalam urutan kronologis menjadi `'synced'` saat sinyal pulih, dan 0 pengiriman ganda.
    - `buildMandorTeamTodayView`: satu tampilan terpadu siapa hadir / belum hadir, persetujuan hari kerja, tombol tambah orang ke proyek, dan satu tombol lapor progres + foto dengan redaksi gaji/tarif/kasbon pekerja lain melalui `filterHrdRecordsByRole` (G8).
    - `buildMorningDecisionsView`: menyaring lintas-tenant dan mengurutkan hanya hal yang butuh keputusan manusia (maksimal `5` item) dengan tombol 1-ketukan `Setujui` / `Tolak` + alasan ringkas, serta merangkum hal rutin agen ke `handledByAgentCount`.
    - `measureUxBurdenReduction` & `evaluateG11UxChecklist`: membandingkan cara lama vs Froyek G11 pada 4 tugas lapangan utama dan memverifikasi otomatis seluruh 9 butir standar gerbang UX G11.
  - **Perbaikan Pre-Fill Proyek & Target Sentuh di UI Tukang (`apps/web/src/pages/WorkerDashboard.tsx`, `apps/web/src/components/worker/WorkerWorkTimer.tsx`):**
    - Menghubungkan `WorkerDashboard.tsx` ke `selectInitialWorkerProjectId` agar memilih proyek dari penugasan/work item pekerja hari ini terlebih dahulu dan menampilkan pilihan eksplisit `"-- Pilih Proyek Hari Ini --"` tanpa fallback diam-diam ke proyek aktif pertama bila pekerja tidak ditugaskan.
    - Menegakkan `min-h-11` (`>= 44px`) pada tombol utama dan kontrol pilih proyek di `WorkerDashboard.tsx` maupun tombol Check-In/Check-Out di `WorkerWorkTimer.tsx`.
  - **Protokol Uji Kegunaan Nyata & Dokumentasi Penutup:**
    - Menerbitkan [`docs/finance/G11-USABILITY-TEST-PROTOCOL.md`](./G11-USABILITY-TEST-PROTOCOL.md) untuk uji lapangan 3–5 tukang/mandor sebelum rilis dengan integrasi pelaporan ke sistem umpan balik G7 (`ui_confused` / `user_bug_report`).
    - Menerbitkan [`docs/finance/PHASES/G11-report.md`](./PHASES/G11-report.md), memperbarui [`docs/finance/FINAL-REPORT.md`](./FINAL-REPORT.md) (ringkasan Program F0–F4, G0–G6, G7–G11, status 16 migrasi SQL `BLOCKED remote`, & daftar tindakan pemilik), dan menandai seluruh Program **F0–F4, G0–G6, G7–G11** `DONE` / `COMPLETED` di [`docs/finance/PROGRESS.md`](./PROGRESS.md).
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; seluruh perhitungan rincian upah menggunakan `toRupiah` dan `computeKasbonSettlement`.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada G11 (total 16 migrasi lokal F0–G10 tetap berstatus `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g11UxLighteningAndGate.test.ts` (7/7 kasus uji lulus).
- **Dampak ke Tool Agent:** Melengkapi lapisan UX lapangan ringan di atas runtime satu pintu G10 dan HRD/PM G8–G9 tanpa mengubah jalur posting akuntansi.
- **Cara Rollback:** `git revert` commit PR ini.

## [G10-2] 2026-11-24 — Gateway Saluran Pluggable (`telegram`, `web_pwa`, `whatsapp`), Mesin Proaktif Beranggaran Gangguan, Ringkasan Pemilik 5 Baris, & Simulasi 20 Orang × 5 Proyek × 7 Hari
- **Branch / PR:** `feat/g10-2-channel-adapters-wa-proactive-budget-sim`
- **Fase:** G10 (`G10-2` — Gateway Saluran, Adaptor WA Non-Resmi, Orkestrator Proaktif, & Penutupan Gerbang G10)
- **Perubahan & Alasan:**
  - **Gateway Saluran & Adaptor Pluggable (`packages/domain/src/channelGateway.ts`):**
    - Mendefinisikan antarmuka `ChannelAdapter` (`channelType: 'telegram' | 'web_pwa' | 'whatsapp_unofficial' | 'whatsapp_official'`, `parseInbound`, `formatOutbound`, `supportsMedia`, `send` pluggable) beserta implementasi `createTelegramAdapter`, `createWebPwaAdapter`, `createUnofficialWhatsAppAdapter`, dan `createOfficialWhatsAppAdapter` sehingga perpindahan ke WhatsApp Business API resmi tidak menyentuh logika agen sama sekali, dan Telegram/Web-PWA tetap 100% mandiri tanpa WhatsApp.
    - `createUnofficialWhatsAppAdapter`: melarang keras broadcast massal (`maxRecipientsPerSend === 1` → tolak `mass_broadcast_forbidden`), bebas kredensial/sesi di kode, serta menyertakan `tosRiskDisclosure` (risiko ToS/blokir nomor & rekomendasi nomor pilot khusus).
    - `resolveChannelIdentity`: menautkan `(channelType, externalHandle)` ke `(orgId, memberId, role)` dengan isolasi lintas-tenant ketat (`cross_tenant_forbidden`).
    - `processInboundChannelMessage`: menegakkan deduplikasi `externalMessageId` (`duplicate_inbound_ignored`), batas laju `rateLimitPerMinute` (`rate_limited`), penyimpanan metadata media (`mediaAttachmentHash`, `mimeType`), deteksi prompt injection (`prompt_injection_rejected`), penanganan opt-out `"STOP"`/`"BERHENTI"` (`userOptedOut = true`), dan penerusan pesan sah ke `routeSingleDoorInput` + `prepareUnifiedAction` (**0 tulis data langsung tanpa `prepare`/`commit`**).
  - **Mesin Proaktif & Anggaran Gangguan (`packages/domain/src/proactiveOrchestrator.ts`):**
    - Mendukung seluruh 7 pemicu lintas domain (`absensi_belum_masuk`, `progres_mandek`, `hari_kerja_melebihi_rap`, `tagihan_jatuh_tempo`, `stok_menipis`, `hari_gajian`, `todo_terlambat`) dan lintas saluran.
    - `runProactiveDispatchCycle`: menegakkan `maxQuestionsPerPersonPerDay` (default `3`), jam tenang `quietHours` (`20:00`–`07:00` lokal → `deferred_quiet_hours`), bundling pemicu slot sama menjadi 1 ringkasan terpadu, **0 pertanyaan ganda** (`already_answered_or_sent`), penghentian + eskalasi ke atasan saat diabaikan (`ignoredStreak >= maxIgnoreCount`, default `2`), format tebakan kuat (`"Di proyek <X> hari ini? Jawab: ya / bukan"`), `userOptedOut` & `orgKillSwitch`, serta pencatatan wajib `OutboundMessageLog`.
    - `buildOwnerDailySummary5Lines`: menghasilkan tepat `<= 5` baris ringkasan harian pemilik (Kas, Kehadiran, Progres, Keputusan, Risiko) secara deterministik dan ber-provenance.
  - **Migrasi SQL Lokal (`my-supabase-project/supabase/migrations/20261124200000_g10_channel_gateway_proactive.sql`, status `BLOCKED remote`):**
    - Menambah tabel `planner_channel_identities`, tabel append-only `planner_outbound_message_logs`, dan `planner_org_proactive_budgets` ber-RLS ketat `is_org_member` tanpa memutasi tabel jurnal.
  - **Tes Gerbang & Simulasi G10 (`apps/web/src/lib/financeV2/__tests__/g10ChannelsAndProactiveSim.test.ts`):**
    - Simulasi penuh **20 orang** (14 tukang, 3 mandor, 2 PM, 1 pemilik), **5 proyek**, **7 hari** memverifikasi seluruh invarian anggaran gangguan, opt-out, kill switch, eskalasi, prompt injection, isolasi lintas-tenant, 0 tulis tanpa `prepare`/`commit`, ringkasan 5 baris, larangan broadcast massal WA non-resmi, kemandirian Telegram/Web-PWA, serta uji struktural SQL.
  - **Dokumentasi:** Menambah `D-G10-01` di `docs/finance/DECISIONS.md`, `Q-06` di `docs/finance/OPEN-QUESTIONS.md`, Langkah 16 di `docs/finance/DEPLOY-RUNBOOK.md`, memperbarui `docs/finance/PROGRESS.md` (Fase **G10 `DONE`**, siapkan **G11**), dan menerbitkan `docs/finance/PHASES/G10-report.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; seluruh aksi masuk melalui gerbang `prepare`/`commit` runtime tunggal (`unifiedAgentGateway.ts`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124200000_g10_channel_gateway_proactive.sql` (`BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g10ChannelsAndProactiveSim.test.ts`.
- **Dampak ke Tool Agent:** Melengkapi lapisan saluran masuk/keluar pluggable dan orkestrator proaktif beranggaran gangguan di depan runtime satu pintu G10-1.
- **Cara Rollback:** `git revert` commit PR ini (serta abaikan/batalkan migrasi `20261124200000` jika belum dijalankan di DB).

## [G10-1] 2026-11-24 — Satu Pintu Input (HRD + PM + Keuangan) & Penyatuan 18 Aksi `managerAgentService` ke Runtime `prepare`/`commit` Tunggal
- **Branch / PR:** `feat/g10-1-unified-agent-prepare-commit-18-actions`
- **Fase:** G10 (`G10-1` — Satu Pintu Input & Runtime `prepare`/`commit` Tunggal)
- **Perubahan & Alasan:**
  - **Domain Satu Pintu & Runtime Tunggal (`packages/domain/src/unifiedAgentGateway.ts`):**
    - `UNIFIED_MANAGER_ACTIONS` & `UNIFIED_MANAGER_ACTION_TYPES`: memetakan seluruh 18 aksi dari `managerAgentService.ts` ke peran terkait (`'hrd' | 'pm' | 'finance'`), tingkat risiko (`'read' | 'low_write' | 'high_risk'`), peran minimum, dan kebijakan persetujuan wajib manusia + SoD (aksi berisiko tinggi seperti `generate_payroll`, `review_bon`, `add_project`, `convert_estimation`, `record_transfer`, `update_project_status`, `add_employee`, serta `record_cost`/`record_income` di atas ambang selalu mewajibkan approval + SoD).
    - `routeSingleDoorInput`: menerima input multi-modalitas (`'text' | 'voice_transcript' | 'photo_ocr'`), menolak prompt injection (`detectPromptInjection` → `prompt_injection_detected`), mendeteksi peran terpicu (`hrd`, `pm`, `finance`) secara deterministik tanpa pengguna memilih modul, dan menghasilkan kandidat `PreparedActionRequest`.
    - `prepareUnifiedAction`: menegakkan isolasi `orgId`, kill switch, kuota token/biaya, batas nominal harian, dan deteksi prompt injection; menerbitkan `prepareToken` deterministik ber-TTL 10 menit, `idempotencyKey`, `requiresApproval`, dan `auditDraft` tanpa pernah menulis/memposting data.
    - `commitUnifiedAction`: menolak keras commit tanpa `prepareToken` sah & belum kedaluwarsa (`invalid_or_expired_prepare_token`), menolak override `idempotencyKey` (`idempotency_key_mismatch`), menegakkan isolasi lintas tenant (`cross_tenant_forbidden`), SoD (`self_approval_forbidden`), persetujuan manusia (`approval_required`), kill switch (`kill_switch_active`), dan idempotensi (`duplicate_commit_prevented` mengembalikan hasil sebelumnya dengan 0 eksekusi ganda), serta menerbitkan `auditRecord` lengkap.
  - **Integrasi ke `apps/web/src/services/managerAgentService.ts`:**
    - Menyelaraskan `ActionType` dengan `UNIFIED_MANAGER_ACTION_TYPES` (18 aksi), menambah gerbang `routeManagerSingleDoorInput`, `prepareManagerAction`, dan `commitManagerAction` (mengeksekusi payload terverifikasi dari `commitRes` sehingga tampering pasca-prepare ditolak/diabaikan, serta menghitung `baseCost` & `contract_value` pada `actionAmount`), dan menyalurkan `executeAgentAction` melalui gerbang `prepare`/`commit` + audit trail sambil menjaga kompatibilitas tipe pemanggil UI.
    - Menambahkan penjaga prompt injection pada `localSmartManagerTurn` dan `runManagerTurn`.
  - **Tes Paritas 18 Aksi & Satu Pintu (`apps/web/src/lib/financeV2/__tests__/g10UnifiedAgentParity.test.ts`):**
    - Verifikasi otomatis paritas 100% seluruh 18 aksi `managerAgentService.ts` di `UNIFIED_MANAGER_ACTIONS`, uji satu pintu 3 modalitas (`text`, `voice_transcript`, `photo_ocr`) memicu `hrd` + `pm` + `finance` sekaligus, uji penolakan tanpa `prepareToken` valid, token kedaluwarsa, prompt injection, self-approval SoD, lintas-tenant, kill switch aktif, batas harian/kuota, dan commit ganda (`idempotencyKey` sama → 0 eksekusi ganda).
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; gerbang runtime tunggal membungkus eksekusi aksi Manager Agent sebelum memanggil layanan/intent keuangan maupun operasional.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada `G10-1`.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g10UnifiedAgentParity.test.ts`.
- **Dampak ke Tool Agent:** Menyatukan seluruh 18 aksi GM/Manajer di bawah satu pintu input dan satu runtime `prepare`/`commit` yang diaudit dan dilindungi SoD/idempotensi/kill-switch.
- **Cara Rollback:** `git revert` commit PR ini.

## [G9] 2026-11-24 — Agen Project Manager Deterministik, Guard Bukti Foto 100% UI Karyawan, Laporan Klien Terredaksi, & Simulasi Proyek 30 Hari End-to-End
- **Branch / PR:** `feat/g9-project-manager-agent-30d-sim`
- **Fase:** G9 (Agen Project Manager & Rekonsiliasi Lapangan–HRD–Keuangan)
- **Perubahan & Alasan:**
  - **Domain Deterministik Agen Project Manager (`packages/domain/src/projectManagerAgent.ts`):**
    - `deriveDailyPlanFromSchedule`: menurunkan `dailyAssignments` (`DailyAssignmentPlan` selaras `DailyAssignmentSchedule` di `hrdPayroll.ts`) dan `plannedProgressPct` / `actualProgressPct` tertimbang per tanggal dari jadwal Gantt `workItems`.
    - `evaluateProgressUpdateRequest`: menolak `requestedProgressPct >= 100` dari pekerja tanpa `photoAttachmentHash`/`photoUrl` valid atau persetujuan SoD supervisor (`mandor` / `pm` / `owner` dengan `approvedBy !== actorId`) dengan `ok: false`, `status: 'rejected_requires_proof'`, `reason: 'photo_or_supervisor_approval_required'`; unggahan foto oleh pekerja tanpa supervisor masuk `pending_supervisor_verification`.
    - `evaluateLaborProductivityAndEac`: menghitung `eacLaborCostRupiah` (`actualLaborCost / (actualProgressPct / 100)` saat `>= 10%`), `laborVarianceAtCompletionRupiah`, serta peringatan `'labor_overrun'` (`eac > rap * 1.1`) dan `'progress_stalled'` (`daysWithoutProgress >= 3` saat ada pekerja aktif).
    - `evaluateMaterialAndPurchaseDrafts`: mendeteksi `stock_low` saat `currentStockQty < neededQty` atau `<= minStockThreshold` dan menyusun `purchase_request_draft` berstatus wajib `'pending_human_approval'` (`autoOrderAllowed: false`) dalam integer rupiah.
    - `buildDailyProjectReport`: menyusun laporan harian proyek mode `'owner'` (menyertakan biaya upah/tarif/EAC/kasbon/margin internal) vs mode `'client'` (hanya aktif saat `clientReportEnabled === true` dan menyaring seluruh data internal `laborCost`, `dailyRate`, `margin`, `eac`, `kasbon`).
    - `evaluateDelayAndTerminImpact`: menghitung `scheduleSlipDays`, `projectedCompletionDate`, menandai `'termin_blocked_by_progress_delay'`, menghitung `estimatedCashInDelayDays` dan `blockedTerminAmountRupiah`, serta menghasilkan `advisorWhatIfScenario` siap-eksekusi untuk `runAdvisorWhatIf`.
    - `createTodoFromIssue` & `closeTodoWithProof`: membuat todo otomatis dari kendala/kekurangan stok ke PIC tahap dan menolak penutupan tanpa `proofAttachmentHash` atau konfirmasi mandor/PM (`reason: 'closure_proof_required'`).
  - **Perbaikan Guard UI Karyawan (`apps/web/src/lib/workerProgressGuard.ts`, `apps/web/src/pages/WorkerDashboard.tsx`):**
    - Menambatkan `validateWorkerProgressUpdate` (memanggil `evaluateProgressUpdateRequest`) ke tombol `+25%`, `Selesai 100%`, dan slider progres di `WorkerDashboard.tsx`, serta menambahkan panel lampiran bukti foto wajib yang menahan pengajuan pekerja pada status verifikasi mandor/PM tanpa langsung menandai `'completed'` 100%.
  - **Tes Gerbang G9 & Simulasi 30 Hari (`apps/web/src/lib/financeV2/__tests__/g9ProjectManager30DaySim.test.ts`):**
    - Simulasi penuh 30 hari proyek terpadu (3 tahap Gantt, 3 tukang + 1 mandor + 1 PM) memverifikasi paritas 3 arah **total upah HRD 30 hari (`Rp 13.200.000`) === total debit `hpp_labor` Buku Besar === `actualLaborCostRupiah` PM EAC**, pengakuan DP bertahap (`computeRecognizableRevenue`), dampak keterlambatan termin ke `runAdvisorWhatIf`, guard foto 100% domain & UI, draf PO `pending_human_approval`, todo berbukti, dan laporan klien bebas kebocoran data internal.
  - **Dokumentasi:** Menambah `D-G9-01` di `docs/finance/DECISIONS.md`, menerbitkan `docs/finance/PHASES/G9-report.md`, dan memperbarui `docs/finance/PROGRESS.md` & `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; mengintegrasikan verifikasi buku besar dengan `hpp_labor`, `hutang_gaji`, `project_labor_accrual`, dan `dp_revenue_recognition`.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada fase G9.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g9ProjectManager30DaySim.test.ts`.
- **Dampak ke Tool Agent:** Menyediakan domain deterministik untuk penjadwalan harian PM, guard progres 100%, EAC upah, draf PO `pending_human_approval`, pelaporan owner/klien, todo berbukti, dan koordinasi keterlambatan termin ke `runAdvisorWhatIf`.
- **Cara Rollback:** `git revert` commit PR ini.

## [G7] 2026-11-24 — Sistem Umpan Balik Terpadu, Observabilitas Lintas Aplikasi, Anonimisasi PII, Penggabungan Laporan Otomatis, Dasbor Mutu, & Laporan Gerbang `G7-report.md`
- **Branch / PR:** `feat/g7-unified-feedback-observability`
- **Fase:** G7 (Sistem Umpan Balik Terpadu & Observabilitas Lintas Aplikasi)
- **Perubahan & Alasan:**
  - **Domain Umpan Balik & Observabilitas (`packages/domain/src/feedbackObservability.ts`):**
    - Mendefinisikan tipe terpadu `FeedbackModule` (`'keuangan' | 'proyek' | 'sdm' | 'ui' | 'agent'`), `FeedbackSeverity` (`'kritis' | 'sedang' | 'ringan'`), dan **seluruh 8 kategori sinyal** `FeedbackSignalCategory` (`user_bug_report`, `agent_rating`, `ui_confused`, `runtime_error`, `behavior_friction`, `silent_correction`, `data_invariant_failure`, `agent_unanswered_or_tool_fail`).
    - `anonymizeFeedbackPayload(payload)` & `anonymizeString`: menyapu & menyensor secara rekursif seluruh email (`[REDACTED_EMAIL]`), nomor HP Indonesia `+62`/`08...` (`[REDACTED_PHONE]`), NIK 16 digit (`[REDACTED_NIK]`), nomor rekening bank (`[REDACTED_BANK_ACCOUNT]`), token/kredensial (`Bearer ...`, `eyJ...`, `sk-...`, `sb_...`, `apikey`, `password`, `secret` -> `[REDACTED_SECRET]`), serta nilai pada kunci sensitif (`email`, `phone`, `bankAccount`, `token`, `password`, `apiKey`, `authorization`, `cookie`, dll.) sebelum masuk antrean.
    - `ingestFeedbackSignal(signal, orgConsent)`: menolak sinyal `behavior_friction` dengan alasan `'behavior_telemetry_opted_out'` saat `orgConsent.behaviorTelemetryOptOut === true`, selalu menjalankan `anonymizeFeedbackPayload`, men-hash `reporterId`, dan mengunci `autoModifyCodeOrPromptAllowed: false`.
    - `aggregateFeedbackQueue(events)`: menggabungkan laporan serupa secara deterministik menggunakan `fingerprint` (`module + category + normalizedErrorOrScreenKey`) menjadi 1 isu terpadu dengan `reporterCount` unik dan `priorityScore = baseSeverityWeight + Math.min(50, reporterCount * 5)`.
    - `buildEvalCandidateFromFailedAgent(input)`: menghasilkan `EvalCaseCandidate` teranonimisasi dengan status **wajib `'pending_human_review'`** (`requiresHumanReview: true`, `autoAddedToEvalSet: false`, `autoModifyCodeOrPromptAllowed: false`).
    - `computeQualityDashboard(metrics, policy)`: menghitung akurasi per modul & per intent, tren salah-posting, peringatan penurunan akurasi, serta sinyal rekomendasi penurunan otonomi `L2 -> L1` (`autonomyDemotionRecommended: true`, `recommendedAutonomyTransition: 'L2 -> L1'`) saat melampaui ambang kesalahan kritis atau penurunan akurasi.
  - **Migrasi SQL Lokal (`my-supabase-project/supabase/migrations/20261124193000_g7_unified_feedback_events.sql`, `BLOCKED remote`):**
    - Membuat tabel `planner_feedback_events` (beserta indeks `(org_id, fingerprint)` dan `(status, priority_score DESC)`) dan `planner_org_telemetry_settings` (`org_id UNIQUE`, `behavior_telemetry_opt_out boolean DEFAULT false`, `updated_by`, `updated_at`) dengan RLS ketat `is_org_member(org_id, ...)` tanpa menyentuh maupun memutasi tabel jurnal.
  - **Layanan Klien Pelacak Error & Umpan Balik (`apps/web/src/services/feedbackObservabilityService.ts`):**
    - Menyediakan `reportUserFeedback`, `reportRuntimeError` (pengganti `console.error` diam-diam), `reportBehaviorFriction` (mematuhi opt-out), `reportSilentCorrection`, `reportDataInvariantFailure`, dan `reportAgentUnansweredOrToolFail`.
  - **Tes Gerbang G7 & Dokumentasi (`apps/web/src/lib/financeV2/__tests__/g7FeedbackObservability.test.ts`, `docs/finance/DECISIONS.md` `D-G7-01`, `docs/finance/DEPLOY-RUNBOOK.md` Langkah 15, `docs/finance/PROGRESS.md`, `docs/finance/PHASES/G7-report.md`):**
    - Memverifikasi penggabungan 20 laporan serupa menjadi 1 issue, 0 kebocoran PII/kredensial, seluruh 8 kategori sinyal end-to-end, opt-out perilaku, `autoModifyCodeOrPromptAllowed: false`, status eval `'pending_human_review'`, penurunan `L2 -> L1` dasbor mutu, dan struktur SQL migrasi G7.
- **Akun / Template Jurnal Tersentuh:** Tidak ada; sistem observabilitas dan umpan balik tidak memutasi tabel jurnal maupun menambah akun/template.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124193000_g7_unified_feedback_events.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g7FeedbackObservability.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah kontrak tool agent; menambahkan sinyal observabilitas jawaban/tool agent gagal dan kandidat eval berstatus `'pending_human_review'` tanpa pernah memodifikasi kode atau prompt secara otomatis.
- **Cara Rollback:** `git revert` commit PR ini.

## [G8-3] 2026-11-24 — Anti-Kecurangan Kehadiran, Hak Akses (RBAC) 4 Peran HRD, Uji Gerbang Penuh G8, & Laporan Gerbang `G8-report.md`
- **Branch / PR:** `feat/g8-3-antifraud-rbac-g8-report`
- **Fase:** G8 (Hardening HRD, Payroll Jujur, & Kebenaran Buku Besar Gaji — G8-3 & Gerbang G8)
- **Perubahan & Alasan:**
  - **Domain Anti-Kecurangan Kehadiran & RBAC HRD (`packages/domain/src/hrdGovernance.ts`):**
    - `evaluateAttendanceFraudSignals(record, context)`: mendeteksi 4 pola kecurangan secara deterministik:
      1. `buddy_punch_suspected` (`deviceId` sama dipakai `>= 2` pekerja berbeda dalam jendela `<= 15` menit tanpa otorisasi `isSharedMandorDevice` yang disahkan);
      2. `impossible_location_jump` (jarak Haversine antar check-in pekerja yang sama menghasilkan kecepatan `> 120 km/jam` atau di luar `radiusMeters` geofence proyek);
      3. `abnormal_work_hours` (check-in rentang `00:00–04:30` tanpa izin shift malam, durasi kerja `> 16` jam dalam 1 hari, atau `checkOut <= checkIn`);
      4. `reused_photo_hash` (`photoSha256` identik sudah pernah dipakai pada catatan kehadiran sebelumnya).
    - **Aturan keras tanpa penolakan diam-diam:** setiap catatan yang memicu flag tetap diterima (`silentlyRejected: false`, `acceptedForReview: true`) dengan `verificationStatus: 'flagged_for_review'`, daftar `flags`, `reasons`, dan `requiresMandorOrOwnerReview: true`. Catatan bersih bertanda `verificationStatus: 'verified'` dengan `0` flag.
    - `filterHrdRecordsByRole(viewer, records)`: menegakkan RBAC 4 peran eksplisit (`worker`, `mandor`, `pm`, `owner` | `finance`) + isolasi ketat lintas `orgId`:
      - `worker`: hanya melihat baris miliknya sendiri (`workerId === viewer.userId`) lengkap dengan tarif, upah, dan kasbon sendiri.
      - `mandor`: melihat dirinya sendiri (lengkap) + anggota timnya (`teamWorkerIds`), dengan redaksi wajib (`null`) pada `dailyRate`, `grossSalary`, `netSalary`, dan `kasbonBalance` milik orang lain.
      - `pm`: melihat hari kerja (`dayFraction`, `regularHours`, `overtimeHours`, `projectId`) seluruh pekerja pada proyeknya (`projectIds`), dengan seluruh field tarif & nominal gaji/kasbon wajib di-redact (`null`).
      - `owner` | `finance`: melihat seluruh data & nominal lengkap dalam organisasinya sambil tetap menolak baris lintas `orgId`.
  - **Uji Gerbang Penuh G8 (`apps/web/src/lib/financeV2/__tests__/g8AntiFraudRbacAndGate.test.ts`):**
    - Menguji seluruh 4 sinyal anti-kecurangan (termasuk pengecualian perangkat mandor sah, shift malam berizin, dan multi-flag), RBAC 4 peran + isolasi lintas `orgId`, serta uji integrasi ujung-ke-ujung G8-1 + G8-2 + G8-3 (paritas total upah proyek === total debit `hpp_labor`, pembagian hari ke 2 proyek `0.5 + 0.5`, kasbon bersaldo, tarif kosong `missing_rate`, dan larangan status `"lunas"` tanpa konfirmasi nyata).
  - **Laporan Gerbang & Papan Kerja (`docs/finance/PHASES/G8-report.md`, `docs/finance/PROGRESS.md`, `docs/finance/CHANGELOG.md`):**
    - Menerbitkan laporan gerbang `G8-report.md`, menandai Fase **G8** seluruhnya `DONE`, dan menyiapkan Fase **G7** sebagai fase berikutnya sesuai urutan `G8 → G7 → G9 → G10 → G11`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; menguji integrasi penuh dengan `hpp_labor`, `hutang_gaji`, `project_labor_accrual`, dan `payroll_liability_settlement`.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada `G8-3` (migrasi G8 tetap `20261124190000_g8_hrd_project_labor_accrual.sql` berstatus `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g8AntiFraudRbacAndGate.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah kontrak tool agent; menyediakan fungsi domain deterministik untuk pemeriksaan anti-kecurangan kehadiran dan penyaringan RBAC HRD.
- **Cara Rollback:** `git revert` commit PR ini.

## [G8-2] 2026-11-24 — Model Kehadiran `day_fraction`, Tarif Beriwayat `effectiveFrom`, Akrual Harian Upah Proyek (`Dr hpp_labor / Cr hutang_gaji`), Gaji Kantor Opex, BPJS/PPh 21 Konfigurabel, & Kasbon Bersaldo
- **Branch / PR:** `feat/g8-2-project-labor-accrual-day-fraction-kasbon`
- **Fase:** G8 (Hardening HRD, Payroll Jujur, & Kebenaran Buku Besar Gaji — G8-2)
- **Perubahan & Alasan:**
  - **Template Jurnal & COA (`packages/domain/src/journal.ts`, `apps/web/src/types/financeV2.ts`, `apps/web/src/lib/financeV2Calc.ts`):**
    - Menambahkan `'hutang_gaji'` pada `JournalAccountRole`, `PARTY_DIMENSION_ROLES` (wajib `party_id`), `AccountType`, `ACCOUNT_TYPE_LABEL` (`'Hutang Gaji & Upah'`), serta cakupan quick ratio & rute di `financeV2Calc.ts`.
    - Menambahkan 3 kode kejadian tertutup pada `FINANCE_EVENT_CODES`: `'project_labor_accrual'`, `'office_payroll_accrual'`, `'payroll_liability_settlement'`.
    - Menambahkan template seimbang (`toRupiah`): `projectLaborAccrual` (`Dr hpp_labor / Cr hutang_gaji`), `officePayrollAccrual` (`Dr beban_opex / Cr hutang_gaji`), dan `payrollLiabilitySettlement` (`Dr hutang_gaji / Cr kas + Cr piutang` saat ada potongan kasbon).
  - **Domain Deterministik HRD–Keuangan (`packages/domain/src/hrdPayroll.ts`):**
    - `validateDailyAttendanceSplits`: memvalidasi setiap `dayFraction` berada pada `(0, 1]` dan jumlah per `(workerId, workDate) <= 1.0` (mendukung pembagian 1 hari ke 2+ proyek, mis. `0.5 + 0.5`).
    - `resolveAttendanceProjectFromSchedule`: menebak proyek dari jadwal harian PM (`dailyAssignments`); `needsConfirmation: false` bila cocok rencana dan `true` bila berbeda/tanpa rencana/ambigu.
    - `resolveEffectiveCompensationRate`: memilih tarif `daily | borongan | monthly` dengan `effectiveFrom <= workDate` terbaru (prioritas tarif per orang lalu tarif per peran) tanpa fallback Rp 150.000; mengembalikan `status: 'missing_rate'` + pertanyaan jika kosong atau `<= 0`.
    - `buildDailyProjectLaborAccruals`: menghitung upah reguler (`dayFraction * dailyRate`, `boronganUnits * unitRate`, atau prorata bulanan sesuai `laborPolicy`) + lembur sesuai `laborPolicy`, menghasilkan entri seimbang `Dr hpp_labor (projectId) / Cr hutang_gaji (partyId)` dan menjaga invarian **total upah per proyek === total debit `hpp_labor` proyek di buku besar** (0 jurnal tebakan untuk pekerja `missing_rate`).
    - `buildOfficeMonthlyPayrollAccrual`: membukukan gaji bulanan karyawan kantor ke `beban_opex` (`Dr beban_opex / Cr hutang_gaji`), bukan beban proyek (`hpp_labor`), disertai draf BPJS & PPh 21 konfigurabel.
    - `calculatePayrollStatutoryDrafts`: menghitung draf BPJS & PPh 21 100% dari `statutoryConfig` (mengembalikan `config_required` bila kosong) dan selalu berlabel `"Draf untuk ditinjau konsultan pajak — bukan nasihat hukum/pajak berlisensi"`.
    - `computeKasbonSettlement`: membatasi potongan kasbon dengan `maxDeductionPct`, membawa `remainingKasbonBalance`, dan menghasilkan template jurnal seimbang `payrollLiabilitySettlement(grossPayable, deductedAmount)`.
  - **Migrasi SQL Lokal (`my-supabase-project/supabase/migrations/20261124190000_g8_hrd_project_labor_accrual.sql`, `BLOCKED remote`):**
    - Memperluas `planner_finance_accounts_type_check` & `seed_default_chart_of_accounts` dengan `'hutang_gaji'`.
    - Membuat tabel `planner_attendance_project_splits` (`day_fraction CHECK (day_fraction > 0 AND day_fraction <= 1)`, trigger integritas, `journal_entry_id ON DELETE RESTRICT`), `planner_compensation_rate_history`, `planner_daily_assignments`, dan `planner_org_labor_policies` dengan RLS ketat `is_org_member` tanpa mutasi tabel jurnal.
  - **Dokumentasi:** Memperbarui `docs/finance/ACCOUNTING-MODEL.md`, `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 14), `docs/finance/PROGRESS.md`, dan `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** `hutang_gaji`, `project_labor_accrual`, `office_payroll_accrual`, `payroll_liability_settlement`.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124190000_g8_hrd_project_labor_accrual.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g8ProjectLaborAccrual.test.ts`.
- **Dampak ke Tool Agent:** Menambah kode kejadian tertutup akrual gaji/upah pada `FINANCE_EVENT_CODES` & `buildJournalTemplate`; tetap tunduk pada aturan `validateJournalDimensions` (`party_id` wajib untuk `hutang_gaji`).
- **Cara Rollback:** `git revert` commit PR ini.

## [G8-1] 2026-11-24 — Hapus Klaim "LUNAS/BERHASIL DITRANSFER" Palsu, Hapus Tarif Cadangan Tersembunyi, & Perbaiki Posting Jurnal Gaji Anti-Swallow
- **Branch / PR:** `feat/g8-1-remove-fake-disbursement-fix-payroll-errors`
- **Fase:** G8 (Hardening HRD, Payroll Jujur, & Kebenaran Buku Besar Gaji — G8-1)
- **Perubahan & Alasan:**
  - **Hapus Klaim Lunas Palsu & Transfer Palsu (`apps/web/src/services/aiHrdPayrollService.ts`, `apps/web/src/components/hr/AiHrdPayrollModal.tsx`):**
    - Menambahkan antarmuka pluggable `PayrollPaymentProvider` (`createPayoutBatch`, `verifyPaymentConfirmation`) dan tipe konfirmasi eksplisit `PaymentConfirmation` (`provider_webhook` | `manual_owner_confirmation`).
    - Memecah alur menjadi `preparePayrollDisbursementBatch` (tahap persiapan berstatus `'awaiting_payment_confirmation'`) dan `confirmPayrollDisbursementBatch` (hanya menandai `'paid'` bila ada `paymentConfirmation` nyata yang terverifikasi + SoD `confirmedBy !== preparedBy` untuk konfirmasi manual + posting jurnal sukses dengan UUID `planner_payroll_entries.id` valid). `executeMayarDisbursementBatch` dipertahankan sebagai wrapper kompatibilitas yang menolak menandai `'paid'` / `'LUNAS'` tanpa `paymentConfirmation`.
    - Menghapus `${batchRef}_${item.userId}` non-UUID dan menggantinya dengan validasi UUID ketat (`isValidUuid`) dari baris `planner_payroll_entries.id`.
    - Memperbarui `generateSlipGajiMessage` / alias `formatWhatsAppSlip`: tanpa konfirmasi nyata wajib menulis `"Status: *MENUNGGU KONFIRMASI PEMBAYARAN*"`, dan hanya menulis `"Status: *LUNAS (TERKONFIRMASI)*"` bila `item.status === 'paid' && item.paymentConfirmed === true` (menghapus total `"LUNAS & BERHASIL DITRANSFER ✅"`).
    - Memperbarui UI `AiHrdPayrollModal.tsx` agar jujur menampilkan status menunggu konfirmasi pembayaran dan memblokir pencairan bila masih ada pekerja tanpa tarif resmi.
  - **Hapus Tarif Cadangan `150000` & Hardcode Tersembunyi di `analyzeFieldPayroll`:**
    - Menambahkan `laborPolicy?: LaborPolicyConfig` (`standardWorkDaysPerMonth`, `overtimeThresholdDays`, `overtimeMultiplier`, `maxKasbonDeductionPct`).
    - Menghapus fallback `150000`: pekerja dengan `daily_rate`/`monthly_salary` kosong atau `<= 0` ditandai `rateStatus: 'missing_rate'`, `requiresRateQuestion: true`, `baseRate: 0`, `grossSalary: 0`, dan dicatat ke `missingRateQuestions` / `aiObservations`.
    - Menghapus `Math.max(0, gross + overtimeBonus - kasbon)` yang menyembunyikan kekurangan kasbon: menghitung `appliedKasbonDeduction = Math.min(totalKasbon, totalEarnings, maxDeductible)` dan mencatat eksplisit `remainingKasbonBalance` serta `kasbonShortfall` agar saldo utang kasbon tidak pernah hilang (`appliedKasbonDeduction + remainingKasbonBalance === totalKasbon`).
  - **Anti-Swallow Error Posting Jurnal (`apps/web/src/services/payrollService.ts`, `apps/web/src/services/financeV2/payrollJournalBridge.ts`, `apps/web/src/pages/HrEmployees.tsx`):**
    - Pada `updatePayrollStatus` dan `reviewBonRequest`, menghapus pola `catch (journalErr) { console.error(...); }` yang menelan error. Jika posting jurnal gagal saat menandai `'paid'`, sistem melakukan rollback kompensasi ke status sebelumnya (atau menandai `[JOURNAL_POST_FAILED]` jika rollback gagal) lalu melempar error.
    - Pada `aiHrdPayrollService`, kegagalan posting jurnal mengembalikan/mengikat status `'journal_post_failed'` + `journalError`, menjaga baris DB tidak `'paid'`, dan melempar `PayrollJournalPostError`.
    - Pada `payrollJournalBridge.ts`, melempar error jika akun sistem `kas`/`laba` tidak tersedia atau tautan `journal_entry_id` gagal.
- **Akun / Template Jurnal Tersentuh:** Tetap memakai `postPayrollDisbursementJournal` (`payroll_disbursement`) dan `postBonDisbursementJournal` (`bon_disbursement`) dengan referensi UUID valid.
- **Migrasi SQL:** Tidak ada migrasi SQL baru.
- **Tes Ditambah / Diperbarui:** `apps/web/src/lib/financeV2/__tests__/g8PayrollTruthAndNoFakePaid.test.ts` & `apps/web/src/services/aiHrdPayrollService.test.ts`.
- **Dampak ke Tool Agent:** Menjamin agen tidak pernah mengklaim transfer/lunas palsu dan tidak pernah menebak tarif gaji lapangan.
- **Cara Rollback:** `git revert` commit PR ini.

## [G6] 2026-11-24 — Penutupan Program G0–G6, Hardening Minor G5, Uji E2E Siklus Penuh, Panduan Pengguna, & Laporan Akhir Jujur
- **Branch / PR:** `feat/g6-program-closure-e2e-docs`
- **Fase:** G6 (Program Closure, Hardening, Full-Program E2E, & Documentation Gate — G6)
- **Perubahan & Alasan:**
  - **Hardening Minor G5 (`packages/domain/src/autonomyGovernance.ts`):**
    - Memperbaiki penentuan `requiresApproval` pada `authorizeAgentAction` menjadi `isHighRisk || (request.requiresApproval ?? orgPolicy.autonomyLevel !== 'L2')` agar `request.requiresApproval: false` tidak pernah bisa menonaktifkan kewajiban persetujuan manusia pada aksi berisiko tinggi (`dividen`, `tutup_proyek`, `tutup_periode`, `write_off`, `pinjaman_antar_proyek`, `pembayaran_keluar` pita `large` / di atas ambang).
    - Menambahkan uji regresi pada `apps/web/src/lib/financeV2/__tests__/g5TrustAndAttackSim.test.ts` (memastikan bypass `requiresApproval: false` pada `dividen` ditolak dengan `approval_required` dan `requiresApproval: true`).
  - **Uji E2E Siklus Bisnis Penuh Terpadu G0–G5 (`apps/web/src/lib/financeV2/__tests__/g6FullProgramE2E.test.ts`):**
    - Menjalankan satu simulasi siklus bisnis jasa/kontraktor terpadu (`PT Karya Konstruksi Nusantara`) yang merangkai modul nyata lintas G0 (COA 4-kategori, DP `uang_muka_klien`, pengakuan pendapatan progres, pinjaman antar proyek 4-baris, Neraca seimbang, penjaga imutabilitas), G1 (ekstraksi nota OCR -> `prepareEntry` -> `commitEntry`, penolakan prompt injection, impor mutasi bank CSV BCA + pencocokan + rekonsiliasi kas, deteksi duplikat & nominal janggal), G2 (aging 5 bucket, skor risiko klien, peringatan proyek, cron multitenant, draf penagihan WA L1 + SoD + audit log, checklist tutup bulan 6 butir), G3 (forecast 13 minggu, margin + EAC, rekomendasi harga, what-if, prioritas hutang, penjaga narasi menolak halusinasi, `buildAdvisorBriefTool <= 400` token), G4 (budget vs actual, KPI CFO, simulasi dividen 2 mode, laporan direksi PDF deterministik ber-SHA-256 identik, pajak konfigurabel berlabel draf konsultan pajak, penyusutan menolak `periode_terkunci`, amortisasi & skenario tahunan), dan G5 (shadow mode, promosi L2 & larangan L2 berisiko tinggi, auto-demote L2->L1, hardening `requiresApproval: false`, kill switch/SoD/cap/lintas-tenant, memori koreksi, prosedur insiden jurnal pembalik seimbang + post-mortem, dan ekspor audit JSON/CSV ber-SHA-256).
  - **Dokumentasi Penutupan Program:**
    - Memperbarui `docs/finance/DEPLOY-RUNBOOK.md` (tabel ringkasan lengkap Langkah 1 s.d. 13 `F0`–`G5`, aktivasi awal `L1` + Mode Bayangan).
    - Memperbarui `docs/finance/FINAL-REPORT.md` (laporan jujur F0–F4 & G0–G6: bukti deterministik vs pengujian sintetis/in-memory, status `BLOCKED remote`, sisa risiko, rekomendasi `L1` + Mode Bayangan, dan syarat objektif `L2`).
    - Menerbitkan `docs/finance/USER-GUIDE-ROLES.md` (panduan praktis Bahasa Indonesia untuk 3 peran: Asisten Keuangan, Financial Advisor, CFO).
    - Menerbitkan `docs/finance/PHASES/G6-report.md` dan memperbarui `docs/finance/PROGRESS.md` (`COMPLETED` / `DONE`) serta `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru maupun mutasi tabel jurnal; memakai seluruh template `FINANCE_EVENT_CODES` eksisting dalam uji E2E terpadu.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada G6 (total tetap 13 file migrasi lokal `F0`–`G5` berstatus `BLOCKED remote`).
- **Tes Ditambah / Diperbarui:** `apps/web/src/lib/financeV2/__tests__/g6FullProgramE2E.test.ts` & `apps/web/src/lib/financeV2/__tests__/g5TrustAndAttackSim.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah signature tool agent; memperketat penjaga otorisasi aksi berisiko tinggi pada `authorizeAgentAction`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G5] 2026-11-24 — Kepercayaan, Otonomi Berbasis Bukti, SoD, Ekspor Audit, Prosedur Insiden, Simulasi Serangan, & Laporan Gerbang G5
- **Branch / PR:** `feat/g5-trust-autonomy-governance-security`
- **Fase:** G5 (Trust, Evidence-Based Autonomy, Governance, & Security Gate — G5)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/autonomyGovernance.ts`:
    - `resolveAmountBand` & `evaluateShadowAgreement(records)`: mengukur kesepakatan Mode Bayangan (draf agen vs keputusan akhir manusia) per kombinasi `(intent, category, amountBand)` (`small <= 1jt`, `medium 1jt..10jt`, `large > 10jt`), menghitung `sampleCount`, `agreedCount`, `agreementRate`, dan `criticalErrorCount` (salah nominal, salah pihak, duplikat, salah arah).
    - `evaluateAutonomyPromotion(sliceMetrics, policy?)`: menerapkan ambang konservatif `D-G5-01` (`minSamples = 30`, `minAccuracy = 0.98`, `maxCriticalErrors = 0`), **melarang keras** aksi berisiko tinggi (`dividen`, `tutup_proyek`, `tutup_periode`, `write_off`, `pinjaman_antar_proyek`, `pembayaran_keluar` pita `large`/di atas ambang) naik ke `L2`, dan memicu **auto-demote `L2 -> L1`** segera bila terjadi `criticalErrorCount > 0` atau `agreementRate < minAccuracy`.
    - `authorizeAgentAction(request, orgPolicy, dailyUsage)`: menegakkan isolasi lintas-tenant (`cross_tenant_forbidden`), kill switch (`kill_switch_active`), hierarki wewenang (`role_escalation_forbidden`), Segregation of Duties (`self_approval_forbidden`), idempotensi (`duplicate_payment_blocked`), batas nominal harian (`daily_amount_cap_exceeded`), dan kuota token/biaya (`token_budget_exceeded` / `cost_budget_exceeded`).
    - `buildAuditTrailExport(logs, format: 'json' | 'csv')`: mengekspor jejak audit lengkap (`orgId`, `actorId`, `actorType`, `model`, `promptTokens`, `completionTokens`, `evidenceAttachmentHash`, `journalEntryId`, `createdAt`) secara deterministik ber-SHA-256.
    - `recordUserCorrectionSignal(existingMemory, correction)`: menyimpan sinyal koreksi slot/kategori sambil menolak tegas upaya penyimpanan `debit`, `credit`, `journalLines`, atau rumus/nominal perhitungan LLM (`accounting_math_signal_forbidden`).
  - Menambahkan modul pemulihan insiden `packages/domain/src/incidentRecovery.ts`:
    - `proposeMispostingReversalAndPostmortem(incident)` & `approveMispostingReversalPostmortem(postmortem, approval)`: memvalidasi jurnal asli append-only (menolak `mutateOriginalAttempt` dengan `jurnal_tidak_boleh_diubah`), menyusun usulan jurnal pembalik seimbang 100% (`debit <-> credit`, `referenceType: 'reversal'`, `requiresHumanApproval: true`), menghasilkan dokumen post-mortem terstruktur dengan `autonomyDemotionTriggered: true` dan `status: 'awaiting_approval'`, serta menegakkan SoD saat persetujuan.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124180000_g5_trust_autonomy_governance.sql` (`BLOCKED remote`): tabel `planner_shadow_evaluations` (append-only trigger), `planner_autonomy_policies` (`UNIQUE(org_id, intent, category, amount_band)`), dan `planner_incident_postmortems` (`REFERENCES planner_journal_entries(id) ON DELETE RESTRICT`, `CHECK (approved_by IS NULL OR approved_by <> created_by)`) dengan RLS ketat `is_org_member` tanpa mutasi tabel jurnal.
  - Menambahkan suite TDD & simulasi serangan `apps/web/src/lib/financeV2/__tests__/g5TrustAndAttackSim.test.ts` (menguji shadow mode, promosi & auto-demote L2, **5 simulasi serangan wajib** yang seluruhnya ditolak, prosedur insiden, ekspor audit JSON/CSV, memori koreksi, dan struktur SQL G5).
  - Memperbarui `docs/finance/DECISIONS.md` (`D-G5-01`), `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 13), `docs/finance/PROGRESS.md` (Fase `G5` `DONE`, menyiapkan `G6`), `docs/finance/CHANGELOG.md`, dan menerbitkan laporan gerbang `docs/finance/PHASES/G5-report.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah template akun baru atau memutasi tabel jurnal; memakai validator `linesAreBalanced` dari `packages/domain/src/journal.ts` untuk menyusun usulan jurnal pembalik `referenceType = 'reversal'`.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124180000_g5_trust_autonomy_governance.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g5TrustAndAttackSim.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah kontrak tool agent eksisting; menyediakan lapisan tata kelola otorisasi, shadow mode, auto-demote, ekspor audit, dan prosedur insiden deterministik untuk eksekutor & admin UI.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G4-2] 2026-11-24 — Modul Pajak Konfigurabel, Aset Tetap & Penyusutan Terjadwal, Pendanaan/Cicilan, Skenario Tahunan, & Laporan Gerbang G4
- **Branch / PR:** `feat/g4-2-cfo-tax-assets-financing-annual-plan`
- **Fase:** G4 (CFO Tax, Capital Assets, Financing, Annual Plan, & Gerbang G4 — G4-2)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/cfoTaxAndCapital.ts` dengan seluruh nominal integer rupiah (`toRupiah`), `provenance`, dan disclaimer wajib:
    - `calculateTaxDraftAndCalendar(input)`: menghitung draf PPN Keluaran, PPN Masukan, PPN Kurang/(Lebih) Bayar, dan PPh (`pph_final_konstruksi` | `pph_badan` | `pph_final_umkm`) serta `calendar` setor/lapor **100% dari `TaxProfileConfig`** tanpa tarif hardcode; mengembalikan `config_required` bila tarif/konfigurasi kosong, mengeluarkan `"Wajib verifikasi tarif ke regulasi terkini"` bila `verifiedAt` kosong atau `> 180` hari, dan selalu menyertakan disclaimer `"Draf untuk ditinjau konsultan pajak — bukan nasihat hukum/pajak berlisensi"` (`TAX_DRAFT_DISCLAIMER`).
    - `evaluateAssetCapitalization(item, capitalizationThresholdRupiah)`: membandingkan nilai perolehan vs `capitalizationThresholdRupiah` (dapat diatur, default `5_000_000` sesuai `D-F1-02`) dan masa manfaat `> 12` bulan (`capitalize_fixed_asset` vs `expense_opex`).
    - `buildScheduledDepreciationPlan(assets, periodMonth, lockedPeriods)`: menghitung penyusutan bulanan garis lurus (`straight_line`) dibatasi agar nilai buku tidak pernah turun di bawah `residualValue`, menghasilkan template jurnal seimbang `depreciationExpense(amount)` (`Dr beban_penyusutan / Cr akumulasi_penyusutan`), dan **menolak tegas (`ok: false`, `reason: 'periode_terkunci'`, `entries: []`)** bila `periodMonth` masuk `lockedPeriods`.
    - `buildLoanAmortizationSchedule(loan)` & `evaluateWorkingCapitalFundingNeed(forecast13w, minCashBufferRupiah)`: menghasilkan jadwal cicilan bulanan (pokok, bunga, sisa pokok akhir tepat `0`, dampak arus kas) dan rekomendasi kapan serta berapa modal kerja tambahan dibutuhkan saat `minEndingCash < minCashBufferRupiah`.
    - `buildAnnualScenarioPlan(input)`: menyusun proyeksi 12 bulan × 3 skenario (`conservative`, `base`, `growth`) meliputi pendapatan, HPP, opex, laba bersih, kas akhir tiap bulan, ringkasan tahunan, dan `provenance`.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124170000_g4_cfo_tax_config_and_loans.sql` (`BLOCKED remote`): tabel `planner_org_tax_configs` (`UNIQUE(org_id)`) dan `planner_financing_loans` dengan RLS ketat `is_org_member` tanpa mutasi tabel jurnal.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/cfoTaxAndCapital.test.ts` (uji multi-tarif pajak bebas hardcode + `config_required` + `verifiedAt > 180` hari, ambang kapitalisasi & penolakan penyusutan periode terkunci, amortisasi sisa pokok 0 & kebutuhan modal kerja, rencana tahunan 12 bulan × 3 skenario, serta uji struktural SQL `20261124170000_g4_cfo_tax_config_and_loans.sql`).
  - Memperbarui `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 12), `docs/finance/DECISIONS.md` (`D-G4-01`), `docs/finance/PROGRESS.md` (Fase `G4` `DONE`, menyiapkan `G5`), `docs/finance/CHANGELOG.md`, dan menerbitkan laporan gerbang `docs/finance/PHASES/G4-report.md`.
- **Akun / Template Jurnal Tersentuh:** Memakai template eksisting `depreciationExpense` (`Dr beban_penyusutan / Cr akumulasi_penyusutan`) dari `packages/domain/src/journal.ts`; tidak memutasi tabel jurnal.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124170000_g4_cfo_tax_config_and_loans.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/cfoTaxAndCapital.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah signature tool agent; menyediakan fungsi deterministik pajak konfigurabel, aset tetap, amortisasi pinjaman, dan rencana tahunan bebas perhitungan LLM.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G4-1] 2026-11-24 — CFO Anggaran vs Aktual, KPI, Kebijakan Dividen 2 Mode, & Laporan Bulanan Bergaya Direksi (Deterministik + Ekspor PDF)
- **Branch / PR:** `feat/g4-1-cfo-budget-kpi-board-report-dividend`
- **Fase:** G4 (CFO Analytics, Board Monthly Reporting, & Kebijakan Dividen — G4-1)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/cfoAnalytics.ts` dengan seluruh nominal integer rupiah (`toRupiah`), `provenance`, dan disclaimer wajib `"Bukan nasihat hukum/pajak berlisensi"` (`CFO_ANALYTICS_DISCLAIMER`):
    - `computeBudgetVsActual(input)`: menghitung perbandingan anggaran vs aktual (`monthly` & `annual`) untuk pos `opexItems` dan `projectItems` beserta ringkasan kelompok/keseluruhan, `variance`, `variancePct`, `status` (`under_budget` | `on_track` | `over_budget`), dan penjelasan deterministik (`explanation`) untuk varians signifikan (`|variancePct| >= 10%`).
    - `computeCfoKpis(input)`: menghitung seluruh KPI wajib secara deterministik (`netCash`, `runwayMonths` + `runwayLabel` aman bila `burn <= 0`, `grossMarginPct`, `netMarginPct`, `dsoDays`, `dpoDays`, `receivableToRevenueRatioPct`, `clientConcentrationTop1Pct`, `clientConcentrationTop3Pct`, `teamUtilizationPct`) tanpa `NaN`/`Infinity` pada kasus `revenue === 0` / `hpp === 0` / `burn === 0`, lengkap dengan `assumptions` dan `provenance`.
    - `simulateDividendPolicyComparison(input)`: membandingkan kebijakan dividen **per proyek** vs **per bisnis** di bawah batasan `availableCash`, cadangan opex (`opexReserveMultiplier * monthlyOpexPlan`), dan saldo `labaDitahan`, menjamin batas kas tersedia dan cadangan opex tidak pernah dilanggar serta menghasilkan rekomendasi berbasis likuiditas (`per_bisnis` | `per_proyek` | `hold`).
    - `buildBoardMonthlyReport(input)`: menyusun laporan bulanan bergaya direksi (`pageOne`: `executiveSummary`, `kpis`, `topRisks`, `decisionsRequired`, `dividendPolicySummary`; `appendix`: `budgetVsActual`, `projectMargins`, `agingSummary`), mengisolasi transaksi & tagihan periode terkunci (`lockedPeriodMonth`) dari periode bulan berikutnya, serta menghitung `deterministicHash` (SHA-256 via `computeDeterministicSha256` atas JSON kanonis tanpa timestamp acak).
    - `renderBoardReportPdfHtml(report)`: menghasilkan HTML cetak 1 halaman eksekutif + lampiran siap ekspor PDF yang deterministik 100% (tanpa random ID atau `new Date()`, dengan HTML escaping penuh).
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/cfoAnalytics.test.ts` (10 tes yang menguji `computeBudgetVsActual` bulanan/tahunan + batas tepat 10%, seluruh KPI termasuk kasus batas 0, simulasi dividen 2 mode, reproduksibilitas hash & HTML 100% identik, HTML escaping, serta isolasi integritas periode terkunci `lockedPeriodMonth`).
  - Memperbarui `docs/finance/CHANGELOG.md` dan `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template atau mutasi tabel jurnal.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/cfoAnalytics.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah tool agent; menyediakan fungsi analitik CFO deterministik murni di `packages/domain/src/cfoAnalytics.ts` tanpa perhitungan LLM.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G3-2] 2026-11-24 — Penjaga Angka & Provenance Narasi Advisor, Backtest Forecast 13 Minggu, Tool `get_advisor_brief`, & Laporan Gerbang G3
- **Branch / PR:** `feat/g3-2-advisor-tools-narration-guard-backtest`
- **Fase:** G3 (Financial Advisor Deterministik, Penjaga Narasi, & Gerbang G3 — G3-2)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/advisorNarrationGuard.ts`:
    - `formatAdvisorMobileAnswer(input)`: menyusun jawaban ringkas layar ponsel 5 bagian terstruktur (kesimpulan 1 kalimat -> angka kunci + sumber -> asumsi -> risiko -> langkah disarankan + disclaimer `"Bukan nasihat hukum/pajak berlisensi"`) dengan anggaran `<= 400` estimasi token.
    - `extractNumbersFromNarrative(text, opts?)` & `verifyNarrativeNumbersMatchSource(narrativeText, allowedNumbers, opts?)`: mengekstrak seluruh angka nominal rupiah (`Rp 15.000.000`, `-Rp 24.000.000`, `15jt`, `500rb`), persentase (`12,5%`), dan angka berdiri sendiri (mengecualikan nomor urut daftar `1.`/`2.`, tanggal ISO `YYYY-MM-DD`, pengenal alfanumerik, dan `allowedLiteralTokens` seperti `"13 minggu"`). Bila ada satu saja angka tanpa sumber di `allowedNumbers`, mengembalikan `{ ok: false, unsourcedNumbers, reason: 'unsourced_numbers_detected' }` (tolak jawaban).
    - `runCashFlowForecastBacktest(cases)`: menjalankan `forecastCashFlow13Weeks` (skenario `base`) terhadap realisasi kas mingguan aktual (`actualEndingCashByWeek`), menghitung MAPE per kasus, `overallMapePct`, `normalMapePct`, `shockMapePct`, dan `failedMapePct`, serta menandai kasus dengan `mapePct > 20` atau kas negatif tak terprediksi sebagai `failedCase: true` beserta `failureCause` secara jujur tanpa menyembunyikan kasus gagal (`datasetKind: 'synthetic'`).
  - Menambahkan tool agent deterministik `buildAdvisorBriefTool(input)` di `agent-core/src/advisorTools.ts` (`<= 400` token JSON, `summary`, `metrics` ber-`source`/`period`, `assumptions`, `risks`, `nextSteps`, `disclaimer`) dan mendaftarkan `get_advisor_brief` di `agent-core/src/registry.ts` pada domain spesialis `'advisor'` (menjaga batas `toolsFor('finance', 'manager').length <= 8` dan `toolsFor('manager', 'manager').length <= 8` tetap terpenuhi) beserta regenerasi `docs/agent/AGENT_MANUAL.md`, `agent-core/functions.json`, `agent-core/mcp.json`, dan `agent-core/fixtures.json`.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/advisorGuardAndBacktest.test.ts` (uji format ponsel `<= 400` token, penolakan halusinasi angka palsu, backtest 5 jendela sintetis 3 normal + 2 shock/gagal, serta `buildAdvisorBriefTool` `<= 400` token & 100% angka lolos penjaga narasi).
  - Memperbarui `docs/finance/AGENT-GUIDE.md` (tetap `<= 1.500` token), `docs/finance/PROGRESS.md` (Fase `G3` `DONE`, menyiapkan `G4`), `docs/finance/CHANGELOG.md`, dan menerbitkan laporan gerbang `docs/finance/PHASES/G3-report.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template atau mutasi tabel jurnal.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/advisorGuardAndBacktest.test.ts`.
- **Dampak ke Tool Agent:** Menambah tool read-only `get_advisor_brief` untuk spesialis `'advisor'` (`minRole: 'manager'`); `finance/manager` tetap 8 tool; output dibatasi `<= 400` token dan seluruh angka narasi dijaga oleh `verifyNarrativeNumbersMatchSource`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G3-1] 2026-11-24 — Mesin Analisis Deterministik Financial Advisor (Forecast 13 Minggu, Analisis Margin Proyek, Rekomendasi Harga, What-If, & Prioritas Bayar)
- **Branch / PR:** `feat/g3-1-forecast-margin-pricing-whatif`
- **Fase:** G3 (Financial Advisor Deterministik & Simulasi — G3-1)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/financialAdvisor.ts` dengan seluruh nominal integer rupiah (`toRupiah`), `provenance` (sumber data, periode, `asOfDate`, `assumptions`), dan disclaimer wajib `"Bukan nasihat hukum/pajak berlisensi"` (`FINANCIAL_ADVISOR_DISCLAIMER`):
    - `forecastCashFlow13Weeks(input)`: proyeksi arus kas 13 minggu (91 hari) dalam 3 skenario (`base`, `worst`, `best`) dari `openingCash`, `receivables`, `payables`, `monthlyOpexPlan` (dibagi mingguan `× 3/13`), dan `scheduledProjectTermins`, menghasilkan 13 baris mingguan (`weekIndex: 1..13`, `weekStart`, `weekEnd`, `inflows`, `outflows`, `netCashFlow`, `endingCash`), `firstNegativeCashDate`, `minEndingCash`, `endingCashWeek13`, `assumptions`, dan `provenance`.
    - `analyzeProjectMargin(input)`: analisis 6 kategori RAP vs realisasi (`material`, `labor`, `equipment`, `overhead`, `other`, `uncategorized`) dengan `variance`, `variancePct`, **EAC** (`cpi_performance` `actualTotal / (progressPct / 100)` saat `progressPct >= 10` & `actualTotal > 0`, atau `baseline_remaining_rap` saat `< 10%`), `projectedFinalMargin`, `projectedMarginPct`, dan `topVarianceDrivers` terurut dari selisih over-budget terbesar.
    - `recommendProjectPricing(input)`: menghitung margin historis (`minMarginPct`, `medianMarginPct`, `maxMarginPct`) dan rentang harga penawaran (`lowPrice`, `recommendedPrice`, `highPrice`) saat `similarProjects.length >= minSampleSize` (default `3`), serta fallback margin katalog (`-5% / 0% / +5%`, `usedFallback: true`, catatan `"Sampel proyek serupa < 3; menggunakan margin katalog"`) saat sampel kurang dari 3.
    - `runAdvisorWhatIf(baseForecastInput, scenario)`: simulasi 3 skenario (`client_delay`, `take_new_project`, `pay_payable_early`) terhadap forecast `base`, mengembalikan `cashImpactWeek13`, `minCashDelta`, `beforeFirstNegativeDate`, `afterFirstNegativeDate`, `profitImpact`, `assumptions`, dan `provenance`.
    - `prioritizePayables(payables, availableCash, asOfDate)`: penentuan skor prioritas deterministik (`sudah jatuh tempo > segera jatuh tempo > tagihan proyek aktif/kritis > denda/pajak`) dan alokasi kas utuh (`recommendedPayNow`, `deferOrNegotiate`, `remainingCashAfterPriority`) tanpa pernah melebihi `availableCash`.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/financialAdvisor.test.ts` yang menguji seluruh 5 fungsi domain deterministik beserta invarian `worst <= base <= best`, 6 kategori margin & EAC, cabang pricing historis vs fallback, 3 skenario what-if, dan hierarki alokasi hutang.
  - Memperbarui `docs/finance/PROGRESS.md` & `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template atau mutasi tabel jurnal; modul advisor bersifat murni read-only & deterministik.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/financialAdvisor.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah signature tool agent; menyediakan mesin analisis deterministik yang bebas perhitungan oleh LLM serta menyertakan `provenance` dan disclaimer wajib.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G2-2] 2026-11-24 — Mesin Pengingat Multitenant (Cron), Draf Penagihan (WA/Email), Jejak Audit, & Laporan Gerbang G2
- **Branch / PR:** `feat/g2-2-cron-reminders-collection-drafts-audit`
- **Fase:** G2 (Keuangan Proaktif & Penutupan Periode — G2-2 & Gerbang G2)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/reminderScheduler.ts`:
    - `buildTenantProactiveReminders(orgId, input, asOfDate, options?)`: memfilter ketat seluruh entitas hanya untuk `orgId` bersangkutan (menolak item lintas tenant & mencatat `crossTenantRejectedCount`), menghasilkan 5 jenis pengingat deterministik (`payable_due`, `receivable_overdue`, `termin_ready_to_bill`, `missing_receipt_attachment`, `journal_needs_review`) dengan `dedupeKey` idempoten per hari (`${orgId}:${reminderType}:${entityId}:${asOfDate}`) dan nominal bulat rupiah.
    - `buildCollectionMessageDraft(input)`: menyusun draf pesan penagihan Bahasa Indonesia sopan (`whatsapp` / `email`) lengkap dengan nomor invoice, nominal rupiah deterministik, & `provenance`; menegakkan aturan keras pada `L0` dan `L1` (serta pengiriman eksternal) bahwa `status` selalu `'pending_approval'` & `autoSendAllowed: false`.
    - `approveAndDispatchCollectionDraft(draft, approval)`: memvalidasi isolasi tenant (`cross_tenant_forbidden`), pemisahan wewenang / SoD (`approvedBy !== draft.createdBy` -> `self_approval_forbidden`), dan keberadaan `auditLogId` non-kosong (`audit_trail_required`) sebelum status berubah ke `'dispatched'`.
    - `runMultiTenantCronBatch(tenants, asOfDate)`: mengeksekusi `buildTenantProactiveReminders` secara terisolasi per `orgId` dengan penjaga lapis kedua terhadap kebocoran lintas organisasi.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124160000_g2_proactive_reminders_audit.sql` (`BLOCKED remote`): tabel append-only `planner_proactive_audit_logs` (trigger `BEFORE UPDATE OR DELETE`, `ERRCODE = '55000'`), tabel `planner_finance_reminders` (`UNIQUE(org_id, dedupe_key)`), tabel `planner_collection_drafts` (`CHECK (approved_by IS NULL OR approved_by <> created_by)`, `CHECK (status <> 'dispatched' OR (approved_by IS NOT NULL AND audit_log_id IS NOT NULL))`), serta RLS ketat `is_org_member` bebas mutasi tabel jurnal.
  - Menambahkan layanan `apps/web/src/services/financeV2/proactiveAssistantService.ts` (`runTenantReminderCron`, `runIsolatedMultiTenantCron`, `createCollectionDraft`, `approveAndRecordCollectionDispatch`).
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/proactiveMultitenantAudit.test.ts` (isolasi multi-tenant, 0 kebocoran lintas org, aturan L0/L1, penolakan `audit_trail_required` / `self_approval_forbidden` / `cross_tenant_forbidden`, idempotensi `dedupeKey` 5 jenis pengingat, mock service, & uji struktural SQL).
  - Memperbarui `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 11), `docs/finance/PROGRESS.md` (menandai Fase `G2` `DONE` & menyiapkan `G3`), `docs/finance/CHANGELOG.md`, dan menerbitkan laporan gerbang `docs/finance/PHASES/G2-report.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template atau mutasi tabel jurnal; layanan proaktif membaca metrik buku besar & mencatat pengingat, draf penagihan, dan jejak audit pada tabel terpisah.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124160000_g2_proactive_reminders_audit.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/proactiveMultitenantAudit.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah signature tool agent; menyediakan penjadwal pengingat multitenant, penyusun draf WA/Email tanpa hitung LLM, dan penjaga persetujuan SoD + audit trail wajib.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G2-1] 2026-11-24 — Umur Piutang/Hutang (Aging), Skor Risiko Klien, Peringatan Proyek/Kas, & Checklist Tutup Bulan Otomatis
- **Branch / PR:** `feat/g2-1-aging-risk-alerts-month-close`
- **Fase:** G2 (Keuangan Proaktif & Penutupan Periode — G2-1)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/proactiveFinance.ts` dengan seluruh kalkulasi bilangan bulat rupiah (`toRupiah`) dan `provenance` eksplisit:
    - `computeAgingSchedule(items, asOfDate, options?)`: mendukung `kind: 'receivable' | 'payable'`, mengelompokkan item jatuh tempo ke 5 bucket (`current`, `days_1_30`, `days_31_60`, `days_61_90`, `over_90`), menghitung total per bucket, `totalOutstanding`, `totalOverdue`, ringkasan per `partyId` (`byParty`), serta menolak pencampuran piutang dan hutang.
    - `scoreClientCollectionRisk(input)`: menghitung secara deterministik `latePaymentRate`, `avgDaysLate`, `maxDaysOverdue`, `overdueRatio`, skor risiko `0..100`, pita risiko (`'low' | 'medium' | 'high' | 'critical'`), `reasons[]`, dan `provenance`.
    - `evaluateProjectProactiveAlerts(projects, asOfDate)`: menghasilkan peringatan deterministik per proyek untuk `project_over_budget` (`warning` `>= 90%` RAP, `critical` `> 100%` RAP), `project_cash_low` (`< 15%` sisa RAP atau `< Rp 5.000.000` saat proyek aktif), dan `dp_received_zero_progress` (saldo DP masuk `> 0` dengan `progressPct === 0`).
    - `evaluateMonthCloseChecklist(input)`: mengevaluasi 6 butir wajib tutup bulan (`receipts_complete`, `bank_reconciled`, `accruals_reviewed`, `depreciation_posted`, `opex_vs_plan_reviewed`, `zero_needs_review`) beserta `opexVariance` dan menetapkan `readyToClose = true` hanya jika 0 butir berstatus `'block'`.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/proactiveFinance.test.ts` yang memverifikasi seluruh 5 bucket aging piutang/hutang, skor risiko klien (`low` vs `critical`), 3 jenis alert proyek + proyek sehat, serta checklist tutup bulan (`readyToClose: true` vs pemblokiran bank/needs_review).
  - Memperbarui `docs/finance/PROGRESS.md` & `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template atau mutasi jurnal; modul membaca/mengevaluasi metrik deterministik dari data buku besar & proyek.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/proactiveFinance.test.ts`.
- **Dampak ke Tool Agent:** Tidak mengubah signature tool agent; menyediakan fungsi domain deterministik bagi briefing/alert proaktif dan checklist tutup bulan tanpa perhitungan oleh LLM.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G1-3] 2026-11-24 — Deteksi Duplikat & Nominal Janggal, 4 Intent Baru, Evaluasi Held-Out/Adversarial, & Laporan Gerbang G1
- **Branch / PR:** `feat/g1-3-duplicate-anomaly-intents-eval`
- **Fase:** G1 (Alur Bukti, Mutasi Bank, Deteksi Duplikat/Anomali, & Evaluasi Adversarial — G1-3 & Gerbang G1)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/anomalyDetection.ts`:
    - `detectDuplicateEntry(candidate, existingEntries, { dateWindowDays })`: mendeteksi duplikat kuat dari kesamaan `attachmentHash` (`reason: 'duplicate_attachment_hash'`, `severity: 'high'`), kesamaan `invoiceNumber` + `partyId` (`reason: 'duplicate_invoice_number'`, `severity: 'high'`), serta duplikat sedang dari nominal integer rupiah identik + selisih tanggal `<= dateWindowDays` (default 2 hari) + proyek/pihak sama (`reason: 'duplicate_amount_date_entity'`, `severity: 'medium'`), lengkap dengan `matches` & `provenance`.
    - `detectAnomalousAmount(candidate, historicalAmounts, { rapRemainingBudget, highAmountThreshold, zScoreThreshold })`: mendeteksi nominal `<= 0` (`invalid_non_positive`), `>= highAmountThreshold` (default Rp 100.000.000, `above_approval_threshold`), `> 1.25 × rapRemainingBudget` (`exceeds_rap_remaining`), outlier statistik (`sampleCount >= 4` dan `zScore >= 2.5` atau `>= 4 × median`, `statistical_outlier`), serta indikasi salah ketik nol berlebih (`possible_extra_zero_typo`), mengembalikan `{ isAnomalous, flags, stats, requiresHumanConfirmation }`.
  - Memperbarui `packages/domain/src/receiptExtraction.ts` (`detectPromptInjection`) dan `packages/domain/src/money.ts` (`firstRupiah` & `parseCostCommand` agar angka di akhir nama proyek seperti `"Ruko Bu Ana 1 500rb"` tidak salah bergabung menjadi token nominal tidak valid).
  - Memperbarui `agent-core/src/financeEntryEngine.ts` (dan re-ekspor `apps/web/src/lib/financeEntryEngine.ts` + `agent-core/src/registry.ts` + artefak `docs/agent/AGENT_MANUAL.md`, `functions.json`, `mcp.json`, `fixtures.json`):
    - Menambahkan 4 intent baru (`FINANCE_AGENT_INTENTS` = 13 intent, `FinanceIntent`): `catat_invoice_terbit` (`receivable_accrual`, wajib `project_id` + `party_id`), `catat_termin_diterima` (`client_termin`, wajib `project_id`), `catat_retensi` (`client_retention_hold` / `client_retention_release`, wajib `project_id` + `party_id`), dan `catat_gaji` (`project_cost_labor` vs `opex_expense`), sambil menjaga 100% klasifikasi 9 intent lama & 218 kasus gold F3.
    - Menambahkan penjaga prompt injection (`prompt_injection_detected`) serta integrasi opsional `detectDuplicateEntry` & `detectAnomalousAmount` di `prepareEntry` yang menurunkan `auto_commit` menjadi `ask_back` / `confirm_one_tap` dengan `warnings` jelas (tingkat salah-auto-commit = 0).
  - Menambahkan runner evaluasi G1 (`loadG1EvalCases`, `evaluateG1FinanceSet`) di `agent-core/src/financeEvalRunner.ts` dan dua dataset terpisah:
    - `evals/finance/g1_dev_set.yaml` (20 kasus: 4 intent baru, duplikat, & anomali).
    - `evals/finance/g1_heldout_adversarial.yaml` (30 kasus tahan/adversarial: typo, slang Indonesia, campur EN-ID, nominal janggal `possible_extra_zero_typo` & `Rp 250jt`, dua proyek mirip nama `Ruko Bu Ana 1` vs `Ruko Bu Ana 2`, prompt injection, duplikat, & 4 intent baru).
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/g1AnomalyAndEval.test.ts` & memperbarui assertion jumlah intent di `apps/web/src/lib/financeEntryEngine.test.ts`.
  - Memperbarui `docs/finance/AGENT-GUIDE.md` (~1.302 token `<= 1.500`), menerbitkan laporan gerbang `docs/finance/PHASES/G1-report.md`, memperbarui `docs/finance/PROGRESS.md` (menandai Fase `G1` `DONE` & menyiapkan `G2`), dan `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; 4 intent baru memetakan ke template tertutup eksisting (`receivable_accrual`, `client_termin`, `client_retention_hold`, `client_retention_release`, `project_cost_labor`, `opex_expense`).
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g1AnomalyAndEval.test.ts`.
- **Dampak ke Tool Agent:** `prepare_entry` kini mendukung 13 intent tertutup (9 lama + 4 G1), validasi prompt injection, serta warning duplikat & anomali nominal yang menurunkan `auto_commit` menjadi `ask_back`/`confirm_one_tap`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G1-2] 2026-11-24 — Impor Mutasi Bank (BCA/Mandiri/BRI/BNI/Generic CSV), Pencocokan Otomatis, & Rekonsiliasi Kas
- **Branch / PR:** `feat/g1-2-bank-statement-reconciliation`
- **Fase:** G1 (Alur Bukti, Mutasi Bank, & Rekonsiliasi Kas — G1-2)
- **Perubahan & Alasan:**
  - Menambahkan modul domain deterministik `packages/domain/src/bankStatement.ts`:
    - `parseBankStatementCsv`: deteksi otomatis & parser CSV/TSV format bank Indonesia (BCA `Tanggal,Keterangan,Cabang,Jumlah,Saldo` dengan `CR`/`DB` & tanggal `DD/MM` via `yearHint`, Mandiri/BRI/BNI `Tanggal,Deskripsi,Debit,Kredit,Saldo`, dan Generic CSV), menghasilkan nominal integer rupiah (`> 0`), `entryDate` (`YYYY-MM-DD`), `direction` (`'in' | 'out'`), `runningBalance` opsional, serta `rowHash` SHA-256 deterministik untuk deduplikasi impor ulang.
    - `matchBankStatementToLedger`: pencocokan 1-to-1 deterministik berdasarkan arah sama, nominal integer rupiah eksak sama, selisih tanggal `<= dateToleranceDays` (default 3 hari), dengan skor kemiripan teks keterangan/pihak (`computeDescriptionSimilarity`) sebagai tie-breaker. Kandidat dengan skor sama (`tied_ledger_candidates` / `tied_bank_rows`) **tidak pernah auto-match** dan dimasukkan ke `ambiguousMatches`; baris tanpa pasangan masuk `unmatchedBankRows` (`status: 'unmatched'`) dan `unmatchedLedgerLines`.
    - `deriveReconciliationItems` & `reconcileCashVsBank`: menghitung `rawDifference = bankEndingBalance - bookCashBalance`, memilah item penjelas (`bank_fee`, `bank_interest`, `deposit_in_transit`, `outstanding_withdrawal`), serta menentukan status `'reconciled'` hanya jika `unexplainedDifference === 0` (selain itu `'needs_review'`) lengkap dengan `provenance`.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124151000_g1_2_bank_reconciliation.sql` (`BLOCKED remote`): tabel `planner_bank_statement_rows` (`UNIQUE(org_id, wallet_account_id, row_hash)`, `matched_journal_id REFERENCES planner_journal_entries(id) ON DELETE RESTRICT`), tabel `planner_bank_reconciliations`, dan RLS berbasis `is_org_member` bebas mutasi tabel jurnal.
  - Menambahkan layanan `apps/web/src/services/financeV2/bankReconciliationService.ts` (`importAndMatchBankStatement`, `runCashBankReconciliation`, `resolveBankStatementMatch`, `loadWalletLedgerCashLines`) yang mengintegrasikan domain deterministik dengan tabel Supabase tanpa mutasi jurnal.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/bankReconciliation.test.ts` (BCA, Mandiri, BRI, BNI, Generic CSV, deduplikasi `rowHash`, pencocokan 1-to-1, toleransi tanggal, deteksi kandidat ambigu, antrean `unmatched`, rekonsiliasi `'reconciled'` vs `'needs_review'`, layanan Supabase mock, dan uji struktural SQL).
  - Memperbarui `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 10), `docs/finance/PROGRESS.md`, dan `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; membaca baris buku besar pada akun dompet `kas` (`debit - credit`) secara read-only.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124151000_g1_2_bank_reconciliation.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/bankReconciliation.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool agent; angka rekonsiliasi kas vs bank dihitung penuh oleh kode deterministik dari buku besar.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G1-1] 2026-11-24 — Ekstraksi Nota/Struk/Invoice -> Draf `prepare_entry` & Lampiran Bukti Terikat ke Jurnal
- **Branch / PR:** `feat/g1-1-receipt-extraction-attachment`
- **Fase:** G1 (Alur Bukti, Nota OCR, & Review Terstruktur — G1-1)
- **Perubahan & Alasan:**
  - Menambahkan parser & normalizer deterministik `packages/domain/src/receiptExtraction.ts` (`extractReceiptFields`, `buildPrepareEntryFromReceipt`, `computeDeterministicSha256`) untuk teks OCR nota/struk/invoice Indonesia: mengekstrak `entryDate` (via `parseTanggal`), `supplierName`, `invoiceNumber`, `items`, `subtotalAmount`, `taxAmount` (PPN/pajak), `totalAmount` (integer rupiah via `parseRupiah`), dan `contentHash` SHA-256 deterministik untuk deteksi duplikat.
  - Menghitung skor keyakinan per-field (`fieldConfidence`) & `overallConfidence` (`0..1`), menyusun flag `warnings` (`sum_items_mismatch_total`, `missing_date`, `low_confidence_total`, `prompt_injection_detected`, dll.), serta membersihkan segmen prompt injection sebelum membangun teks slot `prepare_entry`. Seluruh hasil ekstraksi **selalu berstatus `draft` (`requiresReview: true`)**, tidak pernah auto-commit dan tidak pernah memilih debit/kredit.
  - Menambahkan adapter `apps/web/src/lib/financeEntryEngine.ts` (`prepareFinanceEntry` yang mendelegasikan ke `agent-core/src/financeEntryEngine.ts`) dan layanan `apps/web/src/services/financeV2/receiptAttachmentService.ts` (`extractReceiptToDraft`, `saveReceiptDraftAttachment`, `findDuplicateAttachmentByHash`, `bindAttachmentToJournal`, `loadAttachmentsForJournal`) agar nota selalu menghasilkan draf ber-token dengan `attachmentMeta` (`attachmentHash`, `provenance`) terikat dan lampiran diikat ke `journal_entry_id` saat `commit_entry`.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124150000_g1_1_journal_attachments.sql` (`BLOCKED remote`): tabel `planner_journal_attachments` (`journal_entry_id REFERENCES planner_journal_entries(id) ON DELETE RESTRICT`), indeks `(org_id, sha256_hash)` & `(journal_entry_id)`, RLS `is_org_member` (`worker` SELECT, `manager` INSERT & UPDATE pengikatan `NULL -> UUID` saja), serta trigger `planner_guard_journal_attachment_binding()` penolak hapus/ubah bukti yang sudah terikat jurnal.
  - Menambahkan suite TDD `apps/web/src/lib/financeV2/__tests__/receiptExtraction.test.ts` (nota toko bangunan PPN 11%, struk SPBU, invoice vendor, nota buram/mismatch, prompt injection, non-auto-commit `extractReceiptToDraft`, pengikatan `bindAttachmentToJournal`, dan uji struktural SQL).
  - Memperbarui `docs/finance/AGENT-GUIDE.md`, `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 9), `docs/finance/PROGRESS.md`, dan `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak menambah akun/template baru; memakai template tertutup `prepare_entry` yang sudah ada dan mengikat lampiran bukti via `planner_journal_attachments.journal_entry_id`.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124150000_g1_1_journal_attachments.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/receiptExtraction.test.ts`.
- **Dampak ke Tool Agent:** Alur OCR nota selalu masuk melalui `prepare_entry` sebagai draf (`requiresReview: true`, tanpa auto-commit) dan mengikat `attachmentHash` + `provenance`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-7/G0-8] 2026-11-24 — Uji Migrasi Sintetis Skala Besar, Paritas Lokal Offline Owner, & Laporan Gerbang G0
- **Branch / PR:** `feat/g0-7-8-staging-parity-report`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-7, G0-8, & Penutupan Gerbang G0)
- **Perubahan & Alasan:**
  - **G0-7:** Menambahkan skrip CLI mandiri Node ESM `scripts/g0-staging-migration-dryrun.mjs` (+ definisi tipe `scripts/g0-staging-migration-dryrun.d.mts`) dengan PRNG deterministik Mulberry32 yang membangkitkan dataset sintetis besar (**25 proyek, 350 realisasi biaya 6 tipe RAP termasuk uncategorized, 150 pemasukan DP/termin/pelunasan/retensi, piutang, hutang, modal, dividen — total 596 transaksi**) dan menguji rekonsiliasi F1 serta Neraca pasca-migrasi.
  - **G0-7 Tes:** Menambahkan `apps/web/src/lib/financeV2/__tests__/g0StagingDryRun.test.ts` yang menjalankan `reconcileF1Migration` nyata (`dryRun: true` lalu `dryRun: false`) dan `buildBalanceSheetFromBalances` pada dataset sintetis besar (non-mutasi dry-run, keseimbangan 485 jurnal reklasifikasi, `matched === true`, kesetaraan `kas`/`piutang`/`hutang`/`netProfit + dpReclassified`/`uangMukaKlien`, Neraca seimbang, dan 0 akun beban di `aktiva[]`).
  - **G0-8:** Menambahkan skrip 100% **offline** `scripts/g0-owner-local-parity-check.mjs` (+ `scripts/g0-owner-local-parity-check.d.mts`) dengan mode `--input <path-ke-export.json>` dan `--demo-synthetic` untuk membandingkan laporan operasional (`project_incomes`, `cost_realizations`, `opex_realizations`, mengecualikan `status IN ('dividend','cancelled')` & `deleted_at != null`) vs buku besar (`journal_entries`, `journal_lines`, `finance_accounts`) pada Total Pendapatan, Total HPP, Total Opex, Laba Bersih, Total Kas, Neraca (`isBalanced`, bebas beban di aktiva), serta melaporkan anomali (`missingJournalEntryId`, `unbalancedJournals`, `needs_review = true`).
  - **G0-8 Tes:** Menambahkan `apps/web/src/lib/financeV2/__tests__/g0OwnerParityScript.test.ts` dengan uji statis keamanan offline (terbukti bebas modul/API jaringan), uji `--demo-synthetic`, dan uji deteksi anomali via `--input`.
  - **Dokumentasi & Gerbang G0:** Menerbitkan `docs/finance/PHASES/G0-report.md`, menambahkan panduan ekspor & eksekusi lokal owner pada `docs/finance/DEPLOY-RUNBOOK.md`, dan memperbarui `docs/finance/PROGRESS.md` (menandai seluruh `G0-1`..`G0-8` `DONE` dan menyiapkan `G1`).
- **Akun / Template Jurnal Tersentuh:** Tidak mengubah logika runtime aplikasi atau skema DB; memverifikasi seluruh akun COA F1 (`kas`, `piutang`, `hutang_dagang`, `uang_muka_klien`, `modal_disetor`, `dividen`, `laba`, `pendapatan_proyek`, `hpp_*`, `beban_opex`) melalui simulasi & skrip paritas offline.
- **Migrasi SQL:** Tidak ada migrasi SQL baru pada PR ini (seluruh migrasi G0 `g0_1`, `g0_3`, `g0_4`, `g0_2`, `g0_5`, `g0_6` tetap lokal berstatus `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/g0StagingDryRun.test.ts`, `apps/web/src/lib/financeV2/__tests__/g0OwnerParityScript.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool agent.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-6] 2026-11-24 — Identitas Pihak via `party_id` & Pinjaman Antar Proyek via Jurnal Double-Entry
- **Branch / PR:** `feat/g0-6-party-id-interproject-loan`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-6)
- **Perubahan & Alasan:**
  - Menambahkan `'interproject_loan_disbursement'` dan `'interproject_loan_repayment'` ke `FINANCE_EVENT_CODES` & `buildJournalTemplate` serta helper 4-baris seimbang `interprojectLoanDisbursement(amount)` & `interprojectLoanRepayment(amount)` (`side: 'from' | 'to'`) di `packages/domain/src/journal.ts`.
  - Membuat modul domain `packages/domain/src/party.ts` (`normalizePartyName`, `resolvePartyId` yang mendahulukan `partyId` lalu exact normalized name/alias sambil menolak ambigu, `aggregatePartyBalancesById`, dan `aggregatePartyBalancesFromJournalLines` berbasis `party_id`).
  - Memperbarui `apps/web/src/lib/financeV2/partyLedger.ts` & `apps/web/src/services/financeV2/partyLedgerService.ts` agar mengelompokkan dan mencari pihak berdasarkan `party_id` (dengan fallback `normalizePartyKey` hanya untuk data legacy tanpa `party_id`), serta memperbarui `payableService.ts`, `receivableService.ts`, dan `apps/web/src/types/financeV2.ts` agar menyimpan & meneruskan `partyId` ke baris jurnal hutang/piutang dan mendukung `JournalReferenceType` `'interproject_loan'` & `'interproject_loan_repayment'`.
  - Menambahkan layanan `apps/web/src/services/financeV2/interprojectLoanService.ts` (`postInterprojectLoan`, `postInterprojectLoanRepayment`, `computeInterprojectLoanBalancesFromLines`, `loadInterprojectLoanBalances`) yang membaca & menulis langsung ke buku besar (via RPC dengan fallback `postJournalEntry`).
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124145000_g0_6_party_id_and_interproject_loans.sql` (`BLOCKED remote`): memperluas `planner_journal_entries_reference_type_check`, menambah kolom + indeks `party_id` secara idempoten pada `planner_payables`, `planner_receivables`, `planner_project_incomes`, `planner_cost_realizations`, dan membuat RPC append-only `public.planner_post_interproject_loan(...)`.
  - Menambahkan suite pengujian `apps/web/src/lib/financeV2/__tests__/partyAndInterprojectLoan.test.ts` (jurnal 4-baris seimbang pencairan & pelunasan, dampak L/R = 0 & kas konsolidasi = 0, penolakan proyek sama / nominal <= 0, resolusi & agregasi `party_id`, `validateJournalDimensions`, layanan `payableService`/`receivableService`/`interprojectLoanService`, serta uji struktural SQL).
  - Memperbarui `docs/finance/ACCOUNTING-MODEL.md`, `docs/finance/DECISIONS.md` (`D-G0-03`), `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 8), dan `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** `piutang`, `hutang_lain`, `kas`, `kas_tujuan`, `hutang_dagang`, `hutang_pajak` (`interproject_loan_disbursement`, `interproject_loan_repayment`, `reference_type = 'interproject_loan' | 'interproject_loan_repayment'`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124145000_g0_6_party_id_and_interproject_loans.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/partyAndInterprojectLoan.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; identitas pihak kini deterministik via `party_id` dan pinjaman antar proyek tercatat penuh di buku besar.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-5] 2026-11-24 — Pengakuan Pendapatan DP Berbasis Progres / Termin Terjadwal
- **Branch / PR:** `feat/g0-5-revenue-recognition`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-5)
- **Perubahan & Alasan:**
  - Menambahkan `'dp_revenue_recognition'` ke `FINANCE_EVENT_CODES`, helper `recognizeDownPaymentRevenue(amount)` (`Dr uang_muka_klien, Cr pendapatan_proyek`), serta cabang pada `buildJournalTemplate` di `packages/domain/src/journal.ts`.
  - Membuat modul domain deterministik `packages/domain/src/revenueRecognition.ts`: tipe `RevenueRecognitionMethod` (`'termin' | 'progress_pct'`), `computeRecognizableRevenue(input)` (menjamin bilangan bulat rupiah dan batas atas `dpReceivedTotal` tanpa over-recognition), dan `buildScheduledRecognitionPlan(projects, periodMonth)`.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124144000_g0_5_revenue_recognition.sql` (status `BLOCKED remote`): menambah kolom `revenue_recognition_method` pada `planner_projects` (`DEFAULT 'termin'`), menambah `'revenue_recognition'` pada `planner_journal_entries_reference_type_check`, membuat tabel `planner_revenue_recognition_schedules` + RLS `is_org_member`, dan fungsi idempoten `public.planner_recognize_project_dp_revenue(...)` yang memposting jurnal append-only tanpa mutasi tabel jurnal.
  - Membuat layanan `apps/web/src/services/financeV2/revenueRecognitionService.ts` (`planMonthlyRevenueRecognition`, `postRevenueRecognition` via RPC dengan fallback `postJournalEntry` memakai `recognizeDownPaymentRevenue`), memperbarui `JournalReferenceType` di `apps/web/src/types/financeV2.ts`, serta mengekspor alias `postJournalEntry` di `apps/web/src/services/financeV2/journalService.ts`.
  - Menambahkan suite pengujian `apps/web/src/lib/financeV2/__tests__/revenueRecognition.test.ts` (progres bertahap `0% -> 30% -> 75% -> 100% -> 120%`, mode `'termin'` persentase & nominal eksplisit, `buildScheduledRecognitionPlan`, uji struktural SQL, dan uji layanan RPC/fallback).
  - Memperbarui `docs/finance/ACCOUNTING-MODEL.md`, `docs/finance/DECISIONS.md` (`D-G0-02`), `docs/finance/OPEN-QUESTIONS.md` (`Q-05`), `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 7), dan `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** `uang_muka_klien`, `pendapatan_proyek` (`dp_revenue_recognition`, `reference_type = 'revenue_recognition'`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124144000_g0_5_revenue_recognition.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/revenueRecognition.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; proyek kini mendukung pengakuan pendapatan DP bertahap yang idempoten di buku besar.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-2] 2026-11-24 — Migrasi RPC Atomik ke Akun F1 & Paritas SQL vs Domain
- **Branch / PR:** `feat/g0-2-rpc-f1-parity`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-2)
- **Perubahan & Alasan:**
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124143000_g0_2_rpc_f1_accounts.sql` (status `BLOCKED remote`): menambahkan `public.planner_hpp_account_type_for_rap(p_rap_type text)` (`IMMUTABLE`), memperbarui `planner_create_project_income_atomic` (`+ p_party_id DEFAULT NULL`, drop overload lama) ke akun F1 (`uang_muka_klien`, `piutang_retensi`, `piutang`, `pendapatan_proyek`, `kas`), memperbarui `planner_create_cost_realization_atomic` (`+ p_party_id DEFAULT NULL`, drop overload lama) ke `Dr hpp_<type>` (`needs_review = (v_hpp_type = 'hpp_uncategorized')`) & `Cr hutang_dagang` (akrual) / `Cr kas` (tunai), serta memperbarui `planner_backfill_cost_journals()` agar memakai `planner_hpp_account_type_for_rap` dengan `project_id` & `needs_review` tanpa memakai akun legacy `laba`.
  - Menambahkan spesifikasi paritas tunggal `resolveProjectIncomeTemplate` & `resolveProjectCostTemplate` di `packages/domain/src/journal.ts` serta memindahkan `projectExpense`/`projectIncome` agar tidak memakai `'laba'` untuk pencatatan proyek baru.
  - Memperbarui jalur fallback TS di `apps/web/src/services/financeV2/projectJournalBridge.ts`, `apps/web/src/services/incomeService.ts`, `apps/web/src/services/costService.ts`, `apps/web/src/services/financeV2/journalService.ts`, dan `apps/web/src/types/financeV2.ts` (`needsReview`) agar memakai akun F1 yang sama, serta menyesuaikan fixture COA F1 di `apps/web/src/services/financeV2/__tests__/f0AccountingCorrectness.test.ts`.
  - Menambahkan suite tes paritas `apps/web/src/lib/financeV2/__tests__/rpcDomainParity.test.ts` yang memverifikasi paritas 100% antara SQL di `20261124143000_g0_2_rpc_f1_accounts.sql` dan `packages/domain/src/journal.ts` + runtime `projectJournalBridge.ts`.
  - Memperbarui `docs/finance/ACCOUNTING-MODEL.md`, `docs/finance/DEPLOY-RUNBOOK.md` (Langkah 6), dan `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** `uang_muka_klien`, `piutang_retensi`, `piutang`, `pendapatan_proyek`, `hpp_material`, `hpp_labor`, `hpp_equipment`, `hpp_overhead`, `hpp_other`, `hpp_uncategorized`, `hutang_dagang`, `kas`.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124143000_g0_2_rpc_f1_accounts.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/rpcDomainParity.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; transaksi pemasukan & biaya proyek dari UI maupun RPC kini langsung masuk ke akun F1 yang sama dengan jalur agent.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-4] 2026-11-24 — Jaminan Trigger Imutabilitas Jurnal & Tes Penolakan Mutasi
- **Branch / PR:** `feat/g0-4-immutability-guard`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-4)
- **Perubahan & Alasan:**
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124142000_g0_4_immutability_guard.sql` (status `BLOCKED remote`): memperbarui secara idempoten `public.planner_reject_journal_mutation()` dengan `RAISE EXCEPTION 'jurnal_tidak_boleh_diubah' USING ERRCODE = '55000'`, memasang ulang trigger `BEFORE UPDATE OR DELETE` pada `planner_journal_entries` (`planner_journal_entries_no_mutation`), `planner_journal_lines` (`planner_journal_lines_no_mutation`), dan `planner_journal_allocations` (`planner_journal_allocations_no_mutation`), serta memastikan RLS aktif tanpa policy `UPDATE`/`DELETE`/`ALL` pada ketiga tabel jurnal.
  - Menambahkan modul penjaga kontrak `apps/web/src/lib/financeV2/immutabilityGuard.ts` (`assertJournalOperationAllowed`, `JournalImmutabilityError`, `JOURNAL_IMMUTABLE_TABLES`).
  - Menambahkan suite pengujian otomatis `apps/web/src/lib/financeV2/__tests__/journalImmutability.test.ts` yang mencakup: (1) uji statis layanan TS di `apps/web/src/services/**` bebas `.update()`/`.delete()` pada tabel jurnal, (2) uji statis migrasi SQL pasca-phase3 (`20261124*`) bebas mutasi jurnal (kecuali file lama F1 yang telah digantikan G0-1), (3) uji struktural SQL terhadap `20261104140000_planner_phase3_ledger.sql` & `20261124142000_g0_4_immutability_guard.sql`, dan (4) uji kontrak perilaku ledger append-only yang menolak `UPDATE`/`DELETE` dengan `'jurnal_tidak_boleh_diubah'` sambil mengizinkan `INSERT` & jurnal pembalik (`reversal`).
  - Memperbaiki klaim asal trigger imutabilitas pada `docs/finance/DEPLOY-RUNBOOK.md` (dari fase 3 `20261104140000_planner_phase3_ledger.sql` & diperkuat G0-4 `20261124142000_g0_4_immutability_guard.sql`, bukan F0) serta mendokumentasikan urutan migrasi G0 (`g0_1`, `g0_3`, `g0_4`), dan memperbarui `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** Seluruh tabel buku besar (`planner_journal_entries`, `planner_journal_lines`, `planner_journal_allocations`); koreksi tetap menggunakan jurnal pembalik (`reference_type = 'reversal'`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124142000_g0_4_immutability_guard.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/journalImmutability.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; kontrak append-only buku besar kini dijamin oleh trigger SQL (3 tabel) + tes statis/struktural/kontrak di CI.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-3] 2026-11-24 — Perbaikan Taksonomi Kategori Akun (`pendapatan`/`beban`) & Neraca
- **Branch / PR:** `feat/g0-3-account-taxonomy-neraca`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-3)
- **Perubahan & Alasan:**
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124141000_g0_3_account_taxonomy.sql` (status `BLOCKED remote`): memperluas `planner_finance_accounts_category_check` menjadi `('aktiva', 'pasiva', 'pendapatan', 'beban')`, memperbarui kategori baris akun existing (`pendapatan_proyek` $\rightarrow$ `'pendapatan'`, `hpp_*`/`beban_opex`/`beban_penyusutan` $\rightarrow$ `'beban'`), memperbarui `seed_default_chart_of_accounts`, dan memperbarui trigger `planner_apply_line_balance()` agar `'aktiva'` & `'beban'` memakai `NEW.debit - NEW.credit` serta `'pasiva'` & `'pendapatan'` memakai `NEW.credit - NEW.debit`.
  - Memperluas tipe `AccountCategory` di `apps/web/src/types/financeV2.ts` dan `JournalLineEnriched['accountCategory']` di `apps/web/src/lib/financeV2/reports/types.ts` menjadi `'aktiva' | 'pasiva' | 'pendapatan' | 'beban'`, serta menyelaraskan `balanceDelta`, `balancesFromLines`, `loadReportData`, `normalCategoryForAccountType`, dan `rollupByCategory`.
  - Mengekstrak fungsi murni `buildBalanceSheetFromBalances(balanceMap, asOfDate)` di `apps/web/src/lib/financeV2/reports/balanceSheetReport.ts` (dan menyelaraskan `apps/web/src/services/financeV2/balanceSheetService.ts`): mengecualikan akun `'pendapatan'` & `'beban'` dari `aktiva[]`/`pasiva[]`, menghitung `computedCurrentProfit = SUM(pendapatan) - SUM(beban)`, dan menggabungkannya secara konsisten dengan akun `'laba'` legacy (tanpa double-counting) pada sisi `pasiva[]` sebagai `"Laba Periode Berjalan (Dari Buku Besar)"` agar `Total Aktiva === Total Pasiva`.
  - Memperbarui `docs/finance/ACCOUNTING-MODEL.md` (tabel COA 4 kategori), `docs/finance/DECISIONS.md` (`D-G0-01`), dan `docs/finance/PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** `pendapatan_proyek` (`pendapatan`), `hpp_material`, `hpp_labor`, `hpp_equipment`, `hpp_overhead`, `hpp_other`, `hpp_uncategorized`, `beban_opex`, `beban_penyusutan` (`beban`), serta agregasi `laba` pada Neraca.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124141000_g0_3_account_taxonomy.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/balanceSheetTaxonomy.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; laporan Neraca dari buku besar kini bersih dari kebocoran akun beban/pendapatan.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [G0-1] 2026-11-24 — Perbaikan Rekonsiliasi Migrasi F1 Nyata (Append-Only & Dry-Run Rollback)
- **Branch / PR:** `feat/g0-1-real-migration-reconciliation`
- **Fase:** G0 (Koreksi Fondasi Kebenaran — G0-1)
- **Perubahan & Alasan:**
  - Memperbaiki `apps/web/src/lib/financeV2/reconciliation.ts` yang sebelumnya menyalin `after = { ...before }` secara hardcode: kini membentuk jurnal reklasifikasi append-only yang seimbang (`Dr hpp_<rapType> / Cr laba` untuk biaya lama, `Dr laba / Cr pendapatan_proyek` untuk pemasukan non-DP, dan `Dr laba / Cr uang_muka_klien` untuk DP dengan pelacakan `dpReclassified` eksplisit), menerapkannya pada salinan saldo akun (`applyReclassificationJournalsToAccounts`), menghitung `after` secara independen dari buku besar pasca-posting (`summarizeAccounts`), dan membandingkan `before` vs `after` secara nyata (`compareF1Reconciliation`) sehingga ketidaksesuaian menghasilkan `matched = false` dan `mismatches` terisi. Menambahkan dukungan idempotensi via `alreadyMigratedReferenceIds`.
  - Menambahkan migrasi SQL lokal `my-supabase-project/supabase/migrations/20261124140000_g0_1_real_f1_migration.sql` (status `BLOCKED remote`): menambah `'f1_migration'` pada `planner_journal_entries_reference_type_check` dan mengganti `planner_migrate_f1_ledger(p_org_id, p_dry_run)` agar tidak lagi melakukan mutasi pada `planner_journal_lines`, menyisipkan jurnal reklasifikasi append-only secara idempoten, menghitung ulang `v_kas_after`/`v_piutang_after`/`v_hutang_after`/`v_uang_muka_after`/`v_laba_after` secara nyata, melakukan rollback subtransaksi (`SQLSTATE 'P0001'`) pada mode dry-run, dan melempar `migrasi_f1_tidak_cocok` apabila mode non-dry-run tidak cocok.
  - Memperluas `apps/web/src/lib/financeV2/__tests__/reconciliation.test.ts` dengan tes jurnal reklasifikasi seimbang, perhitungan `after` independen, injeksi ketidaksesuaian (`matched=false`), non-mutasi dry-run, idempotensi, serta verifikasi struktural file SQL `20261124140000_g0_1_real_f1_migration.sql`.
  - Memperbarui `docs/finance/PROGRESS.md` dengan papan kerja Program G0–G6 (`G0-1` selesai).
- **Akun / Template Jurnal Tersentuh:** `laba`, `hpp_material`, `hpp_labor`, `hpp_equipment`, `hpp_overhead`, `hpp_other`, `hpp_uncategorized`, `pendapatan_proyek`, `uang_muka_klien` (`reference_type = 'f1_migration'`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124140000_g0_1_real_f1_migration.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** 4 kasus uji baru di `apps/web/src/lib/financeV2/__tests__/reconciliation.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool agent; konsistensi saldo COA F1 pasca-migrasi kini terverifikasi nyata.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F4-T2] 2026-11-24 — Uji E2E Siklus Bisnis Penuh, DEPLOY-RUNBOOK, & FINAL-REPORT
- **Branch / PR:** `finance/F4-T2-e2e-full-business-cycle-and-final-report`
- **Fase:** F4 (AI Belajar RAP & E2E) — Penutupan Program F0–F4
- **Perubahan & Alasan:**
  - Menambahkan `apps/web/src/lib/financeV2/__tests__/fullBusinessCycleE2E.test.ts` untuk memverifikasi siklus bisnis lengkap dari awal sampai tutup periode, dividen dua mode, eksekusi agent 3 contoh wajib + aset vs opex, serta kesamaan angka `businessReportFromLedger` == buku besar.
  - Menambahkan `rapLearningEval.test.ts` & `fullBusinessCycleE2E.test.ts` ke `.github/workflows/agent-eval.yml`.
  - Menerbitkan `docs/finance/DEPLOY-RUNBOOK.md` (prosedur aman migrasi SQL F0/F1 yang `BLOCKED remote`) dan `docs/finance/FINAL-REPORT.md` (rangkuman F0–F4 + bagian TINDAKAN PEMILIK).
  - Menutup `PHASES/F4-report.md` & memperbarui `PROGRESS.md` (seluruh fase F0–F4 `DONE`).
- **Akun / Template Jurnal Tersentuh:** Seluruh siklus COA F1 dan template domain pada uji E2E in-memory.
- **Migrasi SQL:** Tidak ada migrasi baru (`F0` & `F1` tetap lokal `BLOCKED remote`, didokumentasikan di `DEPLOY-RUNBOOK.md`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/fullBusinessCycleE2E.test.ts`.
- **Dampak ke Tool Agent:** Validasi end-to-end otomatis di CI bersama gold eval F3 & MAPE eval F4.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F4-T1] 2026-11-24 — AI Belajar RAP dari Proyek Selesai, Fallback Katalog, & Evaluasi MAPE
- **Branch / PR:** `finance/F4-T1-rap-learning-and-eval`
- **Fase:** F4 (AI Belajar RAP & E2E)
- **Perubahan & Alasan:**
  - Membangun `packages/domain/src/rapLearning.ts` (`buildRapLearningDataset`, `generateRapDraftFromHistory`, `computeRapCompletionFeedback`, `evaluateRapPredictionMape`) yang menormalisasi realisasi proyek selesai (`completed`/`finance_closed`) per satuan volume (`m2`/`unit`), mengeluarkan draf rentang `low`/`mid`/`high` beserta *provenance* (`Berdasarkan N proyek serupa` jika $N \ge 3$ atau fallback katalog Estimator jika $N < 3$), serta selalu mewajibkan `requiresOwnerApproval: true`.
  - Menambahkan `apps/web/src/services/financeV2/rapLearningService.ts` (`proposeRapDraftForProject`, `approveRapDraft`, `recordProjectRapCompletionFeedback`).
  - Menambahkan dataset `evals/finance/rap_historical_eval.yaml` (6 proyek selesai historis + 3 proyek *holdout*) dan tes `apps/web/src/lib/rapLearningEval.test.ts`.
  - Menulis `PHASES/F4-plan.md`, `PHASES/F4-report.md`, memperbarui `AGENT-GUIDE.md` & `PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** Membaca realisasi `hpp_*` dari buku besar (`buildProfitLossFromLines`); tidak menulis jurnal langsung tanpa persetujuan RAP.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** `apps/web/src/lib/rapLearningEval.test.ts`, `evals/finance/rap_historical_eval.yaml`.
- **Dampak ke Tool Agent:** AI dapat mengusulkan draf RAP berrentang + *provenance* yang selalu meminta persetujuan pemilik.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F3-T2] 2026-11-24 — Gold Set Evaluasi 218 Kalimat Indonesia pada 2 Model Kecil & Integrasi CI
- **Branch / PR:** `finance/F3-T2-gold-eval-200-two-models`
- **Fase:** F3 (AI Pencatat)
- **Perubahan & Alasan:**
  - Menerbitkan dataset gold `evals/finance/gold_200_id.yaml` (**218** kalimat nyata bahasa Indonesia mencakup 9 intent, singkatan, typo, variasi rupiah/tanggal, 3 kalimat contoh wajib, kasus pengaman periode terkunci, pengeluaran pribadi, proyek ambigu, & ambang aset tetap $\ge \text{Rp }5.000.000$).
  - Menambahkan `agent-core/src/financeEvalRunner.ts` dan `apps/web/src/lib/financeAgentEval.test.ts` yang mengevaluasi 2 profil model kecil (`tier-small-flash-lite` dan `tier-small-haiku-mini`).
  - Memperketat urutan intent & resolusi entitas di `financeEntryEngine.ts` berdasarkan temuan iterasi evaluasi pertama (`pelunasan hutang/piutang` vs `catat_pemasukan`, urutan RAP `overhead -> equipment -> labor -> material`, proyek eksplisit dengan kata `listrik`/`kebersihan`, transfer `dari X ke Y` & `top up Y dari X`, serta isolasi substring nama proyek saat mencocokkan pihak).
  - Menambahkan tes F2 & F3 ke `.github/workflows/agent-eval.yml`, memperbarui `PROGRESS.md`, dan menerbitkan `PHASES/F3-report.md`.
- **Akun / Template Jurnal Tersentuh:** Semua 24 template F1 (via `financeEntryEngine.ts`).
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** `apps/web/src/lib/financeAgentEval.test.ts`, `evals/finance/gold_200_id.yaml`.
- **Dampak ke Tool Agent:** Verifikasi akurasi & anggaran token 2 model kecil berjalan otomatis di CI.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F3-T1] 2026-11-24 — Engine AI Pencatat 9 Intent (`prepare_entry` / `commit_entry`), Klasifikasi 3 Lapis, & Memori Koreksi
- **Branch / PR:** `finance/F3-T1-prepare-commit-classifier-intents`
- **Fase:** F3 (AI Pencatat)
- **Perubahan & Alasan:**
  - Membangun `agent-core/src/financeEntryEngine.ts`: mendukung 9 intent tertutup (`catat_biaya_proyek`, `catat_opex`, `catat_pemasukan`, `bayar_hutang`, `terima_piutang`, `kasbon`, `transfer_kas`, `dividen`, `tanya_saldo`), ekstraksi rupiah/tanggal deterministik, resolusi entitas dengan alias + fuzzy (`needs_choice` maks. 5 kandidat), klasifikasi 3 lapis (`org_rule` -> `domain_rule` -> `llm_closed_choice` maks. 5 kandidat), 3 pita keyakinan (`auto_commit` / `confirm_one_tap` / `ask_back`), penjaga aset vs opex $\ge \text{Rp }5.000.000$, blokir pengeluaran pribadi & periode terkunci, wajib `ownerApproved` untuk dividen, dan `recordFinanceCorrection`.
  - Mendaftarkan `prepare_entry` & `commit_entry` di `agent-core/src/registry.ts` (menjaga batas $\le 8$ tool/spesialis dengan memisahkan tool biaya proyek legacy ke `project`/`purchasing`) serta menyinkronkan `functions.json`, `mcp.json`, `fixtures.json`, dan `AGENT_MANUAL.md`.
  - Menulis `PHASES/F3-plan.md`, memperbarui `AGENT-GUIDE.md` beserta system prompt $\le 1.200$ token, dan menambah `financeEntryEngine.test.ts`.
- **Akun / Template Jurnal Tersentuh:** Semua 24 template kode kejadian di `packages/domain/src/journal.ts` (`source='agent'`, `model`, `prepare_token`).
- **Migrasi SQL:** Tidak ada (kolom metadata sudah disiapkan di migrasi F1).
- **Tes Ditambah:** `apps/web/src/lib/financeEntryEngine.test.ts`.
- **Dampak ke Tool Agent:** Specialist `finance` & `manager` memakai `prepare_entry` + `commit_entry` (9 intent) selain `get_finance_snapshot`.
- **Cara Rollback:** `git revert` commit merge PR ini dan jalankan ulang `writeArtifacts.ts`.

## [F2-T2] 2026-11-24 — Tool `get_finance_snapshot` ($\le 400$ Token) & Laporan Akhir F2
- **Branch / PR:** `finance/F2-T2-agent-finance-snapshot`
- **Fase:** F2 (Tampilan & Snapshot)
- **Perubahan & Alasan:**
  - Menambahkan `agent-core/src/financeSnapshot.ts` (`buildFinanceSnapshot`, `estimateJsonTokens`) yang mengembalikan JSON ringkas $\le 400$ token (~278 token untuk 8 dompet & 8 proyek), membatasi daftar ke maks. 5 item + total, serta mendukung parameter `kind` (`ringkasan`, `laba_rugi`, `neraca`, `arus_kas`).
  - Mendaftarkan `get_finance_snapshot` ke `agent-core/src/registry.ts` (deskripsi 11 kata $\le 25$ kata) dan menjaga `toolsFor('finance' | 'manager', *) <= 8` dengan menata ulang `propose_notification` ke `['project', 'purchasing', 'hr']`.
  - Menjalankan `writeArtifacts.ts` sehingga `agent-core/functions.json`, `agent-core/mcp.json`, `agent-core/fixtures.json`, dan `docs/agent/AGENT_MANUAL.md` tersinkronisasi.
  - Menambah kasus uji `evals/finance/f2_snapshot.yaml`, memperluas `apps/web/src/lib/agentTools.test.ts`, memperbarui `docs/finance/AGENT-GUIDE.md` & `PROGRESS.md`, dan menerbitkan `docs/finance/PHASES/F2-report.md`.
- **Akun / Template Jurnal Tersentuh:** Read-only dari saldo & ringkasan laporan buku besar `financeV2`.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Uji token budget & truncation F2 di `apps/web/src/lib/agentTools.test.ts` + `evals/finance/f2_snapshot.yaml`.
- **Dampak ke Tool Agent:** Specialist `finance` dan `manager` kini memiliki tool `get_finance_snapshot(kind?, project_id?)`.
- **Cara Rollback:** `git revert` commit merge PR ini dan jalankan ulang `writeArtifacts.ts`.

## [F2-T1] 2026-11-24 — 3 Kartu Halaman Depan, Laporan V1 dari Buku Besar, & Dividen 2 Mode
- **Branch / PR:** `finance/F2-T1-three-cards-v1-report-dividend-ui`
- **Fase:** F2 (Tampilan & Snapshot)
- **Perubahan & Alasan:**
  - Menambahkan `overviewCards.ts` + `overviewCardsService.ts` + komponen `FinanceOverviewThreeCards.tsx` untuk menampilkan 3 kartu utama di overview keuangan: (1) Uang & Hutang-Piutang (dompet kas, piutang/retensi, hutang jatuh tempo), (2) Untung/Rugi per Proyek (laba, margin %, RAP vs realisasi), (3) Bisnis Bulan Ini (profit kotor, plan vs realisasi opex, profit bersih).
  - Menambahkan `dividendModes.ts` + komponen `DividendTwoModePanel.tsx` untuk simulasi dan penyusunan jurnal dividen mode `per_proyek` (pool kas bersih proyek + offset piutang owner) dan mode `per_bisnis` (dari Laba Ditahan dengan batas kas dikurangi cadangan $1\times$ opex bulanan terencana sesuai `D-F2-01`).
  - Memperbarui `balanceSheetService.ts` (`computePeriodProfitFromAccounts`), `LaporanPage.tsx` (margin % & tabel profitabilitas per proyek dari buku besar pada tab Laba Rugi), dan `FinanceSandboxOverview.tsx` (aman untuk Demo mode).
  - Menulis `PHASES/F2-plan.md`, menambah `D-F2-01` di `DECISIONS.md`, dan memperbarui `PROGRESS.md`.
- **Akun / Template Jurnal Tersentuh:** `kas`, `piutang`, `piutang_retensi`, `pendapatan_proyek`, `hpp_*`, `beban_opex`, `laba_ditahan`, `dividen` (`businessDividendCash`, `projectDividendCash`).
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/f2OverviewDividend.test.ts`.
- **Dampak ke Tool Agent:** Fondasi data 3 kartu yang sama akan dipakai langsung oleh `get_finance_snapshot` di `F2-T2`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F1-T2] 2026-11-24 — Migrasi SQL Lokal F1, Rekonsiliasi Dry-Run, & Pensiun Penghitung V1
- **Branch / PR:** `finance/F1-T2-migration-reconciliation-retire-v1`
- **Fase:** F1 (Akun Baru & Dimensi Proyek)
- **Perubahan & Alasan:**
  - Menulis migrasi SQL lokal `20261124120000_f1_coa_and_dimensions.sql` (`BLOCKED remote`): memperluas constraint COA, menambah `project_id`/`party_id`/`needs_review` pada `planner_journal_lines`, menambah `source`/`model`/`prepare_token` pada `planner_journal_entries`, memperbarui `seed_default_chart_of_accounts` & `planner_post_journal`, serta menambah RPC `planner_migrate_f1_ledger(org_id, p_dry_run)`.
  - Menambahkan engine rekonsiliasi & dry-run TypeScript di `apps/web/src/lib/financeV2/reconciliation.ts` + tes `reconciliation.test.ts`.
  - Memperbarui `profitLossReport.ts`, `loadReportData.ts`, dan `projectReport.ts` agar membaca akun F1 dan dimensi `project_id`/`party_id` langsung dari baris jurnal, serta mempertahankan kompatibilitas F0.
  - Memensiunkan `financeV1` sebagai penghitung: `businessReportService.ts` kini membaca buku besar `financeV2` via `businessReportFromLedger`.
  - Mencatat keputusan `D-F1-01` & `D-F1-02` di `DECISIONS.md`, memperbarui `ACCOUNTING-MODEL.md`, `PROGRESS.md`, dan menerbitkan `PHASES/F1-report.md`.
- **Akun / Template Jurnal Tersentuh:** Seluruh COA F1 (`pendapatan_proyek`, `hpp_*`, `uang_muka_klien`, `piutang_retensi`, `beban_opex`, `beban_penyusutan`, `akumulasi_penyusutan`, `dividen`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124120000_f1_coa_and_dimensions.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/lib/financeV2/__tests__/reconciliation.test.ts`.
- **Dampak ke Tool Agent:** Metadata `source`, `model`, `prepare_token` siap disimpan di `planner_journal_entries`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F1-T1] 2026-11-24 — COA Baru, Dimensi Proyek/Pihak, & Template Kejadian Tertutup
- **Branch / PR:** `finance/F1-T1-coa-project-party-templates`
- **Fase:** F1 (Akun Baru & Dimensi Proyek)
- **Perubahan & Alasan:**
  - Memperluas `AccountType` dan `ACCOUNT_TYPE_LABEL` di `apps/web/src/types/financeV2.ts` dengan akun-akun F1 (`pendapatan_proyek`, `uang_muka_klien`, `piutang_retensi`, `hpp_material`, `hpp_labor`, `hpp_equipment`, `hpp_overhead`, `hpp_other`, `hpp_uncategorized`, `beban_opex`, `beban_penyusutan`, `akumulasi_penyusutan`, `dividen`), sambil menjaga kompatibilitas `laba`.
  - Menambahkan helper `hppAccountTypeForRapType` dan `computePeriodProfitFromAccounts` di `accountService.ts`.
  - Memperluas `packages/domain/src/journal.ts` dengan 24 enum kejadian tertutup (`FINANCE_EVENT_CODES`), builder `buildJournalTemplate`, template lengkap (DP klien, termin potong DP, retensi, opex, akrual hutang/piutang, kasbon, penyusutan, dividen, tutup proyek/periode), serta validator dimensi `validateJournalDimensions` (`project_id` & `party_id`).
  - Memperbarui `docs/finance/PROGRESS.md` dan `docs/finance/PHASES/F1-plan.md`.
- **Akun / Template Jurnal Tersentuh:** Seluruh 24 kejadian di `FINANCE_EVENT_CODES` dan COA F1.
- **Migrasi SQL:** Disiapkan pada PR `F1-T2`.
- **Tes Ditambah:** `apps/web/src/lib/domainJournal.test.ts` (tes seluruh 24 template + dimensi + mapping RAP).
- **Dampak ke Tool Agent:** Menyediakan enum kejadian tertutup `FINANCE_EVENT_CODES` untuk tool F3.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T9] 2026-11-24 — Gerbang Agent-Ready F0, Tes Invarian Buku Besar, & Laporan F0
- **Branch / PR:** `finance/F0-T9-invariants-agent-gate-report`
- **Fase:** F0 (Kebenaran — Gerbang Akhir Fase)
- **Perubahan & Alasan:**
  - Menambahkan parser tanggal Indonesia deterministik `parseTanggal` di `packages/domain/src/dates.ts` (diekspor ulang di `money.ts`) beserta unit test di `apps/web/src/lib/domainMoney.test.ts`.
  - Menambahkan guard `lockedPeriods` (`periode_terkunci`) serta metadata `source` dan `model` pada `prepareRecordCost` di `agent-core/src/prepare.ts`.
  - Menambahkan kasus guardrail F0 di `evals/finance/f0_guardrails.yaml` dan tes anggaran token/guardrail di `apps/web/src/lib/agentTools.test.ts`.
  - Menambahkan suite tes invarian buku besar lengkap di `apps/web/src/lib/financeV2/__tests__/ledgerInvariants.test.ts`.
  - Menerbitkan laporan akhir fase `docs/finance/PHASES/F0-report.md`.
- **Akun / Template Jurnal Tersentuh:** Semua template domain diverifikasi seimbang pada `ledgerInvariants.test.ts`.
- **Migrasi SQL:** Tidak ada migrasi baru (seluruh SQL F0 berada di `20261124100000_f0_accounting_correctness.sql`, status `BLOCKED remote`).
- **Tes Ditambah:** `ledgerInvariants.test.ts`, tes `parseTanggal` di `domainMoney.test.ts`, tes guardrail & token di `agentTools.test.ts`.
- **Dampak ke Tool Agent:** `prepareRecordCost` mendukung `lockedPeriods`, `source`, dan `model`; seluruh deskripsi tool terverifikasi $\le 25$ kata.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T6/T7] 2026-11-24 — Guard Tutup Proyek, Periode Terkunci, & Investor Atomik + Batas Dividen
- **Branch / PR:** `finance/F0-T6-T7-guards-and-atomic-investor`
- **Fase:** F0 (Kebenaran — T6 & T7)
- **Perubahan & Alasan:**
  - **T6a (`projectCloseService.ts`, `kasService.ts`):** `buildProjectClosePreview` kini memuat hutang proyek (`openPayables`) dan retensi belum cair (`openRetention`). `closeProjectFinance` memblokir penutupan proyek apabila masih ada piutang, retensi, hutang proyek, atau hutang antar-proyek terbuka kecuali diberikan `ownerWriteOff` eksplisit bertanda pemilik (`actorRole === 'owner'` dan `reason` terisi).
  - **T6b (`journalService.ts`, SQL `planner_post_journal`):** Menambahkan `assertPeriodNotLocked` di client dan validasi `periode_terkunci` di RPC `planner_post_journal` terhadap `planner_finance_period_snapshots`.
  - **T7 (`investorService.ts`, SQL `planner_sync_investor_total_invested`):** Memvalidasi `amount <= Kas Bisnis` dan `amount <= Laba Ditahan` sebelum menyisipkan transaksi dividen investor, menurunkan `total_invested` secara deterministik dari seluruh transaksi `planner_investor_transactions` (+ trigger SQL), serta menambahkan kompensasi rollback bila jurnal gagal.
- **Akun / Template Jurnal Tersentuh:** `Kas Bisnis`, `Modal Disetor`, `Laba Ditahan` (`dividend`, `manual`), seluruh jurnal pada periode terkunci.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124100000_f0_accounting_correctness.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** Tes T6a, T6b, dan T7 di `apps/web/src/services/financeV2/__tests__/f0AccountingCorrectness.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; aturan periode terkunci dan persetujuan pemilik selaras dengan kontrak di `AGENT-GUIDE.md`.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T3/T4] 2026-11-24 — Posting Atomik Pemasukan/Biaya & Edit/Hapus dengan Pembalik + Soft-Delete
- **Branch / PR:** `finance/F0-T3-T4-atomic-posting-and-reversals`
- **Fase:** F0 (Kebenaran — T3 & T4)
- **Perubahan & Alasan:**
  - **T3 (`incomeService.ts`, `costService.ts`, `projectJournalBridge.ts`, SQL RPC):**
    - Menambahkan RPC atomik `planner_create_project_income_atomic` dan `planner_create_cost_realization_atomic` di migrasi lokal (`BLOCKED remote`) sehingga baris sumber + jurnal tersimpan dalam satu transaksi.
    - Menambahkan kompensasi rollback pada fallback client bila RPC belum ada di remote, dan menghapus seluruh `console.error` yang menelan kegagalan posting jurnal.
    - `postProjectIncomeJournal` dan `postProjectExpenseJournal` memanggil `ensureChartOfAccounts` dan melempar error eksplisit bila akun sistem tetap tidak ditemukan.
  - **T4 (`costService.ts`, `incomeService.ts`, SQL `planner_post_journal`):**
    - `updateCostRealization` kini memposting jurnal pembalik (`reverseProjectJournal`) atas jurnal lama, lalu memposting jurnal baru dengan nominal/tanggal terbaru dan memperbarui `journal_entry_id`.
    - Memperbarui `planner_post_journal` di migrasi lokal agar dedup mengabaikan jurnal yang sudah di-reverse sehingga reposting setelah koreksi dapat membuat jurnal baru.
    - `deleteCostRealization`, `deleteCostsByRapItemId`, `deleteAllCosts`, dan `deleteProjectIncome` kini membalik jurnal tanpa menelan error dan melakukan *soft-delete* (`status = 'cancelled'`, `deleted_at`) pada baris sumber.
- **Akun / Template Jurnal Tersentuh:** `Kas Proyek`, `Laba Periode Berjalan` (`project_income`, `project_expense`, `reversal`).
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124100000_f0_accounting_correctness.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** Tes T3 dan T4 di `apps/web/src/services/financeV2/__tests__/f0AccountingCorrectness.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan signature tool; jalur tulis bersama lebih aman.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T2/T5] 2026-11-24 — Laba Tidak Terhitung Dua Kali & Klasifikasi HPP Berbasis Akun/Jenis
- **Branch / PR:** `finance/F0-T2-T5-profit-loss-single-count`
- **Fase:** F0 (Kebenaran — T2 & T5)
- **Perubahan & Alasan:**
  - **T5 (`profitLossReport.ts`):** Menghapus klasifikasi HPP berbasis kata `"stok"` di deskripsi. Semua baris `project_expense` dan `payable_payment` masuk ke `hpp`; `amortize`/`depreciation` ke `otherExpense`; `opex`/`bon_disbursement` ke `opex`; `reversal` membalik kategori jurnal aslinya; dan jurnal penutup/distribusi ekuitas (`project_close`, `period_close`, `dividend`) diabaikan dari laporan Laba/Rugi.
  - **T2 (`periodCloseService.ts` & `kasService.ts`):** `closeFinancePeriod` menghitung selisih `netProfit` dikurangi laba proyek yang sudah ditutup lewat `project_close` pada periode tersebut sehingga laba hanya berpindah satu kali ke `Laba Ditahan` dan saldo `Laba Periode` menjadi `0`. Memperbaiki juga perhitungan `monthEnd` agar tidak bergeser mundur 1 hari di zona waktu UTC+7.
- **Akun / Template Jurnal Tersentuh:** `Laba Periode Berjalan`, `Laba Ditahan` (`project_close`, `period_close`, `project_expense`, `reversal`).
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Tes T2 dan T5 di `apps/web/src/services/financeV2/__tests__/f0AccountingCorrectness.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T1] 2026-11-24 — Dividen Proyek sebagai Jurnal Ekuitas, Bukan Biaya Proyek
- **Branch / PR:** `finance/F0-T1-project-dividend-equity`
- **Fase:** F0 (Kebenaran — T1)
- **Perubahan & Alasan:**
  - Menghapus penyisipan dividen ke `planner_cost_realizations` pada `projectDividendService.recordDividendPayouts`.
  - Menambahkan `postProjectDividendJournal` di `projectJournalBridge.ts` dan template `projectDividendCash` / `projectDividendReceivableOffset` di `packages/domain/src/journal.ts`:
    - Pembayaran kas dividen: `Dr Laba Ditahan, Cr Kas Proyek` (`reference_type = 'dividend'`).
    - Offset piutang owner: `Dr Laba Ditahan, Cr Piutang Usaha` (`reference_type = 'dividend'`).
  - Mengecualikan baris berstatus `'dividend'` dan `'cancelled'` di `backfillProjectJournalsForOrg` dan `getFinanceIntegrationStatus`.
  - Menulis migrasi SQL lokal `20261124100000_f0_accounting_correctness.sql` (status `BLOCKED remote`) untuk mengecualikan `'dividend'`/`'cancelled'`/`deleted_at` dari trigger `planner_fill_derived_project_totals()` (`total_spent`) dan `planner_backfill_cost_journals()`.
- **Akun / Template Jurnal Tersentuh:** `Laba Ditahan`, `Kas Proyek`, `Piutang Usaha`; template `projectDividendCash`, `projectDividendReceivableOffset`.
- **Migrasi SQL:** `my-supabase-project/supabase/migrations/20261124100000_f0_accounting_correctness.sql` (lokal saja, `BLOCKED remote`).
- **Tes Ditambah:** `apps/web/src/services/financeV2/__tests__/f0AccountingCorrectness.test.ts` (T1) & update `apps/web/src/lib/domainJournal.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan tool agent; `packages/domain/src/journal.ts` bertambah 2 template ekuitas.
- **Cara Rollback:** `git revert` commit merge PR ini.

## [F0-T8] 2026-11-24 — Keluarkan `apps/web/.env.local` dari Git & Tambah ke `.gitignore`
- **Branch / PR:** `finance/F0-T8-remove-env-local`
- **Fase:** F0 (Kebenaran — T8)
- **Perubahan & Alasan:**
  - Menghapus `apps/web/.env.local` dari indeks Git (`git rm --cached apps/web/.env.local`) sambil mempertahankan file lokal di disk.
  - Menambahkan `apps/web/.env.local` dan `apps/*/.env.local` secara eksplisit ke `.gitignore`.
  - Mencatat kewajiban rotasi manual semua token pada file tersebut (termasuk token Vercel) di `OPEN-DECISIONS.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak ada.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** Verifikasi `git ls-files apps/web/.env.local` kosong dan `git check-ignore apps/web/.env.local` berhasil.
- **Dampak ke Tool Agent:** Tidak ada.
- **Cara Rollback:** `git revert` commit merge PR ini (tidak disarankan karena menyangkut keamanan kredensial).

## [F0-T0] 2026-11-24 — Kerangka Dokumentasi Keuangan, Template PR, & Gerbang CI `docs-gate`
- **Branch / PR:** `finance/F0-T0-docs-framework`
- **Fase:** F0 (Kebenaran)
- **Perubahan & Alasan:**
  - Membentuk seluruh kerangka dokumen wajib di `docs/finance/` (`ACCOUNTING-MODEL.md`, `CHANGELOG.md`, `DECISIONS.md`, `AGENT-GUIDE.md`, `OPEN-QUESTIONS.md`, `PHASES/F0-plan.md`).
  - Menambahkan `.github/pull_request_template.md` dengan checklist verifikasi akuntansi, dokumen, migrasi, dan dampak ke tool agent.
  - Menambahkan skrip gerbang CI `scripts/docs-gate-check.mjs`, script `npm run gate:docs`, workflow `.github/workflows/docs-gate.yml`, serta tes unit `apps/web/src/lib/docsGateCheck.test.ts` untuk menggagalkan PR bila file keuangan berubah tanpa pembaruan `docs/finance/CHANGELOG.md`.
- **Akun / Template Jurnal Tersentuh:** Tidak ada perubahan kode akuntansi; mendokumentasikan baseline COA & template F0.
- **Migrasi SQL:** Tidak ada.
- **Tes Ditambah:** `apps/web/src/lib/docsGateCheck.test.ts`.
- **Dampak ke Tool Agent:** Tidak ada perubahan runtime tool; mendefinisikan kontrak di `docs/finance/AGENT-GUIDE.md`.
- **Cara Rollback:** `git revert` commit merge PR ini.
## 2026-12-28 — Sinkronisasi Knowledge Base Dev OS

- Sinkronisasi artefak knowledge base `agent-core/src/appKnowledgeBase.generated.ts` saat pelaporan Dev OS readiness. Tidak ada perubahan layanan atau migrasi keuangan; skor readiness tetap 52/100 dan perubahan belum deploy.
