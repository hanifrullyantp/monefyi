# G-AUDIT-CHAT — Audit Menyeluruh Sistem Chat AI, Riwayat, Konteks & Basis Pengetahuan CS (G0)

**Tanggal Audit:** 2026-12-08  
**Branch / Basis:** `feat/fase-g-chat-pusat` (dari `origin/main` `6dcef230`)  
**Scope:** Read-only terhadap kode repo `hanifrullyantp/monefyi` & skema DB produksi `zzwqfmdyncxbolestkqp` (`0` mutasi data bisnis `Intero`).

---

## 1. Peta Komponen Chat Saat Ini (`path:baris`)

| Elemen Saat Ini | Lokasi Kode (`path:baris`) | Catatan Audit G0 |
|---|---|---|
| Modal Chat Utama (`"Froyek AI · Ruang Kerja GM"`) | `apps/web/src/components/agent/FroyekAiChatModal.tsx:15-333` | Dipanggil dari `Layout.tsx:944`; header ganda (popup header + inner `KantorAiChatPanel`), sub-tab `Chat AI / Input Cepat`, memanggil `useAgentOffice` sendiri (`FroyekAiChatModal.tsx:132`). |
| Panel Chat Utama | `apps/web/src/components/agent/KantorAiChatPanel.tsx:137-1443` | Memuat toggle tab `Chat AI`/`Perintah Cepat`, selector mode (`Siapkan Draf Usulan` / `Tanya & Cek Saja`), 6 chip agen, tombol `"Jadikan Pekerjaan"`, banner rencana aktif permanen, dan `"Tes Koneksi"`. |
| Tombol `✦` BottomNav, Sidebar CTA, Header CTA & `openCommandModal` | `apps/web/src/components/Layout.tsx:308-316`, `430-455`, `836-875` | `openCommandModal` membuka `commandModalOpen` (`FroyekAiChatModal`); tombol mengambang CS (`CustomerSupportWidget`) terpisah di `Layout.tsx:950`. |
| Tombol Chat Mengambang CS (`Mbak Esti`) | `apps/web/src/components/common/CustomerSupportWidget.tsx:77-505` | FAB terpisah dari Chat AI utama; memakai rule berbasis kata kunci di `customerSupportService.ts`. |
| Form Perintah Lama (`CommandModal`) | `apps/web/src/components/CommandModal.tsx:40-1379` | Dirender saat `modalMode === 'quick'` (`FroyekAiChatModal.tsx:160-167`), berisi `quickCommands` (`Catat Biaya`, `Update Progress`, `Cek Budget`, `Log Pekerja`). |
| Service Client & Session | `apps/web/src/services/kantorAiService.ts:612-816`, `apps/web/src/services/agentChatSessionService.ts:1-203` | `loadChatHistory`, `sendAgentChatMessage`, `loadChatSessions`, `createChatSession`, `updateChatSessionMeta`. |
| Orkestrator Hook Chat | `apps/web/src/hooks/useAgentOffice.ts:159-690` | Menyimpan state `chatMessages` & `chatSessions` di state React lokal per pemanggil hook (`Dashboard`, `FroyekAiChatModal`, `AgentOfficePage`). |
| Edge Functions Chat & Proxy | `my-supabase-project/supabase/functions/planner-agent-run/index.ts:801-910`, `planner-ai-proxy/index.ts` | Memproses pesan dengan `llmEngine`, memanggil `runSopLoop`, lalu menulis ke `planner_agent_chat_messages`. |

---

## 2. Mengapa Riwayat Chat Masih Hilang atau Tidak Konsisten Saat Ditutup / Refresh?

