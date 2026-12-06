# STATUS-ORKESTRATOR — Pembangunan Tim Agen AI Otonom Froyek

**Terakhir Diperbarui:** 2026-12-06T20:15:00+07:00  
**Repo Kerja:** `hanifrullyantp/monefyi` (`origin/main`, worktree terisolasi dari `5ae3cabb`)  
**Fase Berjalan:** **A10 Selesai → Lanjut Fase A11 (`feat/agent-a11`)**

---

## Ringkasan Progres per Fase

| Fase | Status | Branch / Commit | Keterangan & Evidensi |
|---|---|---|---|
| **A0** | ✅ SELESAI | `feat/agent-a0` (`25249398`) | Audit live DB `zzwqfmdyncxbolestkqp` & repo; buat Modul `08` + `PLAN-AGEN-FROYEK.md`; `sync-readiness.mjs --check` hijau (`score=71/100`, Modul `08=25`). |
| **A1** | ✅ SELESAI | `feat/agent-a1` (`f05817eb`) | Rilis ke `origin/main`. Fix 4 bug `planner-agent-run` (`v19`), satukan `runtime.ts` + `decideActionStatus`, 14 tool progres, 775 laporan statis ditandai + cron dimatikan, RLS 6 tabel presentasi (`get_advisors` `0` `ERROR`), lulus peninjau independen. |
| **A2** | ✅ SELESAI | `feat/agent-a2` (`64863d93`) | Rilis ke `origin/main`. `AgentSpec` (6 agen hub-and-spoke), `runSopLoop` + `validateToolArgs` + `routeTiered`, 4 tabel blackboard ber-RLS (`tasks/events/messages/inbox`) + lock atomik `SKIP LOCKED` + trigger DB + telemetri `ai_usage_logs`, `planner-agent-run` v20 `ACTIVE`, `agentKernel.test.ts` lulus. |
| **A3** | ✅ SELESAI | `feat/agent-a3` (`5d8469fc`) | Rilis ke `origin/main`. `profileCore.ts` + `profileBootstrap.ts`, blokir prasyarat SOP di `loop.ts` & `planner-agent-run` (`v22 ACTIVE`), RPC `planner_company_profile_upsert`, `companyProfileService.ts`, & 11 tes `companyProfile.test.ts` lulus. |
| **A4** | ✅ SELESAI | `feat/agent-a4` (`1fad4b90`) | Rilis ke `origin/main`. `channelOutbox.ts`, `fieldProgress.ts` (`voicePath`/`photoPath`), `whiteboardIntake.ts` (tolak CCTV), `fieldAnomalies.ts`, `planner_channel_outbox` + `planner_field_anomalies` ber-RLS, `tg-dispatch` & `tg-webhook` v17 `ACTIVE`, & simulasi 7 hari lulus. |
| **A5** | ✅ SELESAI | `feat/agent-a5` (`61f5564f`) | Rilis ke `origin/main`. `financeEntryEngine.ts` + `financeAgent.ts` (13 intent loop, hutang/piutang per pihak/proyek, draf penagihan `L1`, rekonsiliasi harian + duplikat, kas 13 minggu, draf gaji tukang), migrasi `20261206193000` + `20261206194000` terverifikasi SQL (`53` baris detail, `0` `ERROR`), `planner-agent-run` v24 `ACTIVE`, & lulus audit peninjau independen. |
| **A6** | ✅ SELESAI | `feat/agent-a6` (`f0a905e0`) | Rilis ke `origin/main`. `hrAgent.ts` (geofence anti-spoof, 9 kode anomali SDM berbukti, draft payroll dari absensi selalu `draft`, kontrol batas kasbon, RBAC `filterHrdRecordsByRole`), migrasi `20261206200000` terverifikasi SQL & transaksi rollback (`0` `ERROR`), & 13/13 suite Vitest lulus. |
| **A7** | ✅ SELESAI | `feat/agent-a7` (`42a8579f`) | Rilis ke `origin/main`. `purchasingAgent.ts` (PR vs RAP & stok, quote ranking, PO vendor baru terkunci `draft` di L3, rekonsiliasi 3-arah GRN/Retur, isolasi org), migrasi 5 tabel ber-RLS `20261206203000` + view `planner_v_purchasing_rap_variance` terverifikasi 2 org rollback (`0` `ERROR`, `0` residu), & 14/14 suite Vitest + `tsc` + `vite build` lulus. |
| **A8** | ✅ SELESAI | `feat/agent-a8` (`371dfe1c`) | Rilis ke `origin/main`. `csAgent.ts` (tanya-jawab internal lintas 6 domain ber-`evidence_refs`, portal klien baca-saja terproteksi token, tiket/lead triage, pesan keluar selalu `draft`, blokir `whatsapp_unofficial`), migrasi 3 tabel ber-RLS `20261206210000` terverifikasi (`0` `ERROR`, `0` residu), & 30 query `csAgent.test.ts` + 15/15 suite Vitest + `tsc` + `vite build` lulus. |
| **A9** | ✅ SELESAI | `feat/agent-a9` (`2215070b`) | Rilis ke `origin/main`. `managerAgent.ts` (blackboard dedupe, 4 konflik lintas-spesialis, memori koreksi wildcard/case-insensitive, antrean <=5 + akumulasi `dailyCap`, brief pagi/mingguan bukti-terikat & auditor ketat), hardening `runtime.ts`, `planner-agent-run` v25 `ACTIVE`, 3 migrasi aditif (`0` `ERROR`), simulasi 14 hari (`16/16` Vitest `112/112`), & re-audit `A9 Independent Reviewer` **`PASS`**. |
| **A10** | ✅ SELESAI | `feat/agent-a10` (menunggu push `main`) | `AgentOfficePage.tsx` (`/app/kantor-agen`), `AgentOfficeAtomCanvas.tsx` (Three.js 3D + fallback SVG 2D), `agentOfficeService.ts` (6 node hub-and-spoke, antrean `<=5`, kill switch + latensi ms, undo 1-ketuk, filter `legacy_placeholder`, biaya nyata `ai_usage_logs`), tab `'cs'` di `managerAgentService` & `ManagerWorkspaceModal`, serta `18/18` Vitest (`223/223`) + `tsc --noEmit` lulus. *(Kesenjangan jujur `08-R5`: render Chromium live belum dijalankan karena Chrome DevTools MCP timeout persetujuan remote debugging & Playwright absen lokal).* |
| **A11–A12** | ⏳ BERIKUTNYA | — | Masuk ke **Fase A11** (Eval CI pemblokir merge, mode bayangan & tangga otonomi per intent + **Peninjau Independen Wajib**) lalu **Fase A12**. |

