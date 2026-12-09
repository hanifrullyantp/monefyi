RINGKASAN H-02 (≤10 baris)
- Total terinventaris: **286 berkas** (209 `docs/**/*.md` non-uji, 16 `*.md` akar repo, 14 `README*`/`CHANGELOG` modul, 4 skrip/ledger KB, 10 SOP YAML, 20 `apps/web/src`, 10 `apps/landing/src`, 2 edge legacy, 1 `out/H-01-hasil.md`).
- Jumlah per keputusan: **pertahankan = 80** | **gabung→target = 18** | **arsipkan = 162** | **perbarui = 26**.
- Sebaran status & sensitivitas: mutakhir 110, usang 144, bertentangan 26, duplikat 6 | S0=9, S1=23, S2=16, S3=196, S4=39, S5=3 (isi rahasia tidak dikutip).
- Konflik utama: CS landing (`apps/landing/.../customerSupportService.ts`) masih hardcoded terpisah dari `appKnowledgeSearch.ts` (syarat password 6 vs 8 karakter), harga Estimator (`Rp 99–149rb` vs `Rp 93rb`), gateway default (`Lynk` vs `Midtrans`), serta klaim FAQ landing vs Chat AI Fase G.
- Edge `stay-ai` (asisten PMS hotel "STAY") dan `ai-user-coach` (coach keuangan pribadi "Monevisor" Monefyi PWA) bukan bagian dari Froyek dan diusulkan `arsipkan`.
- Celah dokumentasi: modul **pembelian** (0 dokumen) dan panduan harian **sdm** (absensi/kasbon/payroll) belum terdokumentasi kanonik, sementara `apps/web/src/pages/keuangan-bisnis/pages/Dokumentasi.tsx` masih memajang dokumen teknis wiring di rute pengguna.
- Rekomendasi: satukan pengetahuan di `knowledge/` ber-front-matter (`audiens`, `sensitivitas S0–S5`) + pembangkit `scripts/sync-app-knowledge.mjs` yang menarik fakta dari registry alat, 10 SOP YAML, rute `AppShell.tsx`, `metricRegistry.ts`, dan skema migrasi DB, dengan filter sensitivitas ditegakkan di server.

---

# H-02 — Hasil Inventaris Dokumen Pengetahuan Aplikasi Froyek

**Root repo:** `/Users/user/.gemini/antigravity/brain/cc2ac04b-2412-4f6c-b942-392d9142b5b0/scratch/fase-h`  
**Cakupan:** 286 berkas (seluruh `docs/**/*.md` kecuali `docs/agent/uji/**`, `AGENTS.md`, `CLAUDE.md`, `*.md` akar, `README*.md` modul, mesin KB & `scripts/sync-app-knowledge.mjs`, `data/readiness/froyek-readiness.json`, `agent-core/sop/*.yaml`, konten bantuan/FAQ/tour/panduan di `apps/web/src/**` & `apps/landing/src/**`, serta edge `stay-ai` & `ai-user-coach`).

**Konvensi Kolom:**
- **Modul:** `proyek` | `keuangan` | `sdm` | `pembelian` | `cs` | `estimator` | `umum` | `internal`
- **Jenis:** `cara_pakai` | `panduan_fitur` | `kebijakan_batas` | `skema_data` | `glosarium` | `faq` | `contoh_pertanyaan` | `playbook` | `laporan_dev` | `audit`
- **Audiens usulan:** `umum` | `pengguna_org` | `owner_org` | `admin_org` | `super_admin` | `internal_marketing`
- **Sensitivitas:** `S0` (publik), `S1` (anggota org), `S2` (owner/admin org), `S3` (internal dev/super_admin non-secret), `S4` (strategi/marketing internal, admin ops, kredensial config ref), `S5` (panduan/catatan secret/kunci internal — jangan masuk indeks AI).

---

## 1. Tabel Inventaris Dokumen & Konten Pengetahuan (286 Berkas)

