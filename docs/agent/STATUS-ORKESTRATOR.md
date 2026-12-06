# STATUS-ORKESTRATOR — Pembangunan Tim Agen AI Otonom Froyek

**Terakhir Diperbarui:** 2026-12-06T19:10:00+07:00  
**Repo Kerja:** `hanifrullyantp/monefyi` (`origin/main`, worktree terisolasi dari `5ae3cabb`)  
**Fase Berjalan:** **A7 Selesai → Siap Lanjut Fase A8 (`feat/agent-a8`)**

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
| **A7** | ✅ SELESAI | `feat/agent-a7` (menunggu push `main`) | `purchasingAgent.ts` (PR vs RAP & stok, quote ranking, PO vendor baru terkunci `draft` di L3, rekonsiliasi 3-arah GRN/Retur, isolasi org), migrasi 5 tabel ber-RLS `20261206203000` + view `planner_v_purchasing_rap_variance` terverifikasi 2 org rollback (`0` `ERROR`, `0` residu), `purchasingAgent.test.ts` (6/6) + 14/14 suite Vitest + `tsc` + `vite build` lulus. |
| **A8–A12** | ⏳ BERIKUTNYA | — | Masuk ke **Fase A8** (Agen CS `08f`: CS internal `evidence_refs` + portal klien baca-saja + draft pesan keluar ber-RLS). |

---

## Keputusan Mandiri yang Telah Diambil

1. **Isolasi Worktree A0–A12:** Workspace utama user tetap aman di `feat/rab-design-system`; seluruh A0–A12 berjalan di worktree bersih dari `origin/main`.
2. **Sinkronisasi 45 File `agent-core`:** `scripts/sync-agent-shared.mjs --check` kini mengawal `_shared/agent/`, `_shared/channel/`, `apps/web/vendor/agent-core/`, dan `agent-core/src/` (termasuk `hrAgent.ts` & `purchasingAgent.ts`).
3. **Pemisahan `voicePath` vs `photoPath` di `handleUpdate.ts` & Kolom DB:** Voice note lapangan tidak lagi menimpa kolom `photo_path` sehingga klaim `selesai` tetap terblokir bila foto bukti asli belum dikirim.
4. **Kepatuhan `verify_jwt: false` untuk Webhook & Dispatch Telegram:** Kedua fungsi Telegram tetap memakai guard rahasia internal (`X-Telegram-Bot-Api-Secret-Token` & `x-channel-dispatch-secret`) dan `verify_jwt: false`, sedangkan `planner-agent-run` (`v24 ACTIVE`) menjaga `verify_jwt: true`.
5. **Jurnal Immutable & Whitelist `reference_type` (`manual`):** `planner_agent_commit_finance_entry` menulis seluruh metadata dalam 1x `INSERT`, memvalidasi `reference_type`, dan menindaklanjuti seluruh temuan peninjau independen A5.
6. **Geofence Server-Side & Reuse Domain HRD (`hrdGovernance` + `hrdPayroll`):** Trigger `trg_a6_validate_attendance_geofence` menghitung jarak Haversine langsung di DB dan selalu menimpa klaim `is_offsite=false` dari klien.
7. **Domain Purchasing Terstruktur & Subquery View Variansi RAP:** View `planner_v_purchasing_rap_variance` (`security_invoker=true`) mengagregasi GRN dan Retur secara terpisah sebelum join ke PO untuk mencegah duplikasi perkalian baris saat multi-receipt/multi-return, dan `buildPurchaseOrderDraft` memetakan vendor baru ke `transfer_pihak_baru` agar selalu `draft` di L3.
8. **Biaya AI Uji Kumulatif Saat Ini:** **Rp 0** (batas peringatan: **Rp 100.000**; A0–A7 seluruhnya deterministik).

---

## Titik Lanjut Berikutnya
1. Push 1x `feat/agent-a7` → `origin/main` setelah dokumen penutup & check hijau.
2. Lanjut ke branch `feat/agent-a8` (**Fase A8 — Agen CS `08f`**).
