# LAPORAN-FASE — Pembangunan Tim Agen AI Otonom Froyek

Dokumen ini mencatat laporan 6 poin wajib untuk setiap fase (A0–A12).

---

## Fase A0 — Verifikasi Kondisi Dasar, Modul 08 & Rencana Induk

1. **Tujuan & Lingkup:**
   - Memverifikasi kondisi dasar Supabase `zzwqfmdyncxbolestkqp` dan repo `hanifrullyantp/monefyi` vs `froyek`, menambahkan Modul `08-agen-manajer-otonom` (`08a`–`08h`) ke ledger readiness, serta menyusun rencana induk A0–A12 (`docs/agent/PLAN-AGEN-FROYEK.md`).
2. **Perubahan & File Utama:**
   - `docs/readiness/modules/08-agen-manajer-otonom.md` (baru)
   - `docs/agent/PLAN-AGEN-FROYEK.md` (baru)
   - `data/readiness/froyek-readiness.json` + keluaran sinkronisasi `scripts/sync-readiness.mjs` (`apps/web`, `apps/landing`, `docs/readiness/READINESS-SUMMARY.md`, SVG).
3. **Verifikasi Nyata:**
   - SQL produksi: 34 org, 23 proyek, 57 work items, 773 RAP, 768 realisasi, 335 labor slots, 72 absensi, 1.721 jurnal, 56 piutang, 75 reversible, 761 notif, 10 `ai_usage_logs`, 22 tabel agen (`0` baris), `planner_agent_reports` (`775` baris, 1 isi statis).
   - Edge Functions: `73/73 ACTIVE`, cron: 10 aktif (`planner-agent-morning` & `planner-channel-dispatch` tiap jam).
   - `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check`: `READINESS_SYNC_OK score=71/100 modules=8 relations=16 docs=34/34 critical=6`, Modul `08` = `25/100 BELUM_LAYAK`.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengisolasi pengerjaan A0–A12 ke worktree baru berbasis `origin/main` (`5ae3cabb`) dibanding bekerja langsung di branch lokal `feat/rab-design-system` agar rilis per fase ke `main` bersih dan aman dari konflik perubahan RAB lokal.
   - Menggunakan 5 relasi terarah (`rel-05-08`, `rel-06-08`, `rel-08-05`, `rel-08-06`, `rel-07-08`) agar graf tetap terbaca bersih.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **25/100 (`BELUM_LAYAK`)**. Skor Ekosistem: **71/100**.
   - Biaya AI uji fase A0: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Commit A0 di `feat/agent-a0` (`25249398`) tidak di-push ke `main` (digabung bersama rilis kode terverifikasi A1 untuk menghemat kuota Vercel).

---

## Fase A1 — Perbaikan Fondasi, Keselamatan Runtime, 14 Tool Progres & Penghentian Cron Statis

1. **Tujuan & Lingkup:**
   - Menyatukan `runtime.ts` di seluruh layer, menegakkan daftar aksi tidak-pernah-otonom + plafon tunggal/harian di `L0`–`L3`, memperbaiki 4 bug `planner-agent-run`, mendaftarkan `prepare/commit_progress_update`, menghentikan laporan pagi statis 775 baris, dan menyiapkan RLS minimum 6 tabel presentasi.
2. **Perubahan & File Utama:**
   - `agent-core/src/{runtime,prepare,registry}.ts`, `scripts/sync-agent-shared.mjs`, `apps/web/vendor/agent-core/`, `my-supabase-project/supabase/functions/_shared/agent/runtime.ts`, `agent-core/{functions,mcp}.json`, `docs/agent/AGENT_MANUAL.md`.
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts`.
   - `my-supabase-project/supabase/migrations/20261206170000_*` + `20261206170500_*` (+ `rollbacks/`).
   - `apps/web/src/lib/agentRuntime.test.ts`, `docs/finance/CHANGELOG.md`, `docs/readiness/modules/08-agen-manajer-otonom.md`, `data/readiness/froyek-readiness.json`.
3. **Verifikasi Nyata:**
   - Migrasi SQL produksi `a1_agent_reports_legacy_flag_and_stop_static_cron`: `total_reports=775`, `legacy_reports=775`, `dispatch_return=0`, `morning_cron_active=false`.
   - Migrasi RLS 6 tabel presentasi `a1_rls_presentation_tables`: `rowsecurity=true` & `policy_count=1` pada keenam tabel, `get_advisors(security)` = `0` `ERROR`.
   - Deploy `planner-agent-run`: `v19 ACTIVE` di `zzwqfmdyncxbolestkqp`.
   - Audit Subagen Peninjau Independen: `0 CRITICAL`, `0 HIGH` (`PASS` + temuan `MEDIUM` pada pemeriksaan terpisah `action_key`/`intent` langsung diperbaiki & diuji).
   - `sync-agent-shared.mjs --check`, `docs-gate-check.mjs`, Vitest suite (`agentRuntime`, `agentTools`, `agentEval`, `channel`, `financeAgentEval`, `companyProfile`, `flowEngine`, `readinessLedger`), `tsc --noEmit`, `vite build`, dan `sync-readiness.mjs --check` semuanya lulus pada kondisi kode final.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengelola sinkronisasi 3 salinan (`agent-core/src`, `apps/web/vendor/agent-core`, `_shared/agent`) via `sync-agent-shared.mjs` daripada mengandalkan edit manual yang rawan drift di Vite alias `@agent-core`.
   - Memakai pola idempoten `IF NOT EXISTS (SELECT 1 FROM pg_policies ...)` + policy eksklusif `service_role` tanpa `FORCE ROW LEVEL SECURITY` sehingga `anon`/`authenticated` tertutup oleh RLS sedangkan `postgres`/`pg.Pool` server aplikasi presentasi tetap berjalan mulus tanpa gangguan.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **25 → 42 / 100 (`BELUM_LAYAK`)**. Skor Ekosistem: **71 → 73 / 100**.
   - Biaya AI uji fase A1: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Seluruh item A1 (`08-R1`) tuntas. Langsung masuk Fase A2 (`AgentSpec` + loop SOP nyata + blackboard DB).

---

## Fase A2 — Kernel Agen (`AgentSpec`), Loop SOP, Router Bertingkat & Blackboard DB

1. **Tujuan & Lingkup:**
   - Membangun arsitektur 6 agen (`AgentSpec`), state machine executor (`runSopLoop`) dengan validasi argumen & telemetri, router 3 tier (`routeTiered`), 4 tabel blackboard ber-RLS + trigger DB + lock klaim atomik, serta menghubungkan `planner-agent-run`.
2. **Perubahan & File Utama:**
   - `agent-core/src/agentSpec.ts`, `agent-core/src/loop.ts`, `agent-core/src/registry.ts` (cs read), `scripts/sync-agent-shared.mjs` (14 file parity).
   - `my-supabase-project/supabase/migrations/20261206180000_a2_agent_blackboard_and_triggers.sql` (+ rollback `rollbacks/20261206180000_*`).
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts` & `_shared/agent/{agentSpec,loop,registry}.ts`.
   - `apps/web/src/lib/agentKernel.test.ts`, `docs/finance/CHANGELOG.md`, `docs/readiness/modules/08-agen-manajer-otonom.md`, `data/readiness/froyek-readiness.json`.