|Path|Judul|Modul|Jenis|Audiens Usulan|Sensitivitas|Tanggal/Versi|Status|Keputusan|
|---|---|---|---|---|---|---|---|---|
|docs/ADMIN_RUNBOOK.md|Admin Runbook — Monefyi Finance|internal|playbook|super_admin|S4|-|usang|arsipkan|
|docs/APA_ITU_MONEFYI.md|Apa Itu Monefyi?|internal|panduan_fitur|internal_marketing|S4|Agustus 2026|usang|arsipkan|
|docs/APA_ITU_PLANNER.md|Apa Itu Monefyi Planner?|umum|panduan_fitur|umum|S0|Agustus 2026|usang|arsipkan|
|docs/ARSITEKTUR_PARSING_MONEFYI.md|Arsitektur Parsing Monefyi.com|internal|skema_data|super_admin|S3|Juni 2026|usang|arsipkan|
|docs/AUDIT_COMPONENTS.md|AUDIT_COMPONENTS — Theme Hardcoded Colors|internal|audit|super_admin|S3|2026-08-07|usang|arsipkan|
|docs/AUDIT_REPORT.md|Theme System Audit Report|internal|audit|super_admin|S3|Aug 2026|usang|arsipkan|
|docs/DEPLOY_STRUCTURE.md|Struktur deploy Monefyi|internal|playbook|super_admin|S3|-|usang|arsipkan|
|docs/DESIGN_SYSTEM.md|Monefyi Design System Guidelines|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|
|docs/ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md|🎯 Monefyi Estimator — Marketing Knowledge Base & AI Co…|estimator|playbook|internal_marketing|S4|-|bertentangan|perbarui|
|docs/LAUNCH_CHECKLIST_PRODUCT_MARKETING.md|Launch Checklist — Product-Marketing Sync|internal|playbook|internal_marketing|S4|-|usang|arsipkan|
|docs/LAUNCH_STATUS.md|Monefyi Launch Status — Aug 2026|internal|laporan_dev|super_admin|S3|Aug 2026,v2|usang|arsipkan|
|docs/LIGHT_MODE_COMPLETION_REPORT.md|LIGHT MODE COMPLETION REPORT|internal|laporan_dev|super_admin|S3|2026-08-07|usang|arsipkan|
|docs/MONEFYI_ADMIN_CONSOLE_V2.md|PROMPT: ADMIN CONSOLE OVERHAUL v2 (COMPLETE)|internal|playbook|super_admin|S4|v2|usang|arsipkan|
|docs/MONEFYI_GROWTH_PHASES.md|Analisis: Cek Apakah 5 Fase Sudah Dibuat di Prompt Sebe…|internal|laporan_dev|internal_marketing|S4|-|usang|arsipkan|
|docs/MONEFYI_LIGHT_MODE_COMPLETION.md|MONEFYI — PENYEMPURNAAN LIGHT MODE|internal|laporan_dev|super_admin|S3|2026-08-07|duplikat|arsipkan|
|docs/MONEFYI_MASTER.md|Monefyi — Dokumentasi Master|internal|panduan_fitur|super_admin|S3|Juli 2026|usang|arsipkan|
|docs/MONEFYI_PLANNER_MASTER.md|Monefyi Planner — Dokumentasi Master|umum|panduan_fitur|super_admin|S3|Agustus 2026,V2|usang|arsipkan|
|docs/MONEFYI_PRODUCT_ENTITLEMENTS.md|Isolasi produk & tier — Monefyi|umum|kebijakan_batas|owner_org|S3|-|bertentangan|perbarui|
|docs/MONEFYI_PRODUCT_PROMPT.md|Monefyi.com — Analisis, Rekomendasi & Master Prompt|internal|playbook|internal_marketing|S4|-|usang|arsipkan|
|docs/MONEFYI_PROMISE_PRODUCT_SYNC.md|MONEFYI — MASTER PROMPT: SINKRONISASI PRODUK & IN-APP M…|internal|playbook|internal_marketing|S4|-|usang|arsipkan|
|docs/MONEFYI_ROADMAP_NEXT.md|MONEFYI — DEVELOPMENT ROADMAP LEVEL BERIKUTNYA|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/MONEFYI_THEME_SYSTEM.md|MONEFYI — THEME SYSTEM OVERHAUL|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/MONEFYI_UPGRADE.md|MASTER CONTEXT PROMPT|internal|playbook|super_admin|S3|-|usang|arsipkan|
|docs/MONEVISOR.md|Monevisor — Dokumentasi Produk & Pengembangan|internal|panduan_fitur|internal_marketing|S4|Juli 2026|usang|arsipkan|
|docs/PANDUAN_PENGGUNAAN_ESTIMATOR.md|📘 Buku Panduan Penggunaan Monefyi Estimator|estimator|cara_pakai|pengguna_org|S1|-|duplikat|gabung→knowledge/estimator/panduan-estimator.md|
|docs/PERBAIKAN_OTONOMI.md|Catatan Perbaikan: Otonomi & Ketepatan Analisa Ads|internal|laporan_dev|internal_marketing|S4|-|usang|arsipkan|
|docs/README.md|Dokumentasi Monefyi|internal|panduan_fitur|super_admin|S3|Agustus 2026|usang|perbarui|
|docs/SECRETS_WHERE_TO_PUT.md|Di mana menaruh token & secret (jangan di chat / jangan…|internal|playbook|super_admin|S5|-|usang|perbarui|
|docs/adr/001-arsitektur-agent-ready.md|ADR 001 — Arsitektur siap-agen|internal|skema_data|super_admin|S3|2026-11-04,v2|mutakhir|pertahankan|
|docs/adr/002-fase-1-keselamatan.md|ADR 002 — Fase 1: keselamatan parser, peran, dan angka …|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/003-fase-2-domain.md|ADR 003 — Fase 2: satu rumus domain|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/004-fase-3-buku-besar.md|ADR 004 — Fase 3: satu buku besar|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/005-fase-4-registry-tool.md|ADR 005 — Fase 4: registry tool|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/006-fase-5-mesin-alur.md|ADR 006 — Fase 5: SOP dan mesin alur|internal|skema_data|super_admin|S3|2026-11-04|bertentangan|perbarui|
|docs/adr/007-fase-6-profil-perusahaan.md|ADR 007 — Fase 6: profil perusahaan|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/008-fase-7-runtime-agen.md|ADR 008 — Fase 7: runtime agen|internal|skema_data|super_admin|S3|2026-11-04|mutakhir|pertahankan|
|docs/adr/009-fase-8-gerbang-uji.md|ADR 009 — Fase 8: gerbang uji|internal|skema_data|super_admin|S3|2026-11-05|mutakhir|pertahankan|
|docs/adr/010-fase-9-kanal-telegram.md|ADR 010 — Fase 9: kanal Telegram|internal|skema_data|super_admin|S3|2026-11-05|mutakhir|pertahankan|
|docs/agent/AGENT_MANUAL.md|Panduan agen|umum|panduan_fitur|super_admin|S3|-|bertentangan|perbarui|
|docs/agent/CATATAN-PINDAH-FROYEK.md|CATATAN-PINDAH-FROYEK — Inventaris Ketergantungan ke `m…|internal|skema_data|super_admin|S3|v22|mutakhir|pertahankan|
|docs/agent/D-DESAIN.md|D-DESAIN.md — Arsitektur Orkestrator Rencana Perbaikan …|internal|skema_data|super_admin|S3|2026-12-07|mutakhir|pertahankan|
|docs/agent/DETEKTOR-DAN-DAMPAK.md|DETEKTOR-DAN-DAMPAK — Spesifikasi Detektor, Jenis Dampa…|umum|kebijakan_batas|owner_org|S2|-|mutakhir|gabung→knowledge/umum/kesehatan-bisnis-detektor.md|
|docs/agent/E-AUDIT-KEBENARAN-DATA.md|E-AUDIT-KEBENARAN-DATA — Audit Kebenaran Angka, Nilai C…|internal|audit|super_admin|S4|2026-12-08,v1|mutakhir|arsipkan|
|docs/agent/F-PETA-LAYAR.md|Peta Layar, Agen, Dialog & Chat AI Froyek (Audit Baseli…|internal|audit|super_admin|S3|-|usang|arsipkan|
|docs/agent/G-AUDIT-CHAT.md|G-AUDIT-CHAT — Audit Menyeluruh Sistem Chat AI, Riwayat…|internal|audit|super_admin|S3|2026-12-08|mutakhir|arsipkan|
|docs/agent/G-DITAHAN.md|G-DITAHAN — Daftar Fitur UI Lama yang Ditahan di Belaka…|umum|kebijakan_batas|super_admin|S3|-|mutakhir|pertahankan|
|docs/agent/H-MODEL-ROUTING.md|H-MODEL-ROUTING — Kalibrasi & Pembagian Model Fase H (H0b)|internal|playbook|super_admin|S4|2026-12-09|mutakhir|pertahankan|
|docs/agent/LAPORAN-AKHIR-AGEN-B.md|LAPORAN-AKHIR-AGEN-B — Orkestrasi Fase B (B0–B12) & Kal…|internal|laporan_dev|super_admin|S4|2026-12-06,v28|usang|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN-C.md|LAPORAN-AKHIR-AGEN-C — Unifikasi Kantor AI di Dashboard…|internal|laporan_dev|super_admin|S4|2026-12-07,v2|usang|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN-D.md|LAPORAN-AKHIR-AGEN-D — Orkestrator Rencana Perbaikan, P…|internal|laporan_dev|super_admin|S3|2026-12-07,v1|usang|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN-E.md|LAPORAN-AKHIR-AGEN-E — Kebenaran Data, Panduan Awam & R…|internal|laporan_dev|super_admin|S3|2026-12-08,v2|usang|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN-F.md|LAPORAN-AKHIR-AGEN-F — Model "Pekerjaan AI" Terpadu, Da…|internal|laporan_dev|super_admin|S3|2026-12-08|usang|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN-G.md|LAPORAN AKHIR AGEN FASE G — Chat AI Sebagai Pusat Kerja…|internal|laporan_dev|super_admin|S3|2026-12-08|bertentangan|arsipkan|
|docs/agent/LAPORAN-AKHIR-AGEN.md|LAPORAN-AKHIR-AGEN — Pembangunan Tim Agen AI Otonom Fro…|internal|laporan_dev|super_admin|S3|2026-12-06,v19|usang|arsipkan|
|docs/agent/LAPORAN-FASE-B.md|LAPORAN-FASE-B — Log Fase B0–B12 Agen AI Nyata Froyek|internal|laporan_dev|super_admin|S5|2026-12-06|usang|arsipkan|
|docs/agent/LAPORAN-FASE-C.md|LAPORAN-FASE-C — Checkpoint Unifikasi Kantor AI di Dash…|internal|laporan_dev|super_admin|S5|2026-12-07,v29|usang|arsipkan|
|docs/agent/LAPORAN-FASE-D.md|LAPORAN-FASE-D — Log Kemajuan & Keputusan Otonom Orkest…|internal|laporan_dev|super_admin|S3|v15|usang|arsipkan|
|docs/agent/LAPORAN-FASE-E.md|LAPORAN-FASE-E — Log Kemajuan & Keputusan Otonom Orkest…|internal|laporan_dev|super_admin|S3|2026-12-08,v3|usang|arsipkan|
|docs/agent/LAPORAN-FASE-F.md|LAPORAN FASE F — Model "Pekerjaan AI" Terpadu, Daftar 7…|internal|laporan_dev|super_admin|S3|2026-12-08|usang|arsipkan|
|docs/agent/LAPORAN-FASE-G.md|LAPORAN FASE G — Chat AI sebagai Pusat Tunggal Kerja AI|internal|laporan_dev|super_admin|S3|2026-12-08|mutakhir|arsipkan|
|docs/agent/LAPORAN-FASE.md|LAPORAN-FASE — Pembangunan Tim Agen AI Otonom Froyek|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/agent/OPEN-DECISIONS.md|OPEN-DECISIONS — Item Operasional Terbuka (Fase E)|internal|laporan_dev|super_admin|S3|v3|usang|arsipkan|
|docs/agent/PARITAS-FITUR-KANTOR-AI.md|PARITAS-FITUR-KANTOR-AI — Inventaris Penyatuan Kantor A…|internal|laporan_dev|super_admin|S3|2026-12-07,v29|bertentangan|arsipkan|
|docs/agent/PILOT-KIT-A12.md|PILOT-KIT-A12 — Kit Persiapan Pilot 2–4 Minggu Agen AI …|internal|playbook|super_admin|S4|2026-12-06|usang|perbarui|
|docs/agent/PLAN-AGEN-FROYEK.md|PLAN-AGEN-FROYEK — Rencana Induk Pembangunan Tim Agen A…|internal|playbook|super_admin|S3|2026-12-06,v17|usang|arsipkan|
|docs/agent/STATUS-ORKESTRATOR.md|STATUS-ORKESTRATOR — Pembangunan Tim Agen AI Otonom Froyek|internal|laporan_dev|super_admin|S3|v2|mutakhir|pertahankan|
|docs/agent/handoff/H-00b-kalibrasi.md|H-00b — Kalibrasi model (3 tugas mini baku)|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|docs/agent/handoff/H-01-audit-mesin-ai.md|H-01 — Audit mesin AI & penyebab fallback (K1/K3, read-…|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|docs/agent/handoff/H-02-inventaris-pengetahuan.md|H-02 — Inventaris dokumen pengetahuan (K3, read-only)|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|docs/agent/handoff/out/H-01-hasil.md|H-01 — Hasil Audit Mesin AI & Penyebab Fallback|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|docs/archive/PLANNER_PRODUCTION_PLAN_v1.md|Monefyi Planner — Production Plan|internal|laporan_dev|super_admin|S3|Agustus 2026|usang|arsipkan|
|docs/audit/AUDIT-KESIAPAN-RAB-KOMERSIAL-2026-12-06.md|Audit Ulang Fitur RAB, Evaluasi Kesiapan Jual & Roadmap…|estimator|audit|internal_marketing|S4|2026-12-06|mutakhir|arsipkan|
|docs/audit/RAB-AUDIT-2026-12-01.md|Audit Kode & Pengalaman Pengguna (UX) — Modul Estimator…|estimator|audit|super_admin|S3|2026-12-01|usang|arsipkan|
|docs/audit/RAB-DENAH-3D-BASELINE.md|Audit Baseline — Denah Arsitektur, Visualisasi 3D & Ket…|estimator|audit|super_admin|S3|2026-12-01|usang|arsipkan|
|docs/audit/RAB-DENAH-3D-PHASE2.md|Fase 2 — Editor Denah Inline & Dampak RAB Real-time|estimator|audit|super_admin|S3|-|usang|arsipkan|
|docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md|Audit Akurasi Otak Logika RAB — `modul-rab-arena`|estimator|audit|super_admin|S3|2026-12-01,v2|usang|arsipkan|
|docs/audit/SE47-STRUKTUR-KOMERSIAL.md|Ringkasan Struktur Biaya Komersial Berdasarkan SE 47/SE…|estimator|kebijakan_batas|pengguna_org|S1|2026-12-01|mutakhir|gabung→knowledge/estimator/struktur-biaya-se47.md|
|docs/audit/backtest/2026-12-01/REPORT.md|Laporan Backtest Baseline Engine RAB (`modul-rab-arena`)|estimator|audit|super_admin|S3|2026-12-01,v2|mutakhir|arsipkan|
|docs/audit/backtest/2026-12-02-faseBC/REPORT.md|Laporan Backtest Terukur 3 Uji — Fase B+C (`2026-12-02`)|estimator|audit|super_admin|S3|2026-12-02|mutakhir|arsipkan|
|docs/audit/backtest/2026-12-02-faseD/REPORT.md|Laporan Backtest Terukur 3 Uji — 2026-12-02-faseD (`202…|estimator|audit|super_admin|S3|2026-12-02,v2|mutakhir|arsipkan|
|docs/audit/backtest/2026-12-02-faseE/REPORT.md|Laporan Backtest Terukur 3 Uji — 2026-12-02-faseE (`202…|estimator|audit|super_admin|S3|2026-12-02,v2.1|mutakhir|arsipkan|
|docs/audit/backtest/2026-12-02-faseFG/REPORT.md|Laporan Backtest Terukur 3 Uji — 2026-12-02-faseFG (`20…|estimator|audit|super_admin|S3|2026-12-02,v2.1|mutakhir|arsipkan|
|docs/audit/backtest/2026-12-06-faseH/REPORT.md|Laporan Backtest Terukur 3 Uji — 2026-12-06-faseH (`202…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/bundle-size.md|Baseline Ukuran Bundle (`apps/web` & `modul-rab-arena`)|estimator|audit|super_admin|S3|v2.1|usang|arsipkan|
|docs/audit/rab-92/BASELINE-SCORE.md|Skor Kesiapan Engine RAB Jujur (`F0-BASELINE`)|estimator|audit|super_admin|S3|-|usang|arsipkan|
|docs/audit/rab-92/CAKUPAN-SSH.md|Cakupan SSH Pemda 2026-Q4, IKK BPS 2025 & Audit Provena…|estimator|kebijakan_batas|owner_org|S2|-|mutakhir|gabung→knowledge/estimator/cakupan-harga-ssh-ikk.md|
|docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md|Panduan Eksekusi Seed SQL & Verifikasi Live Supabase ol…|internal|playbook|super_admin|S4|-|mutakhir|pertahankan|
|docs/audit/rab-92/F1-HIPOTESIS.md|Hipotesis & Atribusi Fase F1 — Bias Rumah Kecil (Paket …|estimator|audit|super_admin|S3|-|usang|arsipkan|
|docs/audit/rab-92/F2-WAKTU-HARGA.md|Fase F2 — Pemisahan Efek Waktu vs Data & Analisis Confi…|estimator|audit|super_admin|S3|2026-12-06|usang|arsipkan|
|docs/audit/rab-92/F4-TAKEOFF-GEOMETRI.md|F4 — Derivasi Geometri Takeoff Struktur & Non-Struktur …|estimator|audit|super_admin|S3|2026-12-06|usang|arsipkan|
|docs/audit/rab-92/F5-KALIBRASI-MC.md|F5 — Kalibrasi Interval Ketidakpastian P10–P90 (Monte C…|estimator|audit|super_admin|S3|2026-12-06|usang|arsipkan|
|docs/audit/rab-92/F7-PRODUKSI.md|Laporan Verifikasi Produksi, Staging, Build, UI, & CI G…|estimator|audit|super_admin|S3|v7.3.7|usang|arsipkan|
|docs/audit/rab-92/LAPORAN-AKHIR.md|Laporan Akhir Audit & Perbaikan Jujur Engine RAB (`feat…|estimator|audit|super_admin|S3|2026-12-06|usang|arsipkan|
|docs/audit/rab-92/PERMINTAAN-DATA-USER.md|Permintaan Data Pemilik — Ekspansi Korpus RAB & Realisa…|internal|playbook|super_admin|S4|2026-12-06|mutakhir|pertahankan|
|docs/audit/rab-92/PROGRESS.md|Progress Audit & Perbaikan Jujur Engine RAB (`rab-92-ju…|estimator|audit|super_admin|S3|2026-12-06|usang|arsipkan|
|docs/audit/rab-92/SCORE.md|Skor Kesiapan Engine RAB Jujur (`F8-FINAL`)|estimator|audit|super_admin|S3|-|usang|arsipkan|
|docs/audit/rab-92/UJI-LOG.md|Log Eksekusi Held-Out Split `uji` (`UJI-LOG.md`)|estimator|audit|super_admin|S3|-|usang|arsipkan|
|docs/audit/rab-92/baseline-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — baseline-backtest (`20…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f1-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f1-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f2-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f2-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f3-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f3-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f4-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f4-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f5-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f5-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/f8-backtest/REPORT.md|Laporan Backtest Terukur 3 Uji — f8-backtest (`2026-12-…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-92/kalibrasi-latest/REPORT.md|Laporan Backtest Terukur 3 Uji — kalibrasi-latest (`202…|estimator|audit|super_admin|S3|2026-12-06,v2.1|mutakhir|arsipkan|
|docs/audit/rab-baseline/README.md|Perbandingan Baseline RAB — Pra vs Pasca Fase A (`2026-…|estimator|audit|super_admin|S3|2026-12-01|usang|arsipkan|
|docs/audit/rab-upload/LAPORAN.md|Laporan Akhir Implementasi Upload RAB & Korpus Berperse…|estimator|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/audit/rab-upload/PROGRESS.md|Progress Implementasi Upload RAB & Korpus Berpersetujua…|estimator|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/audit/rab-upload/U1-PARSING.md|Laporan Gerbang U1 — Parsing RAB (`csv` / `xlsx` / `pdf…|estimator|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/audit/rab-upload/U2-PEMETAAN.md|Laporan Gerbang U2 — Pemetaan Uraian RAB → Katalog Work…|estimator|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/dashboard/UX-AUDIT-PROGRESS-2026-12-07.md|Progress Audit & Perbaikan UI/UX Dashboard "Froyek Comm…|internal|laporan_dev|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/email/MONEFYI_TRANSACTIONAL_EMAIL.md|Email transaksional Monefyi — panduan bersama|internal|playbook|super_admin|S4|-|usang|perbarui|
|docs/finance/ACCOUNTING-MODEL.md|ACCOUNTING MODEL — Sistem Keuangan Froyek|keuangan|skema_data|owner_org|S2|-|mutakhir|gabung→knowledge/keuangan/model-akuntansi-buku-besar.md|
|docs/finance/AGENT-GUIDE.md|AGENT GUIDE — Kontrak Agent AI Keuangan Froyek|keuangan|kebijakan_batas|super_admin|S3|-|mutakhir|pertahankan|
|docs/finance/BIZFINANCE-WIRING.md|Keuangan Bisnis (BizFinance ERP) — Analisa & Wiring ke …|keuangan|panduan_fitur|owner_org|S2|2026-12-08,v4|mutakhir|gabung→knowledge/keuangan/panduan-keuangan-bisnis.md|
|docs/finance/CHANGELOG.md|CHANGELOG — Keuangan Froyek|keuangan|laporan_dev|super_admin|S3|2026-12-09,v2|mutakhir|pertahankan|
|docs/finance/DECISIONS.md|DECISIONS — Keputusan Arsitektur Keuangan Froyek|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/DEPLOY-RUNBOOK.md|DEPLOY-RUNBOOK — Migrasi & Aktivasi Produksi Keuangan F…|internal|playbook|super_admin|S3|V1|bertentangan|perbarui|
|docs/finance/FINAL-REPORT.md|FINAL-REPORT — Pembangunan & Penguatan Sistem Keuangan …|keuangan|laporan_dev|super_admin|S3|2026-11-24,V1|usang|arsipkan|
|docs/finance/G11-USABILITY-TEST-PROTOCOL.md|Protokol Uji Kegunaan Nyata Pra-Rilis (G11) — 3–5 Tukan…|keuangan|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/finance/OPEN-QUESTIONS.md|OPEN QUESTIONS — Pertanyaan Terbuka untuk Pemilik|keuangan|laporan_dev|super_admin|S3|v1|usang|arsipkan|
|docs/finance/PHASES/F0-plan.md|Rencana Fase F0 — Kebenaran Akuntansi (Tanpa Fitur Baru)|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/F0-report.md|Laporan Akhir Fase F0 — Kebenaran Akuntansi|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/F1-plan.md|Rencana Fase F1 — Akun Baru, Dimensi Proyek, & Pensiun …|keuangan|laporan_dev|super_admin|S3|2026-11-24,V1|usang|arsipkan|
|docs/finance/PHASES/F1-report.md|Laporan Akhir Fase F1 — Akun Baru & Dimensi Proyek|keuangan|laporan_dev|super_admin|S3|2026-11-24,v1|usang|arsipkan|
|docs/finance/PHASES/F2-plan.md|Rencana Fase F2 — Tampilan, Laporan V1 dari Buku Besar,…|keuangan|laporan_dev|super_admin|S3|2026-11-24,V1|usang|arsipkan|
|docs/finance/PHASES/F2-report.md|Laporan Akhir Fase F2 — Tampilan, Laporan V1 dari Buku …|keuangan|laporan_dev|super_admin|S3|2026-11-24,V1|usang|arsipkan|
|docs/finance/PHASES/F3-plan.md|Rencana Fase F3 — AI Pencatat Hemat Token, 9 Intent, & …|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/F3-report.md|Laporan Akhir Fase F3 — AI Pencatat & Gold Set Evaluasi…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/F4-plan.md|Rencana Fase F4 — AI Belajar RAP, Evaluasi MAPE, Uji E2…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/F4-report.md|Laporan Akhir Fase F4 — AI Belajar RAP dari Proyek Sele…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G0-report.md|Laporan Gerbang Fase G0 — Penguatan Kebenaran & Eksekus…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G1-report.md|Laporan Gerbang Fase G1 — Alur Bukti, Mutasi Bank, Dete…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G10-report.md|Laporan Gerbang Fase G10 — Satu Pintu Input, Runtime `p…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G11-report.md|Laporan Gerbang Fase G11 — UX yang Meringankan (Tinjaua…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G2-report.md|Laporan Gerbang Fase G2 — Keuangan Proaktif, Pengingat …|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G3-report.md|Laporan Gerbang Fase G3 — Financial Advisor Determinist…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G4-report.md|Laporan Gerbang Fase G4 — CFO Analytics, Laporan Bulana…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G5-report.md|Laporan Gerbang Fase G5 — Kepercayaan, Otonomi Berbasis…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G6-report.md|Laporan Gerbang Fase G6 — Penutupan Program G0–G6, Hard…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G7-report.md|Laporan Gerbang Fase G7 — Sistem Umpan Balik Terpadu, O…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G8-report.md|Laporan Gerbang Fase G8 — Kebenaran Payroll, Akrual Upa…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/G9-report.md|Laporan Gerbang Fase G9 — Agen Project Manager Determin…|keuangan|laporan_dev|super_admin|S3|2026-11-24|usang|arsipkan|
|docs/finance/PHASES/K0-diagnosis.md|Fase K0 — Diagnosis Berbukti: Finance V2 "Akurasi Nyata"|keuangan|laporan_dev|super_admin|S3|2026-12-06,V2|usang|arsipkan|
|docs/finance/PHASES/K1-report.md|Fase K1 — Laporan Gerbang Kebenaran Angka|keuangan|laporan_dev|super_admin|S3|2026-12-06,v2|usang|arsipkan|
|docs/finance/PHASES/K2-report.md|Fase K2 — Laporan Gerbang: Laporan Bulanan & Tutup Bula…|keuangan|laporan_dev|super_admin|S3|2026-12-06,v2|usang|arsipkan|
|docs/finance/PHASES/K3-report.md|Fase K3 — Laporan Gerbang: Sistem Pintar yang Real, Rek…|keuangan|laporan_dev|super_admin|S3|2026-12-06,v2|usang|arsipkan|
|docs/finance/PROGRESS.md|PROGRESS — Papan Kerja Keuangan Froyek (F0–F4, G0–G11, …|keuangan|laporan_dev|super_admin|S3|2026-12-06,V1|usang|arsipkan|
|docs/finance/USER-GUIDE-ROLES.md|Panduan Pengguna Peran Keuangan Froyek|keuangan|cara_pakai|owner_org|S2|-|mutakhir|gabung→knowledge/keuangan/panduan-peran-dan-tutup-bulan.md|
|docs/finance/bizfinance/AI-AGENT.md|Froyek AI Finance Agent|keuangan|skema_data|super_admin|S3|2026-03-01|bertentangan|arsipkan|
|docs/finance/bizfinance/API-CONTRACT.md|Froyek — API Contract|keuangan|skema_data|super_admin|S3|2026-02-01|bertentangan|arsipkan|
|docs/finance/bizfinance/EVENTS.md|Froyek — Events & Webhook|keuangan|skema_data|super_admin|S3|-|bertentangan|arsipkan|
|docs/finance/bizfinance/INTEGRATION.md|Froyek — Panduan Integrasi (Wiring)|keuangan|skema_data|super_admin|S3|-|bertentangan|arsipkan|
|docs/headline-experiment.md|Eksperimen headline Estimator LP|internal|playbook|internal_marketing|S4|-|usang|arsipkan|
|docs/landing/00-repo-findings.md|Temuan repo — Landing Marketing 3.0 Froyek|internal|audit|super_admin|S3|-|usang|arsipkan|
|docs/landing/ADMIN.md|Admin landing Froyek|internal|cara_pakai|super_admin|S4|-|mutakhir|perbarui|
|docs/landing/behavior-hypotheses.md|Hipotesis perilaku — landing Froyek|internal|playbook|internal_marketing|S4|-|mutakhir|pertahankan|
|docs/legal/DRAF-KEBIJAKAN-PRIVASI-RAB.md|Draf Kebijakan Privasi & Tata Kelola Data Unggahan RAB …|estimator|kebijakan_batas|umum|S3|2026-12-07,v1.0|mutakhir|perbarui|
|docs/legal/DRAF-PERSETUJUAN-KORPUS-RAB.md|Draf Naskah Persetujuan Kontribusi Korpus RAB (Opt-In S…|estimator|kebijakan_batas|umum|S3|2026-12-07,v1.0|mutakhir|perbarui|
|docs/migration/00-inventory.md|00 — Inventaris pemisahan Froyek|internal|laporan_dev|super_admin|S3|2026-11-23|usang|arsipkan|
|docs/migration/01-rebrand-audit.md|01 — Audit Rebrand & Aset: Monefyi ke Froyek|internal|laporan_dev|super_admin|S3|2026-11-23|usang|arsipkan|
|docs/migration/02-supabase-advisor-baseline.md|02 — Baseline advisor keamanan Supabase|internal|laporan_dev|super_admin|S3|2026-11-23,v1|usang|arsipkan|
|docs/migration/03-verification.md|Laporan Verifikasi Pemisahan Produk Froyek (Tahap 5)|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/04-cutover.md|Panduan Cutover & Serah Terima Pemisahan Produk Froyek …|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/apk-wrap.md|Laporan Migrasi & Keamanan APK Wrap (`chore/apk-wrap`)|internal|laporan_dev|super_admin|S3|2026-11-27,v1|usang|arsipkan|
|docs/migration/orch/FINAL.md|Ringkasan Akhir Orkestrasi — Froyek Mobile & Security H…|internal|laporan_dev|super_admin|S3|2026-12-01,v1|usang|arsipkan|
|docs/migration/orch/T0.md|T0 — Baseline (`chore/apk-hardening`)|internal|laporan_dev|super_admin|S3|v2|usang|arsipkan|
|docs/migration/orch/T1.md|T1 — Kunci Endpoint CRM (`customer`, `provision`, `lead…|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/orch/T2.md|T2 — APK Config & Workflow|internal|laporan_dev|super_admin|S3|v4|usang|arsipkan|
|docs/migration/orch/T3.md|T3 — FCM (Klien & Pengirim Draft)|internal|laporan_dev|super_admin|S3|v1|usang|arsipkan|
|docs/migration/orch/T4.md|T4 — Verifikasi (`apps/landing`, `apps/web`, dan Build …|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/orch/T5.md|T5 — Pull Request & GATE-A|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/orch/T6.md|T6 — Merge & Deploy (Berhenti di GATE-B)|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/migration/orch/T7.md|T7 — Verifikasi Pasca-Deploy|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/phases/PHASE_1_FOUNDATION.md|Phase 1: Foundation - Implementation Guide|internal|laporan_dev|super_admin|S3|-|usang|arsipkan|
|docs/planner/ESTIMATOR_UPGRADE_MASTER_PLANNER_PROMPT.md|Cursor Master Prompt — Monefyi Planner Estimator Upgrade|internal|playbook|super_admin|S4|-|usang|arsipkan|
|docs/planner/LYNK_RESEND_SETUP.md|Lynk.id + Resend — Setup Manual (Planner)|internal|playbook|super_admin|S4|v1|bertentangan|gabung→docs/planner/MIDTRANS_PAYMENT.md|
|docs/planner/LYNK_WEBHOOK.md|Lynk.id Webhook — Petunjuk Monefyi (Estimator & Finance)|internal|playbook|super_admin|S4|v1|bertentangan|gabung→docs/planner/MIDTRANS_PAYMENT.md|
|docs/planner/MAYAR_PAYMENT.md|Planner / Estimator — Mayar + switch Lynk|internal|playbook|super_admin|S4|v1|bertentangan|gabung→docs/planner/MIDTRANS_PAYMENT.md|
|docs/planner/MIDTRANS_PAYMENT.md|Midtrans Snap — Default Utama Pembayaran Seamless (+ Au…|internal|playbook|super_admin|S4|v1|bertentangan|perbarui|
|docs/planner/PLANNER_LYNK_QA_CHECKLIST.md|Planner Lynk + Resend — QA Checklist|internal|playbook|super_admin|S4|-|bertentangan|gabung→docs/planner/MIDTRANS_PAYMENT.md|
|docs/planner/ZERO_TOUCH_ORDERS.md|Order Lynk — tanpa sentuh teknis (zero-touch)|internal|playbook|super_admin|S4|v1|bertentangan|gabung→docs/planner/MIDTRANS_PAYMENT.md|
|docs/plans/FROYEK-3D-ARCHITECT-STUDIO.md|Froyek 3D Architect Studio & Live RAB 2-Way Integration|estimator|skema_data|super_admin|S3|-|mutakhir|pertahankan|
|docs/plans/RAB-3D-INTERO-BRIDGE.md|Rancangan Arsitektur Fase 4 & Implementasi Fase 5: Jemb…|estimator|skema_data|super_admin|S3|2026-12-02,v1|mutakhir|pertahankan|
|docs/preview/ENTITLEMENT_MATRIX.md|Entitlement Matrix — Sign-off (Phase 0)|internal|kebijakan_batas|internal_marketing|S4|-|usang|arsipkan|
|docs/prompts/ORCH-RAB-DENAH-3D-UPGRADE.md|Prompt Orkestrator — Upgrade Denah Arsitektural, Mesin …|internal|playbook|super_admin|S4|2026-12-01|usang|arsipkan|
|docs/prompts/ORCH-RAB-ENGINE-AKURASI.md|Prompt Orkestrator — Audit & Perbaikan Otak Logika RAB …|internal|playbook|super_admin|S4|2026-12-01,v2|usang|arsipkan|
|docs/readiness/READINESS-SUMMARY.md|Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)|internal|laporan_dev|super_admin|S3|2026-12-09,V2|mutakhir|pertahankan|
|docs/readiness/README.md|SOP Kesiapan & Penilaian Jujur Ekosistem Froyek.com|internal|laporan_dev|super_admin|S3|-|mutakhir|pertahankan|
|docs/readiness/modules/01-akuisisi-onboarding.md|01 · Akuisisi Klien, CRM & Onboarding|internal|audit|super_admin|S3|2026-12-01,v2|mutakhir|pertahankan|
|docs/readiness/modules/02-studio-3d-ai.md|02 · Studio 3D Arsitek, Kabinet & AI Co-pilot|internal|audit|super_admin|S3|-|mutakhir|pertahankan|
|docs/readiness/modules/03-engine-rab-ahsp.md|03 · Engine RAB Deterministik & Katalog AHSP|internal|audit|super_admin|S3|2026-12-06,v2|mutakhir|pertahankan|
|docs/readiness/modules/04-estimator-penawaran.md|04 · Estimator Penawaran & Pipeline Sales|internal|audit|super_admin|S3|2026-12-06|mutakhir|pertahankan|
|docs/readiness/modules/05-eksekusi-proyek-sdm.md|05 · Eksekusi Proyek, RAP Control, Gantt & HR/SDM|internal|audit|super_admin|S3|2026-12-01|mutakhir|pertahankan|
|docs/readiness/modules/06-keuangan-cfo.md|06 · Keuangan Terpadu, Stok, Budget & Analitik CFO|internal|audit|super_admin|S3|v2|mutakhir|pertahankan|
|docs/readiness/modules/07-fondasi-data-infrastruktur.md|07 · Fondasi Data Master, Keamanan RLS & Infrastruktur|internal|audit|super_admin|S3|2026-12-01|mutakhir|pertahankan|
|docs/readiness/modules/08-agen-manajer-otonom.md|Modul 08 — Agen Manajer Otonom (08a–08h)|internal|audit|super_admin|S3|2026-12-07,v1|mutakhir|pertahankan|
|docs/testing/FUNNEL_E2E_CHECKLIST.md|Funnel & Monetization — E2E Checklist|internal|playbook|super_admin|S4|-|usang|arsipkan|
|docs/testing/MONEFYI_ACCURACY_TESTING.md|Monefyi Accuracy Testing Protocol|internal|playbook|super_admin|S4|Agustus 2026|usang|arsipkan|
|docs/ux/AUDIT-REPORT.md|AUDIT-REPORT — Audit Pengguna Awam (A1) & Kebenaran Dat…|internal|audit|super_admin|S3|2026-12-07,v1|usang|arsipkan|
|docs/ux/CHANGELOG.md|CHANGELOG — Program Audit & Perbaikan UX Dashboard Froyek|internal|laporan_dev|super_admin|S3|2026-12-08,v5|mutakhir|pertahankan|
|docs/ux/COPY-GLOSSARY.md|COPY-GLOSSARY — Kamus Bahasa Awam & Daftar Kata Terlara…|umum|glosarium|pengguna_org|S1|-|mutakhir|gabung→knowledge/umum/glosarium-istilah-awam.md|
|docs/ux/DATA-ISSUES-CATALOG.md|DATA-ISSUES-CATALOG — Katalog Kualitas Data Lama (`A3`,…|internal|audit|super_admin|S4|2026-09-01,V2|usang|arsipkan|
|docs/ux/DECISIONS.md|DECISIONS — Keputusan Arsitektur & Produk (Program UX F…|internal|audit|super_admin|S3|v2|usang|arsipkan|
|docs/ux/DESIGN-DECISIONS.md|DESIGN-DECISIONS — Rancangan Perbaikan UX & Kebenaran D…|internal|laporan_dev|super_admin|S3|-|mutakhir|pertahankan|
|docs/ux/FINAL-REPORT.md|FINAL-REPORT — Audit & Perbaikan UX Pengguna Awam, Kebe…|internal|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/ux/FLOW-ONBOARDING.md|FLOW-ONBOARDING — Alur Login Pertama (T8) & Pemandu Rap…|umum|cara_pakai|pengguna_org|S1|2026-07-25|mutakhir|gabung→knowledge/umum/panduan-onboarding-pengguna-baru.md|
|docs/ux/METRIC-REGISTRY.md|METRIC-REGISTRY — Kamus Satu Sumber Angka Beranda Froyek|umum|skema_data|owner_org|S2|-|mutakhir|gabung→knowledge/umum/kamus-angka-beranda.md|
|docs/ux/OPEN-QUESTIONS.md|OPEN-QUESTIONS — Pertanyaan Terbuka & Item `BLOCKED rem…|internal|audit|super_admin|S3|2026-12-07|usang|arsipkan|
|docs/ux/PROGRESS.md|PROGRESS — Audit & Perbaikan UX Pengguna Awam Dashboard…|internal|audit|super_admin|S3|2026-12-07,v1|usang|arsipkan|
|AGENTS.md|AGENTS.md — Protokol Wajib Agent (Read-First, Dynamic G…|internal|playbook|super_admin|S3|v2|mutakhir|pertahankan|
|CLAUDE.md|CLAUDE.md|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|DEPENDENCY_MAP.md|Dependency Map|internal|skema_data|super_admin|S3|v1|usang|perbarui|
|EDGE_FUNCTION_AUDIT.md|Edge Function Audit|internal|audit|super_admin|S3|v1|usang|arsipkan|
|FIX_FINAL_REPORT.md|FIX FINAL REPORT — Remediating Audit Froyek (`fix/audit…|internal|laporan_dev|super_admin|S3|November 2026|usang|arsipkan|
|FIX_PLAN.md|FIX PLAN — Froyek (Monorepo `/Users/user/Documents/GitH…|internal|playbook|super_admin|S3|-|usang|arsipkan|
|FIX_PROGRESS.md|FIX PROGRESS — Froyek|internal|laporan_dev|super_admin|S3|V2|usang|arsipkan|
|FROYEK_AUDIT_REPORT.md|Laporan Audit Produk, UX, QA, & Teknis: Aplikasi Froyek…|internal|audit|super_admin|S3|November 2026|usang|arsipkan|
|INTEGRATION_PLAN.md|INTEGRATION_PLAN.md — Modul "Estimator RAB Rumah" ke Ap…|estimator|playbook|super_admin|S3|-|usang|arsipkan|
|MIGRATION_VERCEL_PLAN.md|Monefyi -> Vercel Migration Plan (Root Domain)|internal|playbook|super_admin|S3|-|usang|arsipkan|
|OPEN-DECISIONS.md|OPEN DECISIONS — Froyek|internal|laporan_dev|super_admin|S4|-|usang|perbarui|
|PLAN_AGENT_100.md|Rencana Capaian 100/100: Kesiapan Produksi & Akurasi Pe…|internal|playbook|super_admin|S3|2026-11-27|usang|arsipkan|
|README.md|Froyek & Monefyi Workspace|umum|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|README_SPLIT_FILES.md|📦 SPLIT FILES - Panduan Penggunaan untuk Cursor|internal|playbook|super_admin|S3|-|usang|arsipkan|
|RISK_ANALYSIS.md|Risk Analysis - Vercel Frontend Migration|internal|audit|super_admin|S3|-|usang|arsipkan|
|RUNBOOK.md|RUNBOOK.md — Modul "Estimator RAB Rumah" (migrasi, roll…|estimator|playbook|super_admin|S4|-|mutakhir|perbarui|
|EstimatorLP/README.md|Estimator Landing — estimator.monefyi.com|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|
|Mini App Monefyi/README.md|Bonus Apps (Lite) — Monefyi|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|
|Planner-Landing-Page/README.md|Monefyi Planner — Landing Page|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|
|apps/landing/README.md|🚀 Monefyi Planner — Premium Edition|umum|panduan_fitur|super_admin|S3|-|bertentangan|perbarui|
|apps/web/README.md|Monefyi Planner (React)|umum|panduan_fitur|super_admin|S3|-|usang|perbarui|
|apps/web/ios/App/CapApp-SPM/README.md|CapApp-SPM|internal|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|data/harga/ikk/README.md|Indeks Kemahalan Konstruksi (IKK) BPS 2025 — Status: `T…|estimator|skema_data|super_admin|S3|Oktober 2025|mutakhir|pertahankan|
|data/korpus-kontribusi/README.md|Korpus Kontribusi Pengguna (`data/korpus-kontribusi/`)|estimator|kebijakan_batas|super_admin|S3|v1|mutakhir|pertahankan|
|modul-rab-arena/README.md|Estimator RAB Rumah (Modul Web)|estimator|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|modul-rab-arena/CHANGELOG.md|Changelog — `modul-rab-arena`|estimator|laporan_dev|super_admin|S3|2026-12-07,v1|mutakhir|pertahankan|
|my-supabase-project/README.md|Supabase (Monefyi) — satu lokasi untuk Edge Functions &…|internal|playbook|super_admin|S3|-|mutakhir|pertahankan|
|remotion/README.md|Remotion video|internal|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|scripts/fixtures/accuracy-test-4month/README.md|Accuracy Test Persona — 4 Month (8jt)|internal|skema_data|super_admin|S3|-|usang|arsipkan|
|scripts/fixtures/demo-august-2026/README.md|Demo data — Agustus 2026|internal|skema_data|super_admin|S3|Agustus 2026|usang|arsipkan|
|agent-core/src/appKnowledgeBase.generated.ts|Basis Pengetahuan Aplikasi Generated (21 topik)|umum|faq|pengguna_org|S1|2026-12-09,v1|mutakhir|pertahankan|
|agent-core/src/appKnowledgeSearch.ts|Mesin Pencari Pengetahuan Aplikasi & Sinonim|cs|kebijakan_batas|pengguna_org|S1|-|mutakhir|pertahankan|
|scripts/sync-app-knowledge.mjs|Generator Basis Pengetahuan Aplikasi|internal|playbook|super_admin|S3|2026-12-08,v1|bertentangan|perbarui|
|data/readiness/froyek-readiness.json|Ledger Kesiapan Ekosistem Froyek|internal|skema_data|super_admin|S3|2026-12-09,v2|bertentangan|perbarui|
|agent-core/sop/bayar_hutang_pihak.yaml|SOP: Bayar Hutang Pihak (pay_payable)|keuangan|playbook|owner_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/buat_proyek_dari_template.yaml|SOP: Buat Proyek dari Template|proyek|playbook|admin_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/catat_biaya.yaml|SOP: Catat Biaya Proyek (record_cost)|keuangan|playbook|pengguna_org|S1|v1|mutakhir|pertahankan|
|agent-core/sop/laporan_harian_proyek.yaml|SOP: Laporan Harian Proyek (daily_log)|proyek|playbook|pengguna_org|S1|v1|mutakhir|pertahankan|
|agent-core/sop/minta_update_progres_lapangan.yaml|SOP: Minta Update Progres Lapangan Telegram|proyek|playbook|admin_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/pinjam_internal.yaml|SOP: Pinjam Internal Antar Dompet|keuangan|playbook|owner_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/rekonsiliasi_kas.yaml|SOP: Rekonsiliasi Kas Dompet|keuangan|playbook|owner_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/terima_uang_klien.yaml|SOP: Terima Uang Klien (receive_client_money)|keuangan|playbook|owner_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/tinjau_proyek_berisiko.yaml|SOP: Tinjau Proyek Berisiko|proyek|playbook|admin_org|S2|v1|mutakhir|pertahankan|
|agent-core/sop/update_progres_pekerjaan.yaml|SOP: Update Progres Pekerjaan + Foto|proyek|playbook|pengguna_org|S1|v1|mutakhir|pertahankan|
|apps/web/src/services/customerSupportService.ts|Service CS "Mbak Esti" di App (via KB search)|cs|faq|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/components/common/CustomerSupportWidget.tsx|Widget Bantuan Mengambang CS Mbak Esti|cs|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/services/chatCommandEngine.ts|Engine Perintah & Jawaban KB Chat AI Pusat|umum|contoh_pertanyaan|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/services/chatMentionSearchService.ts|Autocomplete @ Mention (Proyek, Bahan, KB)|umum|contoh_pertanyaan|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/pages/estimator/EstimatorGuidePage.tsx|Pusat Panduan Froyek Estimator In-App|estimator|cara_pakai|pengguna_org|S1|-|duplikat|perbarui|
|apps/web/src/components/estimator/EstimatorOnboardingWizard.tsx|Wizard Setup Awal Estimator|estimator|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/components/estimator/ConvertEstimationWizard.tsx|Wizard Konversi Estimasi ke Proyek Aktif|estimator|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/components/estimator/detail/EstimationProjectLinkCoachmark.tsx|Coachmark Tautan Estimasi ke Proyek|estimator|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/components/dashboard/OnboardingTourModal.tsx|Modal Tur Interaktif 4 Langkah Beranda|umum|cara_pakai|owner_org|S1|v1|bertentangan|perbarui|
|apps/web/src/components/OnboardingChecklist.tsx|Checklist Onboarding Anggota/Mandor|sdm|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/pages/onboarding/OwnerWizard.tsx|Wizard Onboarding Pemilik Organisasi (4 Step)|umum|cara_pakai|owner_org|S1|-|mutakhir|pertahankan|
|apps/web/src/pages/onboarding/MemberWizard.tsx|Wizard Onboarding Anggota Tim (3 Step)|sdm|cara_pakai|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/components/dashboard/cleanup/RapikanBisnisWizard.tsx|Wizard Rapikan Data Bisnis (Dry-Run & Undo)|umum|cara_pakai|owner_org|S2|-|duplikat|gabung→knowledge/umum/panduan-rapikan-data.md|
|apps/web/src/components/dashboard/orchestrator/GuidedCleanupWizardModal.tsx|Modal Wizard Terpandu Rencana Perbaikan AI|umum|cara_pakai|owner_org|S2|-|duplikat|gabung→knowledge/umum/panduan-rapikan-data.md|
|apps/web/src/components/ui/MetricHelpCard.tsx|Kartu Tooltip Bantuan Metrik EVM Proyek|proyek|glosarium|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/lib/dashboard/metricRegistry.ts|Registri Rumus & Definisi Awam Metrik Beranda|umum|skema_data|owner_org|S2|-|mutakhir|pertahankan|
|apps/web/src/lib/agent/workItemLabels.ts|Kamus Label Bahasa Awam Pekerjaan AI|umum|glosarium|pengguna_org|S1|-|mutakhir|pertahankan|
|apps/web/src/pages/keuangan-bisnis/pages/Dokumentasi.tsx|Halaman Dokumentasi & Wiring di Keuangan Bisnis|keuangan|skema_data|super_admin|S3|v2.0|bertentangan|perbarui|
|apps/web/src/components/admin/AdminAgentAiPanel.tsx|Panel SuperAdmin: Uji KB, Flag UI & Telemetry|internal|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|apps/web/src/components/admin/AdminHelicopterReadinessTab.tsx|Panel SuperAdmin: Helicopter & Docs Viewer|internal|panduan_fitur|super_admin|S3|-|mutakhir|pertahankan|
|apps/landing/src/lib/services/customerSupportService.ts|Service CS "Mbak Esti" Landing (Hardcoded)|cs|faq|umum|S0|-|bertentangan|gabung→agent-core/src/appKnowledgeSearch.ts|
|apps/landing/src/components/landing/LiveChatWidget.tsx|Widget LiveChat Pengunjung Landing Page|cs|cara_pakai|umum|S0|-|duplikat|perbarui|
|apps/landing/src/data/defaultContent.ts|Konten Default & FAQ Landing Estimator|estimator|faq|umum|S0|-|bertentangan|perbarui|
|apps/landing/src/lib/froyek/defaultContent.ts|Konten Default, FAQ & Copy Landing Froyek|umum|faq|umum|S0|-|bertentangan|perbarui|
|apps/landing/src/components/landing/FAQSection.tsx|Komponen UI Accordion FAQ Landing Page|umum|faq|umum|S0|-|mutakhir|pertahankan|
|apps/landing/src/app/admin/faq/page.tsx|Halaman Admin Pengelola FAQ Landing|internal|cara_pakai|super_admin|S4|-|mutakhir|pertahankan|
|apps/landing/src/lib/pricing/plans.ts|Sumber Harga & Fitur Paket Estimator Landing|estimator|kebijakan_batas|umum|S0|-|bertentangan|pertahankan|
|apps/landing/src/lib/froyek/pricing.ts|Logika Rekomendasi Paket Froyek Landing|umum|kebijakan_batas|umum|S0|-|mutakhir|pertahankan|
|apps/landing/src/components/froyek/InterviewWizard.tsx|Wizard Wawancara Pemilihan Paket Froyek|umum|cara_pakai|umum|S0|-|mutakhir|pertahankan|
|apps/landing/src/components/admin/MayarPayoutGuideModal.tsx|Modal Panduan Payout Mayar Admin Landing|internal|cara_pakai|super_admin|S4|-|mutakhir|pertahankan|
|my-supabase-project/supabase/functions/stay-ai/index.ts|Edge AI Asisten PMS Hotel "STAY" (Gemini)|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|
|my-supabase-project/supabase/functions/ai-user-coach/index.ts|Edge AI Coach Keuangan "Monevisor" (PWA)|internal|panduan_fitur|super_admin|S3|-|usang|arsipkan|

---

## 2. Daftar Duplikat & Konflik

| # | Pasangan Berkas | Jenis | Inti Duplikat / Konflik |
|---|---|---|---|
| 1 | `apps/web/src/services/customerSupportService.ts` vs `apps/landing/src/lib/services/customerSupportService.ts` | Duplikat & Konflik | Versi web memanggil `cariPengetahuanAplikasi()` (`appKnowledgeBase.generated.ts`, syarat password **min. 8 karakter**); versi landing masih *hardcoded* regex lokal tanpa `appKnowledgeSearch.ts` dan menyebut password **min. 6 karakter**, serta tidak mendukung filter `allowEstimatorInfo`. |
| 2 | `docs/ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md` vs `apps/landing/src/lib/pricing/plans.ts` vs `apps/landing/src/lib/froyek/defaultContent.ts` | Konflik | `ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md` menyebut **Monefyi Estimator** (`estimator.monefyi.com`), harga **Rp 99.000–149.000** one-time; `plans.ts` menetapkan **Rp 93.000** (coret Rp 150.000) untuk Standard (`estimator.froyek.com`); sementara `froyek/defaultContent.ts` memosisikan Froyek Pro/Enterprise & Estimator hanya lisensi penawaran. |
| 3 | `apps/landing/src/lib/froyek/defaultContent.ts` & `apps/landing/src/data/defaultContent.ts` vs `agent-core/src/appKnowledgeBase.generated.ts` & `docs/agent/LAPORAN-FASE-G.md` | Konflik | FAQ `froyek/defaultContent.ts` menyatakan *"Agen yang merencanakan pekerjaan secara andal belum tersambung ke aplikasi"*, bertentangan dengan KB aplikasi (`kb-ai-scan-undo`, Chat AI Pusat `/app/chat`, Scan Kesehatan Bisnis, Telegram Bot). FAQ `data/defaultContent.ts` juga terpisah dari generator KB tunggal. |
| 4 | `docs/PANDUAN_PENGGUNAAN_ESTIMATOR.md` vs `apps/web/src/pages/estimator/EstimatorGuidePage.tsx` | Duplikat & Konflik | Keduanya adalah panduan lengkap Estimator, namun versi Markdown masih memakai brand **Monefyi Estimator** dan belum memuat bagian proteksi *1 Perangkat Aktif (Single Device)* & *1 Lisensi = 1 Pengguna* yang ada di `EstimatorGuidePage.tsx`. |
| 5 | `docs/planner/LYNK_WEBHOOK.md` + `LYNK_RESEND_SETUP.md` + `ZERO_TOUCH_ORDERS.md` + `MAYAR_PAYMENT.md` vs `docs/planner/MIDTRANS_PAYMENT.md` | Konflik | Dokumen lama menetapkan **Lynk.id** sebagai gateway default (`planner.monefyi.com`), sedangkan `MIDTRANS_PAYMENT.md` menetapkan **Midtrans Snap** sebagai default utama (`froyek.com`, auto-fallback Mayar → Lynk), namun `froyek-readiness.json` (`01-R4`) masih menandai kredensial Midtrans belum diisi. |
| 6 | `docs/agent/PARITAS-FITUR-KANTOR-AI.md` + `docs/agent/F-PETA-LAYAR.md` + `docs/agent/PLAN-AGEN-FROYEK.md` vs `docs/agent/G-DITAHAN.md` + `docs/agent/LAPORAN-AKHIR-AGEN-F.md` | Konflik | Dokumen Fase A–C merujuk **6 agen** dan Dashboard Sarang 3D / Kantor AI (`/app/kantor-agen`, `OrchestratorPlanPage`); Fase F mengubah daftar resmi menjadi **7 agen**, dan Fase G (`G-DITAHAN.md`) menahan seluruh UI tersebut (`default = false`) demi Chat AI Pusat `/app/chat`. |
| 7 | `docs/agent/LAPORAN-AKHIR-AGEN-G.md` vs `docs/agent/LAPORAN-FASE-G.md` + `docs/agent/STATUS-ORKESTRATOR.md` | Konflik | `LAPORAN-AKHIR-AGEN-G.md` bertuliskan status *"PREVIEW LOKAL — BELUM DI-PUSH / BELUM DEPLOY PRODUKSI"*, sedangkan `LAPORAN-FASE-G.md` & `STATUS-ORKESTRATOR.md` menyatakan G0–G9 sudah rilis ke `main` + Supabase produksi. |
| 8 | `docs/adr/006-fase-5-mesin-alur.md` vs `agent-core/sop/*.yaml` & `docs/agent/AGENT_MANUAL.md` | Konflik | ADR 006 menyatakan ada **9 SOP** di `agent-core/sop/*.yaml`, sedangkan di repo sudah ada **10 berkas YAML**; `AGENT_MANUAL.md` hanya mencantumkan tool registry (belum memetakan daftar SOP maupun KB aplikasi). |
| 9 | `docs/finance/bizfinance/{AI-AGENT,API-CONTRACT,EVENTS,INTEGRATION}.md` vs `docs/finance/BIZFINANCE-WIRING.md` & `apps/web/src/pages/keuangan-bisnis/pages/Dokumentasi.tsx` | Konflik | Paket spesifikasi `bizfinance/*` mendeskripsikan modul standalone (`https://finance.froyek.app/api/finance`, claim `biz`, widget AI terpisah), sedangkan `BIZFINANCE-WIRING.md` menanamkannya langsung ke Froyek (`org_id`, buku besar F1, tanpa widget AI terpisah). `Dokumentasi.tsx` masih memajang panduan teknis developer/webhook ini di rute pengguna (`/app/finance-v2/bisnis/dokumentasi`). |
| 10 | `data/readiness/froyek-readiness.json` (`overall.honestSummary`) vs `docs/readiness/modules/08-agen-manajer-otonom.md` | Konflik | Field `overall.honestSummary` & `notReadyYet` pada `froyek-readiness.json` masih memuat kalimat lama *"Modul 08 Agen Manajer Otonom (baseline jujur 25/100 BELUM_LAYAK)"*, padahal `modules[code='08']` sudah bernilai **82 / 100 (`SIAP_TERBATAS`)**. |
| 11 | `docs/ux/FLOW-ONBOARDING.md` + `apps/web/src/components/dashboard/OnboardingTourModal.tsx` vs `RapikanBisnisWizard.tsx` + `GuidedCleanupWizardModal.tsx` vs Chat Pusat Fase G | Duplikat & Konflik | Dua wizard cleanup terpisah (`RapikanBisnisWizard` & `GuidedCleanupWizardModal`) dan `OnboardingTourModal` (langkah 4 masih mengarahkan ke Halaman Rencana terpisah) bertentangan dengan alur tunggal Fase G (`Scan & perbaiki` di Chat AI). |
| 12 | `docs/MONEFYI_LIGHT_MODE_COMPLETION.md` vs `docs/LIGHT_MODE_COMPLETION_REPORT.md` & `docs/APA_ITU_MONEFYI.md` vs `docs/APA_ITU_PLANNER.md` & `my-supabase-project/supabase/functions/{stay-ai,ai-user-coach}` | Duplikat / Usang | Laporan tema PWA ganda (`app/css/**` legacy); seluruh korpus Monefyi Finance PWA (`Monevisor`, `ai-user-coach`) dan PMS hotel (`stay-ai`) tercampur di repo yang sama namun bukan bagian dari Froyek. |

---

## 3. Sumber Kebenaran yang Bisa Dipakai Pembangkit Otomatis

Seluruh fakta struktural aplikasi (daftar fitur aktif, rute, izin peran, entitas database, dan nama metrik) sudah tersedia secara deterministik di kode sehingga generator pengetahuan tidak perlu mengarang atau menyalin manual:

1. **Registry Alat & Spesifikasi Agen:**
   - `agent-core/src/registry.ts` (14 alat aktif: `find_project`, `find_party`, `find_wallet`, `get_project_cash`, `get_party_debt`, `prepare_record_cost`, `commit_record_cost`, `prepare_entry`, `commit_entry`, `get_finance_snapshot`, `propose_notification`, `get_advisor_brief`, `prepare_progress_update`, `commit_progress_update` — lengkap dengan `risk`, `minRole`, parameter, dan `AGENT_MANUAL` generator di `agent-core/src/generate.ts`).
   - `agent-core/functions.json` & `agent-core/mcp.json` (turunan registry).
   - `agent-core/src/officialAgents.ts`, `agent-core/src/runtime.ts` (`L0–L3`, `NEVER_AUTONOMOUS_ACTIONS`), `agent-core/src/businessAuditor.ts` (detektor & bobot kesehatan bisnis).
2. **SOP Alur & Contoh Pertanyaan Nyata:**
   - `agent-core/sop/*.yaml` (10 SOP YAML: `bayar_hutang_pihak`, `buat_proyek_dari_template`, `catat_biaya`, `laporan_harian_proyek`, `minta_update_progres_lapangan`, `pinjam_internal`, `rekonsiliasi_kas`, `terima_uang_klien`, `tinjau_proyek_berisiko`, `update_progres_pekerjaan` — memuat `domain`, `intent`, `examples`, `prerequisites`, `steps`) serta `agent-core/src/sopData.ts`.
3. **Rute UI, Tab Pengaturan & Guard Peran:**
   - `apps/web/src/router.tsx` (rute publik, auth, onboarding, `/app/*`, `/admin`).
   - `apps/web/src/components/AppShell.tsx` (tab `home`, `projects`, `hr`/`team`, `finance`, `estimator`, `database`, `settings`, sub-rute `projects/:id`, `database`, `settings`, `rab/*`, `estimator/*`, `finance-v2/*`, `chat`, `chat/:sessionId`, `uji-agen/*`, `kantor-agen/*`, dan guard peran worker/manager).
   - `apps/web/src/components/Layout.tsx` (label menu navigasi aktif).
   - `apps/web/src/pages/Settings.tsx` (tab `profil`, `organisasi`, `koordinasi`, `pricelist`, `notifikasi`, `keamanan`).
   - `apps/web/src/pages/estimator/EstimatorRoutes.tsx` & `apps/web/src/pages/finance-v2/FinanceV2Routes.tsx`.
   - `apps/web/src/lib/chat/uiFeatureFlags.ts` (daftar flag UI Fase G untuk menentukan fitur aktif vs ditahan).
4. **Skema Database & Kebijakan RLS (Migrasi):**
   - `my-supabase-project/supabase/migrations/*.sql` (184 berkas migrasi SQL, khususnya `20260523120000_planner_core_schema.sql`, seri A7–A11 `20261206203000..220500` pembelian/CS/memori, seri D1–G6 `20261207100000..20261208210500` rencana/temuan/work items/chat sessions/feature flags, serta `20261207120000_rab_upload_and_corpus_consent.sql`) sebagai sumber tabel, kolom, fungsi `is_org_member`, dan aturan hak akses nyata.
5. **Readiness Ledger & Metadata Modul:**
   - `data/readiness/froyek-readiness.json` (8 modul `01`–`08`, `overall`, `relations[]`, `doneItems`, `remainingItems`) + `scripts/sync-readiness.mjs` (pembangkit `froyek-readiness.generated.json` & `froyek-docs-bundle.generated.json`).
   - **Catatan ketergantungan gate:** `scripts/sync-readiness.mjs` membaca `globalDocs` & `contextualDocs` (100 dokumen) dari `froyek-readiness.json`, sementara `scripts/ux-docs-gate-check.mjs` mewajibkan 10 berkas `docs/ux/*.md` ada, dan `scripts/docs-gate-check.mjs` mewajibkan `docs/finance/CHANGELOG.md` diperbarui saat kode keuangan berubah.
6. **Kamus Metrik, Label Awam & Paket Publik:**
   - `apps/web/src/lib/dashboard/metricRegistry.ts` & `apps/web/src/lib/agent/workItemLabels.ts`.
   - `apps/landing/src/lib/pricing/plans.ts` & `apps/landing/src/lib/froyek/pricing.ts`.
7. **Pembangkit Pengetahuan & Sinkronisasi Lintas Lingkungan yang Sudah Ada:**
   - `scripts/sync-app-knowledge.mjs` → `agent-core/src/appKnowledgeBase.generated.ts` → `scripts/sync-agent-shared.mjs` → menyalin otomatis ke `my-supabase-project/supabase/functions/_shared/agent/` dan `apps/web/vendor/agent-core/`, dan sudah dicek di CI `.github/workflows/agent-eval.yml`.

---

## 4. Rekomendasi Satu Lokasi Sumber Kebenaran (`knowledge/`) & Alasannya

### Struktur yang Diusulkan
Pusatkan seluruh **pengetahuan aplikasi yang boleh dikonsumsi AI (GM, CS, maupun FAQ publik/UI)** di satu direktori terstruktur di akar repo:

```text
knowledge/
├── _schema/                 # Skema front-matter & aturan validasi CI
├── _generated/              # Ringkasan otomatis (tools, SOP examples, rute, metrik, skema DB)
├── umum/                    # S0–S2: pengenalan Froyek, onboarding, glosarium awam, kamus angka, detektor
├── proyek/                  # S1–S2: proyek, RAP, Gantt, opname progres, foto bukti, Telegram lapangan
├── keuangan/                # S1–S2: catat biaya, neraca F1, kas/transfer, piutang/hutang, tutup bulan, pajak, investor
├── sdm/                     # S1–S2: undang tim/mandor, worker view, absensi GPS, kasbon, draf gaji (celah saat ini!)
├── pembelian/               # S1–S2: PR, PO, penerimaan barang, retur supplier (celah saat ini!)
├── estimator/               # S0–S2: panduan Estimator, SE47, cakupan SSH/IKK, konversi ke proyek, Studio 3D
└── cs/                      # S0–S1: FAQ publik, batas paket/harga, eskalasi WA resmi, penolakan jujur
```

*(Sementara itu, laporan historis fase/audit diarsipkan ke `docs/archive/`, dokumen arsitektur/ADR/readiness tetap di `docs/adr/`, `docs/readiness/`, `docs/plans/`, dan dokumen strategi/kredensial/ops `S4–S5` tetap terpisah di `docs/ops/` atau `docs/planner/` serta **diblokir** agar tidak pernah dibaca generator `knowledge/`.)*

### Format Wajib per Berkas (`knowledge/**/*.md`)
Setiap berkas Markdown di `knowledge/` wajib memakai YAML front-matter baku (selaras dengan kontrak `H-00b-kalibrasi.md`):
- `id`, `judul`, `modul`, `jenis`, `audiens` (`umum|pengguna_org|owner_org|admin_org|super_admin`), `sensitivitas` (`S0|S1|S2|S3`), `versi`, `diperbarui`, `sumber_kebenaran` (path kode/migrasi pembuktian), `status`, `pemilik`, `ringkasan`, `entitlement_required` (opsional, mis. `estimator`).

### Alasan Memilih Satu Lokasi `knowledge/`
1. **Menghilangkan Sumber Terpisah & Konflik Lintas Kanal:** Saat ini konten panduan tersebar di `scripts/sync-app-knowledge.mjs` (21 entri hardcoded), `apps/landing/src/lib/services/customerSupportService.ts` (hardcoded terpisah), `apps/landing/src/data/defaultContent.ts`, `apps/landing/src/lib/froyek/defaultContent.ts`, `EstimatorGuidePage.tsx`, dan berkas-berkas `docs/`. Menyatukannya di `knowledge/` membuat `apps/web` (Chat AI + CS Mbak Esti + EstimatorGuidePage) dan `apps/landing` (LiveChatWidget + FAQSection) membaca satu keluaran yang sama.
2. **Menutup Celah Penegakan Izin & Sensitivitas di Server (Temuan H-01):** Saat ini `appKnowledgeBase.generated.ts` tidak memiliki metadata peran/sensitivitas (`S0–S5`) dan hanya difilter di klien oleh `allowEstimatorInfo`. Dengan front-matter `audiens` + `sensitivitas` di `knowledge/`, generator `scripts/sync-app-knowledge.mjs` dapat memancarkan metadata tersebut ke `_shared/agent/appKnowledgeBase.generated.ts` dan `apps/landing`, sehingga:
   - `S0` saja yang boleh dikirim ke landing/anonim,
   - `S1` hanya untuk pengguna terautentikasi org (plus filter entitlement mis. `estimator`),
   - `S2` (keuangan CFO, neraca, pajak, gaji/kasbon, detektor org) ditahan di server untuk `owner`/`manager`, bukan `worker`,
   - `S3` hanya untuk `super_admin`, sedangkan `S4–S5` (strategi marketing internal, kredensial, secret) secara fisik berada di luar `knowledge/`.
3. **Menjaga Kebenaran Fakta Lewat Pembangkit Otomatis & CI Gate:** `scripts/sync-app-knowledge.mjs` yang diperbarui cukup mem-parse `knowledge/**/*.md` plus memverifikasi sinkronisasi terhadap `registry.ts`, `agent-core/sop/*.yaml`, `AppShell.tsx`, `metricRegistry.ts`, dan `plans.ts` (lalu diverifikasi oleh `sync-app-knowledge.mjs --check` & `sync-agent-shared.mjs --check` yang sudah terpasang di `.github/workflows/agent-eval.yml`).
4. **Mengisi Celah Modul yang Kosong & Membersihkan Legacy:** Memisahkan `Monefyi PWA` (`Monevisor`, `ai-user-coach`) dan `STAY` (`stay-ai`) serta laporan historis ke arsip mencegah AI Froyek menelan konteks produk yang salah, sekaligus memaksa pengisian panduan resmi untuk modul **pembelian** (PR/PO/retur) dan **sdm** (absensi GPS/kasbon/upah) yang saat ini belum tersedia.
5. **Catatan Sebelum Memindahkan Berkas Saat Ini:** Sebelum mengarsipkan `docs/ux/*.md` atau dokumen `globalDocs`/`contextualDocs`, perbarui daftar berkas di `scripts/ux-docs-gate-check.mjs` dan `data/readiness/froyek-readiness.json` agar pemeriksaan `sync-readiness.mjs --check` dan `ux-docs-gate-check.mjs` tetap lulus.