Audit menemukan **5 penyebab teknis nyata** di `origin/main`:
1. **State & Hook Terpisah + Unmount Modal (`Layout.tsx:944`, `FroyekAiChatModal.tsx:132`, `useAgentOffice.ts:159`):** `FroyekAiChatModal` hanya di-mount saat `commandModalOpen === true`. Begitu modal ditutup, seluruh instance `useAgentOffice` (termasuk `chatMessages`, `chatSessions`, draf, dan status pengiriman) terhapus dari memori. Jika dibuka lagi di Mode Demo atau sebelum sync DB selesai, utas terasa "kosong lagi".
2. **Mode Demo Tidak Pernah Persist Riwayat (`useAgentOffice.ts:536-579`, `kantorAiService.ts:617`, `agentChatSessionService.ts:90`):** Pada Mode Demo/offline, `sendChat` hanya melakukan `setChatMessages` di memori React, sedangkan `loadChatHistory` mengembalikan `[]` — setiap tutup modal, refresh, atau ganti halaman langsung menghapus semua pesan.
3. **Pesan User di Produksi Hanya Ditulis di Akhir Request (`planner-agent-run/index.ts:848-882`):** Edge Function menyisipkan baris `user` dan `assistant` **hanya setelah seluruh proses LLM selesai**. Jika koneksi terputus, timeout, model OpenRouter gagal, atau pengguna menutup halaman sebelum balasan selesai, pesan pengguna hilang permanen tanpa rekaman di server.
4. **Effect `loadData` Me-reset / Race Condition (`useAgentOffice.ts:186-277`, `246-254`):** Setiap perubahan array `projects`, `transactions`, atau `todos` memicu `loadData` ulang dan dapat menimpa `chatMessages` atau membuka sesi yang berbeda bila `activeSessionId` masih berubah.
5. **Tidak Ada URL Route Khusus Chat & Posisi Gulir (`AppShell.tsx:248-262`):** Belum ada rute `/app/chat` dan `/app/chat/:sessionId`, sehingga *refresh*, tombol Back/Forward browser, tautan dalam balasan, sinkronisasi antar-tab browser, maupun pemulihan posisi gulir belum didukung.

---

## 3. Kondisi Tabel Sesi & Pesan Database Saat Ini (`zzwqfmdyncxbolestkqp`)

Tabel terkait yang sudah terpasang di skema `public`:
- **`planner_agent_chat_sessions` (`15` kolom):** `id`, `org_id`, `user_id`, `title`, `scope_type`, `scope_id`, `scope_label`, `pinned`, `archived`, `rolling_summary`, `parent_session_id`, `forked_from_message_id`, `last_message_at`, `created_at`, `updated_at`.
  - *Celah terhadap kebutuhan G1:* belum memiliki `auto_title` (penanda judul otomatis vs manual), `archived_at`, `deleted_at` (soft-delete 30 hari), dan `initial_context jsonb`.
- **`planner_agent_chat_messages` (`19` kolom):** `id`, `org_id`, `user_id`, `run_id`, `role`, `agent_id`, `content`, `attachments`, `tool_trace`, `evidence_refs`, `model_used`, `degraded`, `prompt_tokens`, `completion_tokens`, `cost_usd`, `latency_ms`, `created_at`, `session_id`, `mode`.
  - *Celah terhadap kebutuhan G1 & G5:* belum memiliki `blocks jsonb` (blok kaya terversi: teks/tabel/grafik/kartu/progres/hasil_dengan_undo), `refs jsonb` (entitas `@mention` terstruktur), `status` (`streaming`/`done`/`error`), `error_message`, dan `feedback` (`up`/`down`).
- **Tabel Snapshot Kesehatan per Periode (G6):** `planner_business_health_snapshots` **BELUM ADA** (yang ada hanya `planner_analysis_snapshots` proyek, `planner_finance_period_snapshots`, `planner_agent_test_snapshots`, `ux_data_cleanup_snapshots`). Fase G6 akan menambahkan `planner_business_health_snapshots`, `planner_agent_auto_approvals`, dan `planner_ui_feature_flags`.

---

## 4. Peta Basis Pengetahuan CS & Panduan Aplikasi (Audit G0 untuk G4)

Seluruh sumber pengetahuan aplikasi saat ini tersebar manual dan **belum disatukan untuk GM**:

| Sumber | Lokasi File | Format | Status Otomatisasi / Kebaruan |
|---|---|---|---|
| **CS Widget ("Mbak Esti" App)** | `apps/web/src/services/customerSupportService.ts:1-186` | TypeScript rule `if/regex` manual | Manual; tidak punya tanggal/versi; tidak sinkron dengan `registry.ts`/fitur baru. |
| **CS Widget (Landing Copy)** | `apps/landing/src/lib/services/customerSupportService.ts:1-171` | TypeScript rule manual terpisah | Duplikat manual dengan perbedaan copy kecil (mis. min password 6 vs 8 karakter). |
| **Agen CS Bisnis (`csAgent.ts`)** | `agent-core/src/csAgent.ts` | TypeScript helper | Fokus menjawab status data proyek/keuangan org (`evidence_refs`), **bukan** "cara pakai aplikasi". |
| **Estimator Knowledge Base** | `docs/ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md` | Markdown | Manual marketing/value prop Estimator; tidak otomatis terindeks. |
| **Panduan Keuangan & Peran** | `docs/finance/USER-GUIDE-ROLES.md`, `docs/finance/AGENT-GUIDE.md` | Markdown | Manual peran Keuangan/Advisor/CFO & kontrak 14 tool; diperbarui pada Fase F/K. |
| **Manual Tool Agen** | `docs/agent/AGENT_MANUAL.md` | Markdown auto-generated | Dihasilkan otomatis dari `registry.ts` (14 tool), tidak masuk UI Chat CS. |
| **Panduan Interaktif Estimator** | `apps/web/src/pages/estimator/EstimatorGuidePage.tsx:1-738` | React TSX statis | Panduan step-by-step Estimator, terpisah dari CS & GM Chat. |
| **Ledger Kesiapan & Changelog** | `data/readiness/froyek-readiness.json`, `docs/finance/CHANGELOG.md` | JSON & Markdown | Sumber kebenaran modul aktif, batasan fitur (`08-R6`, `Estimator Belum aktif`), dan changelog terbaru (`2026-12-08`). |

*Kesimpulan G4:* Diperlukan generator otomatis (`scripts/sync-app-knowledge.mjs` + `--check`) yang merangkai sumber-sumber resmi tersebut menjadi 1 basis pengetahuan berversi & bertanggal (`appKnowledgeBase.generated.ts`) agar **GM dan CS memakai sumber tunggal yang sama** melalui `cariPengetahuanAplikasi(...)`.

---

## 5. Daftar Tool Registry, Rute Utama & Konteks Entitas

- **Tool Registry (`agent-core/src/registry.ts:24-227` — 14 tools):**
  - *Read (6):* `find_project`, `find_party`, `find_wallet`, `get_project_cash`, `get_party_debt`, `get_finance_snapshot`, `get_advisor_brief`.
  - *Prepare (5):* `prepare_record_cost`, `prepare_entry`, `propose_notification`, `prepare_progress_update`.
  - *Commit (3):* `commit_record_cost`, `commit_entry`, `commit_progress_update`.
- **Rute Aplikasi Utama (`AppShell.tsx:248-262`):**
  - `/app?tab=home` (Ringkasan Dashboard)
  - `/app?tab=projects` & `/app/projects/:id` (Proyek)
  - `/app/estimator/*` (Estimator & RAB)
  - `/app/finance-v2/*` & `/app?tab=finance` (Keuangan: Kas, Tagihan/Piutang, Utang, Laporan)
  - `/app?tab=hr` (SDM, Karyawan, Absensi, Kasbon, Gaji)
  - `/app/database` (Barang, Material, Harga, Pihak)
  - `/app?tab=settings&st=...` (Pengaturan Profil, Organisasi, AI, Telegram)
  - `/admin` (Developer Admin — tab `Agen AI` tetap mempertahankan akses ke permukaan yang ditahan G7)
  - `/app/kantor-agen/*` (Ditahan oleh flag G7 default mati)
- **Konteks Konten Halaman Saat Ini (`FroyekAiChatModal.tsx:30-44`):**
  - Hanya menghasilkan label string `screenContextLabel` (`'Beranda Kantor Utama'`, `'Estimator & Penawaran'`, dll.) tanpa `pageContextRegistry`, tanpa `entityId` proyek yang sedang dibuka, dan tanpa aturan tafsir maksud per halaman (`Estimator` vs `Proyek` vs `Proyek A`).

---

## 6. Screenshot Baseline Awal (G0)

Diambil ke [`docs/agent/uji/screenshots/g/awal/`](uji/screenshots/g/awal/):
- `desktop-ringkasan-awal.png` (`1280×800`)
- `desktop-chat-modal-awal.png` (`1280×800`)
- `mobile-ringkasan-awal.png` (`380×812`)
- `mobile-chat-modal-awal.png` (`380×812`)