3. **Verifikasi Nyata:**
   - SQL produksi (`BEGIN...ROLLBACK` 0 efek samping): `rowsecurity=true` pada 4 tabel blackboard; `UNIQUE(org_id, idempotency_key)` menolak duplikat; `planner_agent_claim_next_task` mengklaim atomik dengan `FOR UPDATE SKIP LOCKED`; CHECK hub-and-spoke menolak pesan antar-spesialis langsung; trigger `trg_a2_emit_work_item_event` lulus `TRIGGER_WORK_ITEM_UPDATE_VERIFIED`.
   - Deploy `planner-agent-run` v20 `ACTIVE`.
   - `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, `docs-gate-check.mjs`, Vitest (`agentKernel.test.ts` + 8 suite A1), `tsc --noEmit`, dan `vite build` lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memakai `to_jsonb(NEW)` di `planner_emit_agent_event()` agar satu fungsi trigger bekerja seragam di `planner_cost_realizations` & `planner_work_items` (yang hanya punya `project_id`) maupun `planner_attendance_records` (yang punya `org_id`).
   - Memblokir akses `anon` di dalam tubuh RPC (`IF COALESCE(auth.role(), '') = 'anon' THEN RAISE EXCEPTION`) selain CHECK hub-and-spoke di level tabel.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **42 → 50 / 100 (`BELUM_LAYAK`)**. Skor Ekosistem: **73 / 100 (raw 73 → 79)** *(mengikuti output `sync-readiness.mjs`)*.
   - Biaya AI uji fase A2: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Lanjut langsung ke **Fase A3** (`08-R2`): profil perusahaan 20% + auto-infer + blokir prasyarat SOP.

---

## Fase A3 — Profil Perusahaan 20%, Auto-Infer, Versi Ber-RLS & Blokir Prasyarat SOP

1. **Tujuan & Lingkup:**
   - Menyediakan mekanisme inferensi profil awal 20% dari data nyata organisasi, dialog tanya maksimal 1 hal per giliran, penyimpanan versi profil ber-RLS atomik dengan optimistic locking, serta pemblokiran eksekusi SOP di kernel maupun Edge Function bila prasyarat profil belum lengkap.
2. **Perubahan & File Utama:**
   - `agent-core/src/profileCore.ts` (baru), `agent-core/src/profile.ts`, `agent-core/src/profileWizard.ts`, `agent-core/src/profileBootstrap.ts` (baru), `agent-core/src/loop.ts`, `scripts/sync-agent-shared.mjs` (25 file sync).
   - `my-supabase-project/supabase/migrations/20261206183000_a3_company_profile_rpc.sql` (+ rollback `rollbacks/20261206183000_*`).
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts` (deployed `v22 ACTIVE`).
   - `apps/web/src/services/companyProfileService.ts` (baru) & `apps/web/src/lib/companyProfile.test.ts` (4 skenario A3 baru, total 11 tes di file ini).
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: RPC `planner_company_profile_upsert` terpasang dan terverifikasi (`v1 -> v2`, 2 snapshot versi di `planner_company_profile_versions`, sinkronisasi `ambang_konfirmasi_rupiah=3000000` ke `planner_company_policies`, menolak versi usang `versi_profil_usang` & override `keselamatan_platform`, `0` baris residual di produksi).
   - Deploy `planner-agent-run` **v22 `ACTIVE`** dengan gerbang prasyarat profil sebelum konsumsi kuota/insert run.
   - `sync-agent-shared.mjs --check` (`25` file), `sync-readiness.mjs --check`, `docs-gate-check.mjs`, Vitest suite (`companyProfile.test.ts` 11/11 + seluruh suite lainnya), `tsc --noEmit`, & `vite build` lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memecah `profileCore.ts` (murni tanpa top-level await import) daripada memodifikasi `semanticSearch.ts` agar Edge Function `planner-agent-run` bersih di Deno runtime dan seluruh caller UI `@agent-core/profile` tetap kompatibel.
   - Menempatkan pertanyaan operasional lapangan (`jam_tanya_progres`, `batas_balasan_menit`, `project_leads`) di `BOOTSTRAP_QUESTION_BANK` daripada menambah `WIZARD_QUESTIONS` agar batas 12–15 pertanyaan wizard onboarding tidak berubah.
   - Memakai agregat `planner_cost_realizations.total_amount` via filter `project_id` milik `org_id` di `companyProfileService.ts` karena tabel realisasi tidak menyimpan kolom `org_id` langsung.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **50 → 55 / 100 (`BELUM_LAYAK`)** (menutup blocker KRITIS `08-R2`, tinggal 1 KRITIS `08-R3`).
   - Biaya AI uji fase A3: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Seluruh item A3 (`08-R2`) tuntas. Lanjut ke **Fase A4** (`08b` Agen Proyek / Produksi & Loop Lapangan Telegram).

