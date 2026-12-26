# 07 · Fondasi Data Master, Keamanan RLS & Infrastruktur

- **Route / Permukaan:** `/app/database` · `/app/rab/ahsp-import` · Supabase Cloud · GitHub Actions CI/CD
- **Lokasi Kode:** `apps/web/src/pages/DatabaseMaster.tsx`, `apps/web/src/pages/rab/AhspImport.tsx`, `my-supabase-project/supabase/`, `.github/workflows/`
- **Bobot Ekosistem:** `8%`
- **Skor Terkini:** **74 / 100** (raw `82`, dibatasi `1` blocker KRITIS terbuka `07-R2`) · Target: `92 / 100`
- **Status:** `SIAP_TERBATAS`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `PLAN_AGENT_100.md` · `docs/migration/orch/FINAL.md` · CI `supabase-planner-deploy` `#46871481535`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 84 |
| Akurasi Data | 78 |
| Kelengkapan Fitur | 82 |
| Keamanan & Deploy | 78 |
| Pengujian Otomatis | 90 |

## Sudah Selesai & Terbukti
- **`07-D1` Rotasi & sinkronisasi secret key Supabase baru ke GitHub Secrets & Vercel (`T5`):** Layanan portal tetap berjalan mulus dengan publishable/secret key baru.
- **`07-D2` Hardening storage AI key sisi klien + penulisan SQL Fase 6 & `planner-ai-proxy` lokal:** AI key dipindah ke `sessionStorage`/memori.
- **`07-D3` Lockdown RLS 9 tabel public (`0 ERROR`), pencabutan RPC `anon`, Disk I/O, `rab_price_tables`, & aktivasi `planner-ai-proxy` produksi:** CI `#46871481535` sukses (`20261202000000`, `20261202103915`, `20261202140000`, `20261202153000`), `get_advisors` mencatat `rls_disabled_in_public = 0 ERROR`, RPC `SECURITY DEFINER` callable `anon` turun `52 -> 47`, 73 Edge Functions `ACTIVE`, serta `AI_SECRET_KEY` & `VITE_AI_PROXY_ENABLED=true` terpasang.
- **`07-D4` Perbaikan tes regresi `g10ChannelsAndProactiveSim.test.ts`, pemangkasan deploy Vercel `0–2/push`, & isolasi PR `feat/rab-design-system`:** Tes `g10` (`4/4`), `apps/web` (`117/117` file / `823/823` tes), & `apps/landing` (`21/21` tes + build) lulus; 7 webhook Git Vercel diputus.
- **`07-D5` Hardening lanjutan Fase B1 & `verify_jwt` Edge Function:** Migrasi `20261206230000_b1_revoke_anon_security_definer.sql` mencabut `PUBLIC`/`anon` pada `39` fungsi `SECURITY DEFINER` + `3` fungsi agen (`anon` `SECURITY DEFINER` turun `52 -> 13`), `B1_SQL_GATE_PASS`, `get_advisors(security)` `0 ERROR`, dan `planner-ai-proxy` dikunci `verify_jwt = true` di `config.toml` & workflow CI.
- **`07-D6` Fase I — Mesin Waktu, Backup Lapis B Terverifikasi, Pemulihan Salinan/Sebagian+Undo, Jejak Audit Append-Only & I10:** Audit `I-AUDIT-BACKUP.md` (paket Supabase `free`, PITR = 0 -> Lapis B), migrasi `20261209130000`–`133000` terpasang di `zzwqfmdyncxbolestkqp` (`backup_*`, `audit_events` append-only trigger `42501` + redaksi secret, `uji_catatan`, `audit_reports`, bucket privat `planner-backups-private`, cron #21 & #22, RPC `planner_verify_pg_snapshot_checksum`), `planner-backup-ops` v2 deployed `verify_jwt=true` (`401` tanpa JWT), UI `Cadangan & Uji` 9 bagian (`SuperAdmin` & `Settings`) + Mesin Waktu mode baca, Vitest `167/167` (`1132/1132` tes) termasuk `faseIBackupAudit.test.ts` (5/5), `tsc` `0` error, Vite build, & Audit Independen Ronde 3 `VERDICT: PASS` (`0` mutasi `Intero`).

## Belum Selesai / Blocker Terbuka
- **`07-R2` [KRITIS] Nonaktifkan legacy JWT `anon` & `service_role` keys pasca audit log klien & rollout `21196f0a`:** Seluruh frontend produksi (`froyek.com`, `estimator.froyek.com`, `froyek.com/app`, `3d.froyek.com`) sudah live, namun legacy JWT keys masih aktif di Supabase Dashboard sebagai masa transisi (`docs/migration/orch/FINAL.md`).

## Riwayat Update Agent
- **2026-12-26 — Pemasangan Skill `dev-os-reporter` + Kait Sesi Baru (`74/100` tetap):** Memasang skill resmi OpenCode & Zed (`.opencode/skills/dev-os-reporter/SKILL.md`, mirror `.agents/skills/` dan global `~/.config/opencode/skills/`, `~/.agents/skills/`), kait selalu-aktif `.opencode/instructions/00-bahasa-dan-dev-os.md` via `opencode.json`, serta penyelarasan `AGENTS.md` dan `.cursorrules` (Bahasa Indonesia + auto-load skill + gerbang penutup). Tidak ada perubahan kode aplikasi, blocker `07-R2` tetap terbuka, skor tidak berubah.
- **2026-12-23 — Implementasi lokal Unified Manager UM-01–UM-12 (`74/100` tetap, deployment/RLS terbuka):** `PROGRESS-UNIFIED-ECOSYSTEM.md` mencatat seluruh tiket implementasi lokal selesai, dengan UM-06 menyisakan Deno check dan verifikasi Supabase RLS dua organisasi, serta handoff config dan live RLS masih pending. Tidak ada production deployment; skor tidak berubah dan blocker kritis `07-R2` legacy JWT `anon`/`service_role` tetap terbuka.
- **2026-12-23 — Node/build tooling Studio 3D (`74/100`, tetap):** `apps/studio-3d/package.json` kini menjalankan `scripts/build-downloads.mjs` sebelum Vite build dan menyediakan `build:downloads`; ini menyiapkan artefak MCP/download untuk build Node lokal. Tidak ada migrasi atau perubahan produksi yang diverifikasi; `07-R2` tetap terbuka dan skor tetap.
- **2026-12-22 — AUD-7D Migrasi RLS Additive & Guard Lingkup Chat (`74/100`, tetap):** Migrasi keuangan yang sudah live tidak diedit lagi; perubahan masuk `20261222110000_p_finance_rls_hardening_v2.sql`. Migrasi baru `20261222120000_chat_workspace_scope_guard.sql` menambahkan trigger `BEFORE UPDATE` yang menolak perubahan `org_id`/`user_id` pada `planner_agent_chat_sessions` & `planner_agent_chat_messages`, sehingga upsert lokal tidak dapat menimpa baris org lain. Migrasi `20261222100000_admin_content_publishes_updated_at.sql` memakai `set_updated_at` dengan `SET search_path = public, pg_temp`. Ketiga migrasi belum diterapkan ke produksi (tindakan pemilik); skor tetap.
- **2026-12-01 — Security & Infra Auditor (`52/100`):** Key baru sudah sinkron; skor ditahan karena migrasi RLS hardening belum dideploy dan legacy keys masih aktif.
- **2026-12-02 — UI/UX Design System Architect (`52/100`):** Unifikasi token desain RAB Architectural Studio pada `apps/web` & `apps/landing` di branch preview `feat/rab-design-system`.
- **2026-12-02 — Orkestrator Stabilisasi Produksi (`74/100`):** Menuntaskan `supabase-planner-deploy` `#46871481535` (RLS `0 ERROR`, pencabutan RPC `anon`, Disk I/O, `rab_price_tables`, 73 Edge Functions `ACTIVE`), memasang `VITE_AI_PROXY_ENABLED=true`, dan meluluskan `823/823` tes `apps/web`. Skor naik menjadi `74/100` (raw `82`, ditahan `07-R2`).
- **2026-12-03 — Orkestrator Stabilisasi Produksi (`74/100`):** Rollout produksi `21196f0a` selesai untuk `planner-lp2` (`#47003595520`), `estimator` (`#47004219108`), `monefyi-planner` (`#47004584093`), & Edge Functions Midtrans (`#46983860735`); seluruh 4 domain utama terverifikasi `HTTP 200`. Skor tetap `74/100` menunggu penonaktifan legacy JWT keys (`07-R2`).
- **2026-12-06 — Orchestrator Fase B1–B11 (`74/100`):** Mencabut akses `anon` pada 39 fungsi `SECURITY DEFINER` + 3 RPC agen (`52 -> 13`), mengunci `planner-ai-proxy` `verify_jwt = true`, & menjaga `get_advisors` `0 ERROR`. Skor tetap dibatasi `74/100` oleh `07-R2`.
- **2026-12-09 — Orchestrator Fase I (`74/100`):** Menambahkan Mesin Waktu baca-saja, backup Lapis B (`pg_cron` + SHA-256 + retensi 14h/8m/12b), pemulihan aman ke salinan / sebagian + Undo, jejak audit `audit_events` append-only, dokumen laporan `audit_reports`, & halaman `Cadangan & Uji` 9 bagian, lolos Vitest `167/167` (`1132/1132`), build `3820` modul, & Audit Independen Ronde 3 `VERDICT: PASS` (`0` mutasi `Intero`). Skor Modul `07` tetap dibatasi jujur `74/100` oleh `07-R2`.
