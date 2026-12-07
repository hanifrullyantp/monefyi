# LAPORAN-FASE-C — Checkpoint Unifikasi Kantor AI di Dashboard, Mode Terang & Verifikasi Live

**Tanggal Mulai:** 2026-12-07  
**Repositori Aktif:** `hanifrullyantp/monefyi` (worktree bersih branch `feat/fase-c-kantor-ai-dashboard` dari `origin/main` `6aa7fceb`)  
**Org Uji Tunggal (`owner` aktif `hanif.rullyant@gmail.com`):** `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`)  

---

## Fase C0 — Baseline & Audit Paritas Fitur (Read-Only)

**Status:** ✅ **SELESAI** — 6 temuan kode/tema/DB diverifikasi ulang, `get_advisors(security)` `0 ERROR`, 5 model `:free` OpenRouter terkonfirmasi aktif `0/0`, & matriks paritas ditulis di `docs/agent/PARITAS-FITUR-KANTOR-AI.md`.

### Ringkasan Temuan C0
1. **Live Supabase Produksi (`zzwqfmdyncxbolestkqp`):**
   - `planner_user_ai_secrets`: total `1` baris milik user `9390c35f-...` (`provider='gemini'`, **bukan** anggota `Intero`); untuk `hanif.rullyant@gmail.com` (`3a7bd51b-...`) dan `provider='openrouter'` berjumlah **`0` baris**. Artinya eksekusi OpenRouter live (`C4`) tetap wajib berstatus **`MENUNGGU_KUNCI_OPENROUTER`** tanpa pemalsuan.
   - Data `Intero` terverifikasi: `runs=1`, `actions=2`, `tasks=10`, `pending_inbox=5`, `chat_msgs=0`, `waiting_evals=5`, `active_undo=10`.
   - `get_advisors(security)`: **`0 ERROR`** (`5 WARN`, `1 INFO`).
2. **Audit Kode KONTEKS:** Keenam masalah (jeda per-agen lokal, `mode:'execute'` paksa, bypass `saveAgentGovernanceSettings`, tema `'dark'` default, `force-dark`/`overlay-dark` & warna hard-code gelap, fallback `'Intero Studio'`, & `AgentHomePanel.tsx` 0 impor) terkonfirmasi 100% akurat.
3. **Playwright & Browser:** `npx --no-install playwright` & `/Users/user/Library/Caches/ms-playwright` kosong saat baseline (akan dipasang di scratch `/tmp/pw-c5` pada C5).
4. **PR Terbuka:** PR `#21` (`feat/rab-design-system`) & `#22` (`feat/rab-92-jujur`) dibiarkan terpisah dan **tidak** disentuh sesuai aturan.
5. **Keputusan Otonom C0 (Kanvas Tunggal):** `konteks` -> ada 2 kanvas atom (`AtomOffice.tsx` CSS/SVG 3D vs `AgentOfficeAtomCanvas.tsx` Three.js WebGL); `opsi` -> pakai Three.js di Dashboard vs pakai `AtomOffice.tsx` sebagai kanvas tunggal yang mendukung Light & Dark mode penuh serta rendering stabil di headless/mobile 380px; `pilihan` -> pilih **`AtomOffice.tsx`** + Inspector 6 Agen penuh dan alihkan `/app/kantor-agen` menjadi redirect ke Dashboard.


---

## Fase C1 — Kontrak Backend `paused_agents` & Lapisan Data Terpadu (`useAgentOffice`)
- **Migrasi DB:** `20261207070000_c2_paused_agents_column.sql` + rollback manual menambahkan kolom `paused_agents text[] NOT NULL DEFAULT '{}'::text[]` pada `planner_agent_settings` (diterapkan sukses ke `zzwqfmdyncxbolestkqp`, `get_advisors(security)` tetap **`0 ERROR`**).
- **Edge Function `planner-agent-run`:** Di-deploy menjadi **v29 (`ACTIVE`, `verify_jwt: true`)**. Membaca `paused_agents` sebelum memanggil `planner-ai-proxy` / `runSopLoop` dan mengembalikan HTTP `423` (`agen_dijeda`) bila agen target dijeda pemilik.
- **Lapisan Data Frontend Terpadu:** `agentOfficeService.ts` (`pausedAgents`, `saveOrgPausedAgents`, `changeOrgAutonomySafe`), `hqAgentOfficeService.ts` (hapus `'Intero Studio'`, muat `paused_agents`), `futuristicAdapter.ts` (`hqAgentToCoreAgent`), `hooks/useAgentOffice.ts`, & `useAgentOffice.test.ts` (**9/9 tes lulus**).