---

## Keputusan Mandiri yang Telah Diambil

1. **Isolasi Worktree A0–A12:** Workspace utama user tetap aman di `feat/rab-design-system`; seluruh A0–A12 berjalan di worktree bersih dari `origin/main`.
2. **Sinkronisasi 49 File `agent-core`:** `scripts/sync-agent-shared.mjs --check` kini mengawal `_shared/agent/`, `_shared/channel/`, `apps/web/vendor/agent-core/`, dan `agent-core/src/` (termasuk `runtime.ts` yang ikut terupdate di `_shared/agent/` & `managerAgent.ts`).
3. **Pemisahan `voicePath` vs `photoPath` di `handleUpdate.ts` & Kolom DB:** Voice note lapangan tidak lagi menimpa kolom `photo_path` sehingga klaim `selesai` tetap terblokir bila foto bukti asli belum dikirim.
4. **Kepatuhan `verify_jwt: false` untuk Webhook & Dispatch Telegram:** Kedua fungsi Telegram tetap memakai guard rahasia internal (`X-Telegram-Bot-Api-Secret-Token` & `x-channel-dispatch-secret`) dan `verify_jwt: false`, sedangkan `planner-agent-run` (`v24 ACTIVE`) menjaga `verify_jwt: true`.
5. **Jurnal Immutable & Whitelist `reference_type` (`manual`):** `planner_agent_commit_finance_entry` menulis seluruh metadata dalam 1x `INSERT`, memvalidasi `reference_type`, dan menindaklanjuti seluruh temuan peninjau independen A5.
6. **Geofence Server-Side & Reuse Domain HRD (`hrdGovernance` + `hrdPayroll`):** Trigger `trg_a6_validate_attendance_geofence` menghitung jarak Haversine langsung di DB dan selalu menimpa klaim `is_offsite=false` dari klien.
7. **Domain Purchasing Terstruktur & Subquery View Variansi RAP:** View `planner_v_purchasing_rap_variance` (`security_invoker=true`) mengagregasi GRN dan Retur secara terpisah sebelum join ke PO.
8. **Klasifikasi Kata Utuh & Draft Ketat Pesan Klien (`csAgent.ts`):** Memakai batas kata (`\bpekerja\b`, `\bar\b`, `\bap\b`), menolak keras `whatsapp_unofficial`, serta memaksa `actionStatus='draft'` untuk seluruh pesan keluar klien hingga level `L3`.
9. **Pemisahan `planner_manager_weekly_briefs` & Hardening `auditBriefEvidenceIntegrity` (Pasca-Audit A9):** Untuk menjaga kompatibilitas strictly additive dengan `UNIQUE (org_id, report_date)` pada `planner_agent_reports`, brief mingguan disimpan di tabel khusus `planner_manager_weekly_briefs` sehingga tidak menimpa `daily_brief` di hari ke-7/ke-14; auditor bukti menolak titik ribuan palsu (`10.00` ≠ `1000`), `NaN`, singkatan (`5jt`), jam (`07:30`), dan whitespace-only `evidence_refs`.
10. **Reuse `undoService.ts`, Kolom `tenant_id` `ai_usage_logs`, & Normalisasi `string[]` `evidence_refs` (A10):** Alih-alih menggandakan SQL pembatalan di Kantor Agen, `agentOfficeService.ts` memakai langsung `listRecentUndoable`/`undoReversibleAction`; membaca `ai_usage_logs` lewat `tenant_id` (bukan `org_id`); dan menormalisasi `evidence_refs` menjadi `string[]` valid agar cocok dengan CHECK `planner_valid_evidence_refs` di DB.
11. **Kejujuran Uji Browser Live (A10):** Karena Chrome DevTools MCP menunggu persetujuan remote debugging (`list_pages` timeout 60s) dan biner Playwright tidak terpasang lokal, pemeriksaan render HTML 2D diverifikasi lewat `renderToStaticMarkup` di Vitest sedangkan uji visual browser live dicatat terbuka di `08-R5` (`SEDANG`).
12. **Biaya AI Uji Kumulatif Saat Ini:** **Rp 0** (batas peringatan: **Rp 100.000**; A0–A10 seluruhnya deterministik).

---

## Titik Lanjut Berikutnya
1. Push 1x `feat/agent-a10` → `origin/main` setelah dokumen penutup & build hijau.
2. Lanjut ke branch `feat/agent-a11` (**Fase A11 — Eval CI, Mode Bayangan, Tangga Otonomi & Peninjau Independen Wajib**).
