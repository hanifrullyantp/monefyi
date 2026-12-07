# PARITAS-FITUR-KANTOR-AI — Inventaris Penyatuan Kantor Agen ke Dashboard `/app?tab=home`

**Tanggal Audit Baseline (C0):** 2026-12-07 (`main` `6aa7fceb`)  
**Repositori:** `hanifrullyantp/monefyi` (`zzwqfmdyncxbolestkqp`)  
**Keputusan Arsitektur Kanvas Tunggal:** Menggunakan `AtomOffice.tsx` (CSS/SVG 3D tanpa ketergantungan WebGL yang gagal saat headless/konteks terbatas) sebagai satu kanvas interaktif pada Hero dan tab Monitor di dalam Dashboard HQ (`/app?tab=home&view=monitor`), dipasangkan dengan kartu inspektor 6 agen penuh.

---

## 1. Verifikasi 6 Temuan KONTEKS (C0 Code + DB Inspection)

| # | Temuan dari KONTEKS | Verifikasi Aktual (Kode & Produksi) | Status di Fase C |
|---|---|---|---|
| **1** | Jeda per-agen hanya state lokal (`runtimeOverrides`) | **TERBUKTI** di `Dashboard.tsx:108,613-620` (tidak disimpan ke DB & diabaikan `planner-agent-run`). | Diperbaiki di C1/C2: kolom `paused_agents` via migrasi `20261207070000`, `planner-agent-run` v29 blokir `423 agen_dijeda`, `saveOrgPausedAgents`. |
| **2** | `handleCommandSubmit` selalu `mode: 'execute'` | **TERBUKTI** di `Dashboard.tsx:379` (`mode: 'execute'` hard-coded). | Diperbaiki di C2: Chat utama default `mode: 'dry_run'` dengan toggle eksplisit ke `'execute'`. |
| **3** | Ubah otonomi lewat `saveAgentGovernanceSettings` | **TERBUKTI** di `Dashboard.tsx:249-264` (`hqAgentOfficeService.ts:359` upsert langsung ke `planner_agent_settings.autonomy` tanpa gerbang `planner_agent_evaluate_autonomy_transition`). | Diperbaiki di C1/C2: `changeOrgAutonomySafe` mengizinkan turun level, memblokir `L3`, & mewajibkan RPC `planner_agent_evaluate_autonomy_transition` untuk naik level. |
| **4** | Tema default `'dark'` (`froyek.hq.theme`) | **TERBUKTI** di `Dashboard.tsx:56,81-87` (`'light' ? 'light' : 'dark'`). | Diperbaiki di C3: migrasi ke `froyek.hq.theme.v2` dengan default `'light'` (abaikan `prefers-color-scheme`). |
| **5** | `ModalShell` pakai `force-dark overlay-dark`, `AgentAvatar` & komponen lain hard-code gelap | **TERBUKTI** di `primitives.tsx:215-227,281,549`, `HeroSection.tsx:105`, `AtomOffice.tsx:41,174,217-221`, `Overlays.tsx:197,927`, `agentic-hq.css:156-189`. | Diperbaiki di C3: hapus seluruh `force-dark`/`overlay-dark` & hard-coded dark RGBA; kontras WCAG AA `>= 4.5:1`. |
| **6** | Fallback `'Intero Studio'` & `AgentHomePanel.tsx` kode mati | **TERBUKTI** di `Dashboard.tsx:88` (`tenant?.name ?? 'Intero Studio'`); grep seluruh `apps/web/src/` mengonfirmasi `AgentHomePanel.tsx` **0 impor**; `planner_user_ai_secrets` punya 1 baris milik user non-`Intero` (`gemini`), **0 baris OpenRouter milik pemilik**. | Diperbaiki di C1/C2: label jujur `'Demo Workspace (Simulasi)'` / `'Organisasi Anda'` + `perlu_data`; `AgentHomePanel.tsx` dihapus bersih. |

---

## 2. Matriks Paritas Fitur Lengkap (`AgentOfficePage` + `components/agent/*` + `ManagerWorkspaceModal` → `/app?tab=home`)