---

## Fase C2–C3 — Unifikasi Dashboard `/app?tab=home`, Light Mode Default & Perbaikan Kontras
- **Light Mode Default:** `hqTheme.ts` (`HQ_THEME_STORAGE_KEY = 'froyek.hq.theme.v2'`, default `'light'` walau kunci lama menyimpan `'dark'`, `hqTheme.test.ts` **3/3 lulus**). `agentic-hq.css` memisahkan `.light .panel` menjadi kartu putih terang WCAG AA dan mencabut `.force-dark`/`.overlay-dark`/hard-code gelap di `HeroSection.tsx`, `AtomOffice.tsx`, `Overlays.tsx`, & `primitives.tsx`.
- **Unifikasi Dashboard & Redirect:** `Dashboard.tsx` menghadirkan view terpadu `?view=ringkasan|chat|monitor|model|audit`, `KantorAiChatPanel.tsx` kini default `mode: 'dry_run'`, `Layout.tsx` mengarahkan tombol nav `✦` & sidebar `Agent · Froyek AI` ke `/app?tab=home&view=chat`, `AppShell.tsx` menambahkan `<KantorAgenRedirect />` (`/app/kantor-agen/*` → `/app?tab=home&view=...`), dan file mati `AgentHomePanel.tsx` dihapus.

---

## Fase C4–C6 — Status Jujur Model OpenRouter `:free`, Browser Playwright Chromium & Intero
- **C4 & C6 (Jujur):** Query produksi mengonfirmasi `owner_openrouter_secrets = 0`; 5 model `:free` (`baidu/ernie-5.5-flash-preview:free`, `particle-ai/particle-1:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3.5-super-vl:free`) tercatat di `docs/agent/uji/c4-live-status.json` dengan status **`MENUNGGU_KUNCI_OPENROUTER`** dan total biaya nyata **`Rp 0`**.
- **C5 Browser Playwright:** Menggunakan Chrome sistem + `playwright` (`/tmp/pw-c5/capture-c5.mjs`) terhadap `127.0.0.1:4179` (`VITE_DEV_DEMO_AUTH=true`): **11 tangkapan layar** (`1280x800` & `380x812` Light/Dark + Chat + Monitor + Model + Audit + redirect `/app/kantor-agen`) di `docs/agent/uji/screenshots/c5/` lulus dengan **`0` horizontal overflow** dan **`0` page errors**. Inspeksi visual turut memperbaiki warna metrik KPI `HeroSection.tsx` memakai variabel CSS `var(--color-*)` agar kontras Light Mode mencapai WCAG AA.

---

## Fase C7–C8 — Developer Admin `Agen AI`, Kalibrasi Jujur & Audit Independen
- `AdminAgentAiPanel.tsx` + `.test.ts` menampilkan timeline Fase C, matriks OpenRouter jujur, ringkasan 4 pemeriksaan Playwright C5, dan tombol buka dokumen `LAPORAN-AKHIR-AGEN-C.md` & `PARITAS-FITUR-KANTOR-AI.md`.
- `.github/workflows/agent-eval.yml` diperluas ke **36 suite Vitest** (`useAgentOffice.test.ts` + `hqTheme.test.ts`).
- Modul `08` dikalibrasi jujur dari `77` menjadi **`79 / 100` (`SIAP_TERBATAS`)** (tetap di bawah 80 karena `08-R6 TINGGI` menunggu kunci OpenRouter pemilik).