---

## Fase A4 — Agen Proyek / Produksi (`08b`) & Loop Lapangan Telegram

1. **Tujuan & Lingkup:**
   - Melengkapi loop aktif proyek lapangan via Telegram: penegakan jam tenang & kuota proaktif harian (`planner_org_proactive_budgets`), outbox multi-kanal aman (WhatsApp resmi hanya stub/antrean), konfirmasi suara terpisah dari bukti foto, penerimaan foto papan tulis ber-confidence dengan blokir keras CCTV, serta katalog 5 aturan anomali lapangan berbukti (`evidence_refs`).
2. **Perubahan & File Utama:**
   - `agent-core/src/{channelOutbox,whiteboardIntake,fieldAnomalies}.ts` (baru), `agent-core/src/fieldProgress.ts`, `scripts/sync-agent-shared.mjs` (37 file sync).
   - `my-supabase-project/supabase/migrations/20261206190000_a4_channel_outbox_and_field_anomalies.sql` (+ rollback `rollbacks/20261206190000_*`).
   - `my-supabase-project/supabase/functions/_shared/channel/{dispatchDue,handleUpdate}.ts` → `tg-dispatch` v17 & `tg-webhook` v17 `ACTIVE` (`verify_jwt: false`).
   - `apps/web/src/lib/fieldProjectAgent.test.ts` (baru: simulasi 7 hari × 1 proyek × 3 pekerja, papan tulis vs CCTV, & 5 aturan anomali).
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: `planner_channel_outbox` & `planner_field_anomalies` aktif ber-RLS (`rowsecurity=true`), kolom `planner_channel_questions.voice_path` ada, constraint `evidence_refs` kosong ditolak (`23514`), `UNIQUE(org_id, idempotency_key)` menolak duplikat (`23505`), `0` baris residual, dan `get_advisors(security)` = `0` `ERROR`.
   - Deploy `tg-dispatch` v17 & `tg-webhook` v17 `ACTIVE`.
   - `sync-agent-shared.mjs --check` (`37` file), `sync-readiness.mjs --check`, `docs-gate-check.mjs`, Vitest suite (`fieldProjectAgent.test.ts` + `channel.test.ts` + 8 suite lainnya), `tsc --noEmit`, & `vite build` lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memperbaiki bug pemisahan `voicePath` vs `photoPath` dengan menambah kolom `voice_path` pada `planner_channel_questions` alih-alih menulis path suara ke `photo_path` (mencegah klaim selesai tanpa foto bukti lolos secara tidak sengaja).
   - Memakai tabel `planner_channel_outbox` + stub provider untuk `whatsapp_cloud` dan `in_app_push` ketimbang integrasi WhatsApp tidak resmi (mematuhi Aturan Besi #10).
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **55 → 60 / 100 (`BELUM_LAYAK`)**.
   - Biaya AI uji fase A4: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Sub-bagian `08b` selesai terverifikasi. Lanjut langsung ke **Fase A5** (`08c` Agen Keuangan 13 intent, piutang per pihak, kas 13 minggu + **Peninjau Independen**).

---

## Fase A5 — Agen Keuangan (`08c`) + Peninjau Independen Keselamatan Keuangan

1. **Tujuan & Lingkup:**
   - Menghubungkan seluruh 13 intent keuangan `financeEntryEngine.ts` ke loop kontrol agen dengan jaminan idempotensi, keseimbangan `debit === kredit > 0`, agregasi hutang/piutang per pihak & per proyek, draf penagihan proaktif selalu `L1 draft`, rekonsiliasi kas harian + deteksi duplikasi, proyeksi kas 13 minggu, serta draf gaji tukang mingguan/bulanan.
2. **Perubahan & File Utama:**
   - `agent-core/src/financeEntryEngine.ts` (flag `isNewParty`/`isNewAccount`/`isFinalPayroll`, tolak `idempotency_konflik`, cek ulang balance sebelum commit) & `agent-core/src/financeAgent.ts` (baru: 6 kapabilitas Agen Keuangan).
   - `my-supabase-project/supabase/migrations/20261206193000_a5_finance_agent_party_debt_and_idempotency.sql` & `20261206194000_a5_finance_agent_safety_hardening.sql` (+ rollback `rollbacks/`).
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts` → **v24 `ACTIVE`** (`verify_jwt: true`, resolusi tool/intent, lookup kebijakan `sop.id`/`sop.intent`, agregasi `dailyUsedRupiah`).
   - `scripts/sync-agent-shared.mjs` (41 file sync) & `apps/web/src/lib/financeAgent.test.ts` (baru).
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: kolom `idempotency_key` + unique index `uq_planner_journal_entries_org_idempotency` aktif; RPC `planner_agent_commit_finance_entry` & `planner_get_party_debt` terpasang (`SECURITY INVOKER`); view `planner_v_party_debt_detail` (`security_invoker=true`) menampilkan 53 baris riil (total AP Rp 5.000.000, AR Rp 14.110.257); `get_advisors(security)` = `0` `ERROR` (`INFO:1, WARN:5`).
   - `A5 Independent Finance Safety Reviewer`: temuan awal (`1 HIGH` default `reference_type = 'agent_entry'` tidak masuk CHECK constraint, `3 MEDIUM` fallback saldo akhir bank saat kosong, `dailyUsedRupiah: 0` + lookup intent di edge function, & `GRANT SELECT` view / `created_by = auth.uid()`) seluruhnya diperbaiki pada migrasi `20261206194000`, `financeAgent.ts`, & `planner-agent-run` v24.
   - `sync-agent-shared.mjs --check` (`41` file) hijau; Vitest `11/11` file (`166/166` tes, termasuk `financeAgent.test.ts` + 52 skenario campuran & `financeAgentEval.test.ts` 218 kasus × 2 model kecil = 100%) lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Menormalisasi fallback `p_reference_type` ke `'manual'` dengan whitelist eksplisit daripada mengubah `planner_journal_entries_reference_type_check` menggunakan `DROP CONSTRAINT` (menjaga prinsip migrasi strictly additive).
   - Mempertahankan batas 8/8 tool pada spesialis `finance` di `registry.ts` alih-alih menambah tool baru ke-9 yang melanggar batas `assertRegistry()`.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **60 → 64 / 100 (`SIAP_TERBATAS`)**.
   - Biaya AI uji fase A5: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Sub-bagian `08c` selesai terverifikasi. Lanjut ke **Fase A6** (`08d` Agen SDM: geofence proyek server-side, anomali absensi, draft payroll & kontrol bon).

---

## Fase A6 — Agen SDM (`08d`)

1. **Tujuan & Lingkup:**
   - Membangun Agen SDM (`08d`) dengan geofence proyek yang divalidasi di sisi server (anti-spoof `is_offsite`), deteksi anomali absensi berbukti (`planner_hr_anomalies`, 9 kode anomali), penyusunan draft payroll dari absensi & kompensasi yang selalu tetap `'draft'` bahkan di `L3` (Aturan Besi #4) serta menolak estimasi (`perlu_data`), dan kontrol batas plafon kasbon pekerja.
2. **Perubahan & File Utama:**
   - `my-supabase-project/supabase/migrations/20261206200000_a6_hr_geofence_and_anomalies.sql` (+ rollback `rollbacks/20261206200000_*`).
   - `agent-core/src/hrAgent.ts` (komposisi deterministik atas `hrdGovernance.ts`, `hrdPayroll.ts`, `journal.ts`, & `runtime.ts`).
   - `scripts/sync-agent-shared.mjs` (43 file mirror) & `apps/web/src/lib/hrAgent.test.ts` (8 tes).
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: `planner_haversine_meters` (`0` pada titik sama, `111.19` m/0.001 lat), trigger `trg_a6_validate_attendance_geofence` aktif, `planner_hr_anomalies` ber-RLS (`rowsecurity=true`), transaksi uji rollback memverifikasi `inside=(inside,f,22.24)`, `offsite=(offsite,t,333.58)` (menimpa spoof `is_offsite=false`), `gps_low_accuracy`, & `offline_no_gps` dengan `0` baris residu (`attendance_count=72`, `configured_geofence_projects=0`), dan `get_advisors(security)` = `0` `ERROR`.
   - `sync-agent-shared.mjs --check` (`43` file), `13/13` suite Vitest (`96/96` tes termasuk `hrAgent.test.ts` 8/8), & `tsc --noEmit` lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Menggunakan ulang `evaluateAttendanceFraudSignals`, `filterHrdRecordsByRole`, `buildDailyProjectLaborAccruals`, `buildOfficeMonthlyPayrollAccrual`, dan `computeKasbonSettlement` dari `packages/domain/` alih-alih menduplikasi logika hitung gaji atau anti-kecurangan di `hrAgent.ts`.
   - Menempatkan validasi geofence di trigger `BEFORE INSERT OR UPDATE` PostgreSQL sehingga klien/aplikasi lama tetap aman tanpa menuntut refactor seluruh layanan absensi frontend sekaligus.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **64 → 68 / 100 (`SIAP_TERBATAS`)**.
   - Biaya AI uji fase A6: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Sub-bagian `08d` selesai terverifikasi. Lanjut langsung ke **Fase A7** (`08e` Agen Purchasing: domain baru PR, penawaran vendor, PO, penerimaan, & retur ber-RLS terhubung ke RAP, stok, & hutang).

---

## Fase A7 — Agen Purchasing (`08e`)

1. **Tujuan & Lingkup:**
   - Membangun domain Purchasing lengkap ber-RLS per org (`planner_purchase_requisitions`, `planner_vendor_quotes`, `planner_purchase_orders`, `planner_purchase_receipts`, `planner_purchase_returns`, dan view `planner_v_purchasing_rap_variance`) beserta engine deterministik `agent-core/src/purchasingAgent.ts` yang menghubungkan pengadaan ke plafon RAP, stok gudang, dan hutang vendor tanpa kebocoran lintas organisasi.
2. **Perubahan & File Utama:**
   - `my-supabase-project/supabase/migrations/20261206203000_a7_purchasing_domain.sql` (+ rollback `rollbacks/20261206203000_*`).
   - `agent-core/src/purchasingAgent.ts` (`evaluatePurchaseRequisitionAgainstRap`, `compareVendorQuotes`, `buildPurchaseOrderDraft`, `reconcileGoodsReceiptAndReturn`, `filterPurchasingRecordsByOrg`).
   - `scripts/sync-agent-shared.mjs` (45 file mirror) & `apps/web/src/lib/purchasingAgent.test.ts` (6 tes).
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: seluruh 5 tabel purchasing ber-RLS (`relrowsecurity=true`, `policy_count=3`), view `planner_v_purchasing_rap_variance` (`security_invoker=true`), `get_advisors(security)` = `0` `ERROR` (`0` temuan purchasing); uji transaksi rollback 2 org membuktikan alur PR→Quote→PO→GRN→Retur menghitung `orgA_total=7800000`, `rap=7500000`, `rec_val=7410000`, `ret_cred=390000`, `net=7020000`, `var=-480000` secara persis dengan `0` baris tersisa pasca-rollback.
   - `sync-agent-shared.mjs --check` (`45` file), `14/14` suite Vitest (termasuk `purchasingAgent.test.ts` 6/6), `tsc --noEmit` (exit 0), dan `npm run build` (`3672` modul, `dist/index.html 11,843.70 kB`) seluruhnya lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengagregasi penerimaan (GRN) dan retur pada subquery terpisah di `planner_v_purchasing_rap_variance` alih-alih join langsung agar jumlah penerimaan & retur tidak saling mengalikan baris saat ada beberapa GRN dan retur per satu PO.
   - Mengarahkan PO ke vendor baru/belum terlink ke `actionKey: 'transfer_pihak_baru'` pada `decideActionStatus` agar Aturan Besi #4 mengunci `'draft'` hingga level `L3`.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **68 → 72 / 100 (`SIAP_TERBATAS`)**.
   - Biaya AI uji fase A7: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Sub-bagian `08e` selesai terverifikasi. Lanjut langsung ke **Fase A8** (`08f` Agen CS: CS internal wajib `evidence_refs`, portal klien baca-saja, tiket komplain & lead Estimator, serta pesan keluar klien selalu `draft`).

---

## Fase A8 — Agen CS (`08f`)

1. **Tujuan & Lingkup:**
   - Membangun Agen CS internal (`answerInternalStatusQuestion` ber-`evidence_refs` lintas 6 domain dengan pemblokiran lintas-org), portal klien baca-saja terproteksi token (`planner_client_portal_tokens` & `buildReadOnlyClientPortalSnapshot`), tiket komplain & lead Estimator (`planner_cs_tickets` & `triageClientTicketAndEstimatorLead`), serta antrean draft pesan keluar klien (`planner_cs_outbound_drafts` & `draftClientOutboundMessage` selalu `'draft'` dan memblokir kanal tidak resmi).
2. **Perubahan & File Utama:**
   - `my-supabase-project/supabase/migrations/20261206210000_a8_cs_client_portal_and_tickets.sql` (+ rollback `rollbacks/20261206210000_*`).
   - `agent-core/src/csAgent.ts`, `scripts/sync-agent-shared.mjs` (47 file mirror), & `apps/web/src/lib/csAgent.test.ts`.
3. **Verifikasi Nyata:**
   - SQL produksi `zzwqfmdyncxbolestkqp`: seluruh 3 tabel CS ber-RLS (`relrowsecurity=true`, `policy_count=3`), `get_advisors(security)` = `0` `ERROR` (`0` temuan CS), dan uji transaksi rollback 2 org membuktikan insert token, tiket, serta draft berjalan persis dengan `0` sisa baris (`token_cnt=0`, `ticket_cnt=0`, `draft_cnt=0`).
   - `sync-agent-shared.mjs --check` (`47` file), `15/15` suite Vitest (`107/107` tes, termasuk **30 pertanyaan status Indonesia** lintas 6 domain, `perlu_data` saat kosong, isolasi `Org A`/`Org B`, redaksi portal baca-saja, kunci `'draft'` hingga `L3`, penolakan `whatsapp_unofficial`, & triase SLA), `tsc --noEmit` (exit 0), dan `npm run build` (`3672` modul, `dist/index.html 11,850.34 kB`) seluruhnya lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengunci seluruh pesan keluar klien (`status_update`, `complaint_reply`, `lead_followup`, `kirim_harga_klien`, `kirim_penawaran_klien`) tetap `'draft'` hingga `L3` sesuai persyaratan CS A8, daripada membiarkan pesan non-harga otomatis terkirim ke klien pada otonomi tinggi.
   - Menggunakan batas kata eksak (`\bpekerja\b`, `\bar\b`, `\bap\b`) pada klasifikasi pertanyaan Bahasa Indonesia agar kata umum seperti `"pekerjaan"` atau `"daftar"` tidak salah rute domain.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **72 → Raw 76 / Efektif 74 / 100 (`SIAP_TERBATAS`)** *(terkena batas cap KRITIS `74` oleh `08-R3` yang kini menyisakan `A9–A10`)*.
   - Biaya AI uji fase A8: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Sub-bagian `08f` selesai terverifikasi. Lanjut langsung ke **Fase A9** (`08g` Agen Manajer: baca blackboard, deteksi konflik antar-spesialis, antrean pemilik `<= ±5/hari`, brief pagi & mingguan bukti-terikat pengganti placeholder lama, memori koreksi, beserta **Peninjau Independen Wajib**).

---

## Fase A9 — Agen Manajer (`08g`) + Peninjau Independen Wajib

1. **Tujuan & Lingkup:**
   - Membangun Agen Manajer puncak (`agent-core/src/managerAgent.ts`): membaca & mendepublikasi blackboard lintas 5 spesialis, mendeteksi 4 konflik lintas-spesialis ber-`evidence_refs`, memadatkan antrean keputusan pemilik `<= 5` item/hari beserta akumulasi `dailyCapRupiah` & memori koreksi penolakan, serta menghasilkan brief pagi & mingguan 100% terikat bukti pengganti laporan placeholder statis lama.
2. **Perubahan & File Utama:**
   - `agent-core/src/managerAgent.ts`, perbaikan `agent-core/src/runtime.ts:resolveToolRiskAndAmount` untuk 13 aksi larangan, `scripts/sync-agent-shared.mjs` (49 file mirror), & `apps/web/src/lib/managerAgent.test.ts` (simulasi 14 hari + uji adversarial).
   - `my-supabase-project/supabase/migrations/20261206213000_a9_manager_briefs_and_correction_memory.sql`, `20261206213500_a9_brief_upsert_conflict_target.sql`, & `20261206214500_a9_manager_safety_hardening.sql` (+ rollback `rollbacks/`).
3. **Verifikasi Nyata:**
   - Audit awal `A9 Independent Manager Safety & Evidence Reviewer` menemukan 1 `CRITICAL` (missing GRANT/RLS INSERT/UPDATE `planner_agent_reports`), 3 `HIGH` (bentrok tanggal `daily_brief` vs `weekly_brief`, celah bypass `auditBriefEvidenceIntegrity`, & normalisasi `matchCorrectionMemory`), dan 3 `MEDIUM`; seluruhnya ditutup pada `20261206214500`, `managerAgent.ts`, & `runtime.ts`, lalu re-audit menyatakan **`PASS` (`0 CRITICAL, 0 HIGH, 0 MEDIUM`)**.
   - SQL produksi `zzwqfmdyncxbolestkqp`: `planner_valid_evidence_refs` (`[null]`/`["   "]` -> `false`), `planner_manager_weekly_briefs` ber-RLS (`weekly_policies=3`), `planner_agent_reports` (`auth_can_insert_reports=true`, `auth_can_update_reports=true`), transaksi rollback memverifikasi `rej_null=t, rej_blank=t, daily_coexists=t, weekly_coexists=t`, `775` baris legacy tetap utuh (`new_brief_cnt=0`, `weekly_cnt=0`), & `get_advisors(security)` = `0` `ERROR`.
   - `sync-agent-shared.mjs --check` (`49` file) & `16/16` suite Vitest (`112/112` tes, termasuk simulasi 14 hari + 2 brief mingguan unik berbukti 0 angka orphan) lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Menempatkan `weekly_brief` pada tabel baru ber-RLS `planner_manager_weekly_briefs` agar constraint existing `UNIQUE (org_id, report_date)` pada `planner_agent_reports` tetap utuh tanpa `DROP CONSTRAINT`, sementara brief harian & mingguan di hari ke-7/ke-14 tidak saling menimpa.
   - Menggunakan kebijakan `AS RESTRICTIVE` pada `planner_agent_correction_memory` untuk mengunci `created_by = auth.uid()` tanpa menyentuh policy lama (`strictly additive`).
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **Raw 76 → Raw 80 / Efektif Jujur 74 / 100 (`SIAP_TERBATAS`)** *(terkena cap KRITIS `74` oleh `08-R3` yang kini tinggal Fase A10 Dashboard Kantor Agen 3D/2D)*.
   - Biaya AI uji fase A9: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Agen Manajer (`08g` bagian orkestrasi/brief) selesai diaudit. Lanjut langsung ke **Fase A10** (Halaman "Kantor Agen" 3D atom/futuristik + fallback 2D, mobile 375px, 100% data riil SQL, kill switch & urungkan, beserta E2E Playwright).

---

## Fase A10 — Dashboard Kantor Agen 3D/2D Data Riil (`08g`)

1. **Tujuan & Lingkup:**
   - Membangun antarmuka visual terpadu `/app/kantor-agen` (`AgentOfficePage.tsx`, `AgentOfficeAtomCanvas.tsx`, `agentOfficeService.ts`) berpola hub-and-spoke (GM di inti + 5 spesialis termasuk tab baru `cs`), menampilkan 100% angka riil SQL tanpa fallback/placeholder, saklar kill switch 1-ketuk, antrean pemilik `<=5` terhubung memori koreksi, serta panel undo terpisah (`planner_reversible_actions`).
2. **Perubahan & File Utama:**
   - `apps/web/src/services/agentOfficeService.ts`, `apps/web/src/components/agent/AgentOfficeAtomCanvas.tsx`, `apps/web/src/pages/AgentOfficePage.tsx`, & `apps/web/src/lib/agentOffice.test.ts`.
   - Integrasi: `apps/web/src/components/AppShell.tsx` (`/app/kantor-agen`), `apps/web/src/services/managerAgentService.ts` (+ divisi `'cs'` `Bu Laras`), `apps/web/src/services/managerAgentService.test.ts`, `apps/web/src/components/agent/ManagerWorkspaceModal.tsx` (tab `CS` + pintasan Kantor Agen), & `apps/web/src/components/dashboard/AgentHomePanel.tsx` (filter `.neq('report_kind', 'legacy_placeholder')`, badge `cs`, & pintasan Kantor Agen).
3. **Verifikasi Nyata:**
   - Kompatibilitas ES2020: `0` pemakaian `.replaceAll(` pada modul Kantor Agen; `18/18` suite Vitest (`223/223` tes, termasuk `agentOffice.test.ts` 8 tes + `renderToStaticMarkup` fallback 2D 6 node, `managerAgentService.test.ts` 17/17, `g10UnifiedAgentParity.test.ts` 9/9) lulus; `npx tsc --noEmit` (`0` error) & `npm run build` (`vite-plugin-singlefile`) lulus.
   - Uji browser live (`1280x800` & `375x812`) via `chrome-devtools` gagal terhubung karena timeout persetujuan remote debugging (`context deadline exceeded` pada `list_pages`) dan biner Playwright tidak terpasang lokal; temuan ini dicatat jujur sebagai item sisa `08-R5` (`SEDANG`).
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memakai ulang `undoService.ts` (`listRecentUndoable`, `undoReversibleAction`, `actionTypeLabel`) dan menjaga `ACTION_DIVISION` tetap 18 kunci di `managerAgentService.ts` daripada menduplikasi logika undo atau memecah kontrak tes paritas G10.
   - Menyediakan mode 2D SVG otomatis + toggle manual pada `AgentOfficeAtomCanvas.tsx` agar kanvas tetap berfungsi deterministik di perangkat non-WebGL / mobile / SSR.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **Efektif 74 → 84 / 100 (`SIAP_PAKAI`)** *(blocker KRITIS `08-R3` ditutup; tersisa `08-R4` `TINGGI` untuk A11–A12 dan `08-R5` `SEDANG` untuk verifikasi browser Playwright/Chrome live terautentikasi)*.
   - Biaya AI uji fase A10: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Lanjut langsung ke **Fase A11** (`08h`: gerbang eval CI pemblokir merge + tangga otonomi per intent `L0–L2` + **Peninjau Independen Wajib**).

---

## Fase A11 — Gerbang Eval CI, Mode Bayangan, Tangga Otonomi & Hardening Keamanan (`08h`)
1. **Yang Dibangun:**
   - Engine deterministik `agent-core/src/autonomyEvalEngine.ts` + hardening `agent-core/src/runtime.ts` (`canonicalizeActionKey`, `EXTRA_HIGH_RISK_LOCKED_ACTIONS`, `isNeverAutonomousAction` terpadu di 51 file via `scripts/sync-agent-shared.mjs`).
   - Edge Function `planner-agent-run` (`v26 ACTIVE`, `verify_jwt: true`) dengan penentuan `amount_band` (`small`/`medium`/`large`) sebelum lookup `planner_autonomy_policies`, pencocokan intent kanonikal, dan penguncian aksi `large`/terlarang pada maksimal `L1`.
   - 5 migrasi aditif & rollback manual (`20261206220500`, `221000`, `222000`, `222500`, `223000`): `planner_autonomy_promotion_logs` append-only ber-RLS + trigger baris & statement-level (`trg_a11_reject_promotion_log_stmt`) + `trg_a11_guard_promotion_log_insert`, RPC `planner_agent_evaluate_autonomy_transition`, trigger auto-demote dari insiden & shadow `critical`, `planner_guard_non_owner_autonomy_demote` anti-pindah `org_id`, `planner_canonical_intent` paritas penuh JS `\s`/Unicode, serta `planner_is_locked_autonomy_intent`.
   - Workflow CI `.github/workflows/agent-eval.yml` (`fetch-depth: 0`, cakupan path lengkap, 26 suite Vitest `--testTimeout=15000`) & perluasan `apps/web/src/lib/autonomyEval.test.ts`.
2. **Verifikasi Nyata:**
   - SQL produksi (`zzwqfmdyncxbolestkqp`): `A11_HARDENING_SQL_PASS` dalam transaksi `ROLLBACK`, `0` baris residu (`promo_logs=0, shadow_evals=0, policies=0, incidents=0`), & `get_advisors(security)` `0 ERROR` + `0` temuan A11.
   - Lokal: `26/26` suite Vitest (`271/271` tes, `--testTimeout=15000`) dan `npx tsc --noEmit` (`0` error) lulus pasca-hardening.
   - Peninjau Independen A11 (`471dd9d0-...` & `62515cb0-...`): re-audit selesai dengan keputusan **`PASS`** (`0 CRITICAL, 0 HIGH, 0 MEDIUM, 0 LOW` — seluruh temuan awal & 3 temuan lanjutan ditutup tuntas oleh `20261206223000_a11_org_id_lock_and_canonical_parity.sql`).
3. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memakai trigger statement-level `BEFORE UPDATE OR DELETE FOR EACH STATEMENT` pada `planner_autonomy_promotion_logs` karena pada tabel ber-RLS tanpa policy UPDATE/DELETE, trigger `FOR EACH ROW` tidak terpanggil ketika 0 baris lolos filter RLS.
   - Menggunakan perbandingan integer exact `agreedCount * 100 >= sampleCount * 98` + `floor4` alih-alih `Math.round` agar rasio `294/301` (`97.67%`) tidak membulat palsu menjadi lulus 98%.
4. **Skor & Biaya AI:**
   - Skor Modul `08`: **84 → 88 / 100 (`SIAP_PAKAI`)** *(ruang lingkup `08-R4` dipersempit menjadi Fase A12 saja; `08-R5` `SEDANG` tetap terbuka)*.
   - Biaya AI uji fase A11: **Rp 0** (kumulatif: **Rp 0**).
5. **Sisa & Langkah Lanjut:**
   - Rilis 1x `feat/agent-a11` ke `origin/main` setelah build hijau, lalu checkout `feat/agent-a12` untuk **Fase A12 (Kit Pilot, KPI & Evaluasi Bayangan Read-Only + `LAPORAN-AKHIR-AGEN.md`)**.

---

## Fase A12 — Kit Persiapan Pilot, Mesin 6 KPI & Evaluasi Bayangan Read-Only (`08h`)
1. **Yang Dibangun:**
   - Engine deterministik `agent-core/src/pilotMeasurement.ts` (disinkronkan ke 53 file via `scripts/sync-agent-shared.mjs`): `computePilotKpiSnapshot` (6 KPI pilot tanpa fallback angka/`NaN`), `evaluatePilotGoNoGo` (`go` / `no_go` / `perlu_data_pilot`), dan `rankPilotCandidateOrgs`.
   - Suite uji `apps/web/src/lib/pilotMeasurement.test.ts` (5/5 lulus, termasuk evaluasi bayangan snapshot produksi teranonimisasi) yang ditambahkan ke `.github/workflows/agent-eval.yml` (27 suite Vitest CI).
   - Kit operasional `docs/agent/PILOT-KIT-A12.md` dan laporan program komprehensif `docs/agent/LAPORAN-AKHIR-AGEN.md`.
2. **Verifikasi Nyata:**
   - Evaluasi bayangan read-only (`SELECT` only) pada `zzwqfmdyncxbolestkqp` (`41` org, `22` proyek non-deleted, `57` work items, `773` RAP, `768` realisasi, `72` absensi, `1.721` jurnal, `52` piutang lewat jatuh tempo, `11` work items progres > 0% tanpa lampiran, `0` agent runs/insiden, `ai_usage_logs=10` / `$0`); `evaluatePilotGoNoGo` mengembalikan `perlu_data_pilot` (0 hari pilot hidup) dan `rankPilotCandidateOrgs` menempatkan `org-072144fe` pada `80/100` (`siap_kandidat`).
   - `sync-agent-shared.mjs --check` (53 file), `sync-readiness.mjs --check`, `docs-gate-check.mjs`, `27/27` suite Vitest (`--testTimeout=15000`), `npx tsc --noEmit`, dan `vite build` lulus.
3. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Menahan aktivasi pilot pada organisasi nyata hingga pemilik memilih 1–3 org ramah dan memverifikasi prasyarat onboarding (profil 20%, `tg-link`, geofence, & uji kill switch).
   - Menjaga skor Modul `08` jujur di **89 / 100 (`SIAP_PAKAI`)** dan mempertahankan `08-R4`/`08-R5` tetap terbuka sampai telemetri pilot 14+ hari dan tangkapan layar browser live tersedia.
4. **Skor & Biaya AI:**
   - Skor Modul `08`: **88 → 89 / 100 (`SIAP_PAKAI`)** *(tanpa penggelembungan ke 90+ sebelum pilot hidup)*.
   - Biaya AI uji fase A12: **Rp 0** (kumulatif A0–A12: **Rp 0**).
5. **Sisa & Langkah Lanjut:**
   - Menunggu pemilik memilih 1–3 org pilot ramah untuk mulai **Pilot L1 (2–4 minggu)** sesuai `docs/agent/PILOT-KIT-A12.md` dan opsional menutup `08-R5` pada Chromium live.