| Fitur / Komponen | Lokasi Lama | Tujuan di Dashboard `/app?tab=home` | Status Wiring Fase C | Guard Peran |
|---|---|---|---|---|
| **Chat Utama Manusia ↔ GM (`KantorAiChatPanel`)** | `AgentOfficePage` (`tab=chat`) | Drawer/Sheet `?view=chat` (klik `✦` navbar, `Agent` sidebar, atau strip tab) | Terpasang ke `useAgentOffice.sendChat` (`planner-agent-run` v29 + `planner-ai-proxy` v12) | Owner, Admin, Manager (`demo`: disabled info) |
| **Riwayat Chat Per Org (`planner_agent_chat_messages`)** | `kantorAiService.loadChatHistory` | `?view=chat` | Dimuat otomatis saat mount & refresh di `useAgentOffice` | Anggota org (RLS) |
| **Lampiran Foto Vision (`<= 2 MB`)** | `KantorAiChatPanel` | `?view=chat` composer | Dikirim ke `planner-agent-run` (rute model vision `nvidia/nemotron-3.5-super-vl:free`) | Owner, Admin, Manager |
| **Toggle Mode `dry_run` (Default) vs `execute`** | `KantorAiChatPanel` (sebelumnya `execute`) | `?view=chat` & pintasan cepat | **Default `dry_run`**; user pilih manual untuk `'execute'` | Semua penanya |
| **Jejak Langkah SOP (`tool_trace`), Badge Model + `fallback/degraded`, Token/Biaya/Latensi** | `KantorAiChatPanel` | `?view=chat` tiap pesan asisten | Telemetri nyata dari `planner-agent-run` (`MENUNGGU_KUNCI_OPENROUTER` jika tanpa kunci) | Semua |
| **Tautan Bukti (`evidence_refs`), Progres & Koordinasi Antar-Agen** | `KantorAiChatPanel` | `?view=chat` & `?view=audit` | Membaca `planner_agent_tasks`, `planner_agent_messages`, & `evidence_refs` DB | Semua |
| **Perintah Cepat (`CommandModal` & `ManagerWorkspaceModal` 5 divisi)** | `CommandModal.tsx`, `ManagerWorkspaceModal.tsx` | Pintasan di `?view=chat` (tab Perintah Cepat & 6 prompt spesialis + `Buka Modal Perintah Klasik` opsional) | Mengisi komposer `?view=chat` dalam mode `dry_run` | Owner/Manager (`worker`: quick mode) |
| **Kartu Proaktif & Eskalasi/Protes Divisi (konsep `ManagerWorkspaceModal`)** | `ManagerWorkspaceModal.tsx` (`agentProactiveService`) | `HeroSection`, `DecisionQueue`, & `?view=chat` Progres & Koordinasi | Eskalasi tersinkron ke `planner_agent_inbox` & `planner_finance_reminders` | Owner, Admin, Manager |
| **Pengaturan Kunci OpenRouter (`set_key` / `delete_key` / `status`)** | `OpenRouterSettingsPanel` (`AgentOfficePage?tab=settings`) | `?view=model` | Hanya tulis terenkripsi lewat `planner-ai-proxy`; kunci tak pernah tampil balik (hanya status + hint) | Tampil semua org; edit **Owner saja** |
| **Konfigurasi Rantai Model Fallback, Vision, Retry & Temperature** | `OpenRouterSettingsPanel` (`planner_agent_model_configs`) | `?view=model` | Disimpan ke `planner_agent_model_configs` per org | **Owner saja** |
| **Kanvas 6 Agen + Inspector Tugas/Antrean/Gagal/Aktivitas & Jeda Per-Agen** | `AtomOffice.tsx` + `AgentOfficePage` Monitor (`AgentOfficeAtomCanvas` diganti 1 kanvas) | Hero + `?view=monitor` + `AgentDrawer` | **`AtomOffice` tunggal** + Inspector 6 agen + `paused_agents` persisten ke DB | Kill/Pause: Owner/Admin |
| **Antrean Keputusan Lengkap + Overflow + *"Kenapa agen melakukan ini"*** | `AgentOfficePage` Monitor (`ownerQueue <= 5` + `overflow`) | Hero + `KendaliSection` + `?view=audit` | Setujui/Tolak (`decideInboxItem`) + catatan koreksi ke `planner_agent_correction_memory` | Owner, Admin |
| **Daftar Undo Penuh 7 Hari (`planner_reversible_actions`)** | `AgentOfficePage` & ringkasan `Dashboard` (sebelumnya max 3) | `?view=audit` + ringkasan cepat | Menampilkan seluruh aksi reversible aktif 7 hari (`undoAgentOfficeAction`) | Owner, Admin, Manager |
| **Log Audit Tindakan (`planner_agent_actions` + `explainAction`)** | `AgentOfficePage` Monitor | `?view=audit` (`officeVm.auditLog`) & `Workspace.LogPanel` | Terhubung penuh ke `planner_agent_actions` | Anggota org |
| **Pemakaian & Biaya AI Nyata Per Model (`ai_usage_logs`)** | `AgentOfficePage` Monitor | `?view=audit` | Menampilkan status `perlu_data` jika log kosong (`0` karangan) | Anggota org |
| **Kebijakan Otonomi Per Intent (`amount_band`, `daily_cap_rupiah`)** | `AgentOfficePage` Monitor (`autonomySummary`) | `?view=audit` & `AgentDrawer` | Turun level diperbolehkan; naik level lewat `planner_agent_evaluate_autonomy_transition`; `L3` diblokir | Owner saja |
| **Brief Harian & Mingguan Bukti-Terikat** | `AgentOfficePage` Monitor (`legacy_placeholder` disaring) | Panel GM di Dashboard & `?view=audit` | Saring `.neq('report_kind', 'legacy_placeholder')`, wajib `evidence_refs >= 1` | Anggota org |
| **Kill Switch Global + Latensi (ms)** | `AgentOfficePage` Header & Top Strip | Top Command Strip + `?view=audit` | `toggleOrgAgentKillSwitch` + tampilkan latensi ms | Owner, Admin |
| **Tautan Uji Agen (`/app/uji-agen`)** | `AgentOfficePage` Header | Command Strip Dashboard + `?view=model` | Tautan langsung `<Link to="/app/uji-agen">` | Owner, Admin |
| **Redirect Kompatibilitas `/app/kantor-agen`** | `AppShell.tsx` (`AgentOfficePage`) | Redirect otomatis `<KantorAgenRedirect />` | `?tab=chat`→`view=chat`, `monitor\|office`→`view=monitor`, `settings\|models`→`view=model`, `audit`→`view=audit` | ProtectedRoute |
| **Komponen Mati (`AgentHomePanel.tsx`)** | `components/dashboard/AgentHomePanel.tsx` | **Dihapus** | Terbukti `0` impor di seluruh `apps/web/src/` | — |
