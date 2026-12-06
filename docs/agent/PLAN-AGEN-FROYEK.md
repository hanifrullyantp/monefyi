# PLAN-AGEN-FROYEK — Rencana Induk Pembangunan Tim Agen AI Otonom (Fase A0–A12)

**Tanggal:** 2026-12-06  
**Branch Baseline:** `feat/agent-a0` (dari `origin/main` `5ae3cabb` pada repo aktif `hanifrullyantp/monefyi`)  
**Modul Ledger:** `08-agen-manajer-otonom` (`08a`–`08h`)

---

## 1. Tujuan & Definisi Selesai (Perspektif Pemilik One-Man Company)

Membangun tim agen AI tetap di dalam Froyek (**1 Manajer + 5 Spesialis: Proyek, Keuangan, SDM, Purchasing, CS**) yang aktif memulai pekerjaan dari event DB maupun jadwal cron, berkoordinasi dengan manusia di lapangan melalui kanal Telegram (dengan adapter siap untuk WhatsApp/push), menjaga kejujuran data berbasis bukti (`evidence_refs`), serta memadatkan perhatian pemilik ke maksimal **±5 keputusan berprioritas per hari** dengan sekali ketuk dan tombol kill switch instan.

---

## 2. Verifikasi Kondisi Dasar (A0) & Selisih Nyata

| Komponen | Klaim Kondisi Dasar | Hasil Verifikasi Nyata (2026-12-06) | Selisih / Temuan Penting |
|---|---|---|---|
| **Repo Kerja** | `hanifrullyantp/monefyi` aktif vs `froyek` tertinggal 23 Nov | `origin/main` = `5ae3cabb` (6 Des); `froyek/main` = `fff134a0` (23 Nov) | Workspace lokal awal berada di `feat/rab-design-system` (`234b58d5`); A0 diisolasi ke worktree `feat/agent-a0` dari `origin/main`. |
| **Tabel Data Riil** | 34 org, 23 proyek, 57 work items, 773 RAP, 768 realisasi, 335 labor slots, 72 absensi, 1.721 jurnal, 56 piutang, 75 reversible, 761 notif | **Cocok 100%** (verifikasi SQL `COUNT(*)`) | `ai_usage_logs` berisi `10` baris. |
| **Tabel Agen** | 22 tabel agen ada & kosong (`0` baris) | **Cocok 100%** (seluruh 22 tabel `0` baris) | Siap diisi oleh run A2–A12 tanpa migrasi ulang skema dasar. |
| **Laporan Pagi** | `planner_agent_reports`: 775 baris, 1 isi statis | **Cocok 100%** (`775` baris, 1 isi: `"Laporan pagi: antrean persetujuan dan proyek aktif."`, `2026-11-05`–`12-06`) | Ditulis per jam oleh `planner_agent_dispatch_morning(now())` via cron `planner-agent-morning`. |
| **Edge Functions & Cron** | 73 Edge Functions aktif; 14 fungsi agen; cron morning & dispatch tiap jam | **Cocok 100%** (73/73 `ACTIVE`; 10 cron aktif) | `planner-agent-run` v17, `planner-ai-proxy` v11, `tg-*` v16 aktif; kode `planner-agent-run/index.ts` punya **4 bug** (duplikat cek POST, `const userId` ganda, `org?.timezone` tidak di-select, scope `catch`). |
| **Registry & SOP** | 12 tool + `prepare_progress_update` belum terdaftar; 10 SOP proyek/keuangan | **Cocok 100%** (`functions.json`/`mcp.json`/`registry.ts` = 12 tool; 10 YAML) | `assertRegistry()` membatasi max **8 tool** per `(specialist, role)`; `routeRequest()` belum mencakup `minta_update_progres_lapangan` (baru 9/10 SOP). |
| **Runtime Keselamatan** | Aturan L1 default & batas nominal berlaku di semua level | **Divergensi ditemukan** | `agent-core/src/runtime.ts:115` (`L3 -> 'executed'`, abaikan plafon & daftar terlarang) berbeda dengan `_shared/agent/runtime.ts:110` (`L3 -> 'draft'`). |
| **Advisors & Kunci** | 6 tabel tanpa RLS; kunci Supabase pernah ter-hardcode | 1 `ERROR` (`rls_disabled_in_public` pada `attendees`, `questions`, `rt_events`, `scores`, `sessions`, `stage_state`); 20 file di `origin/main` memuat JWT legacy `eyJ...` | 0 file memuat `sb_secret_` atau `sbp_` panjang nyata; 20 file JWT legacy akan ditangani sejalan `07-R2`. |
| **Ledger Readiness** | 76/100 `BETA_TERKENDALI`, 3 blocker `KRITIS`, modul 01–07 | **Cocok 100%** (`03-R1`, `03-R4`, `07-R2`) | Diperbarui di A0 menjadi `8` modul (`08-agen-manajer-otonom`) & `16` relasi. |

---

## 3. Arsitektur Target (Ringkas 6 Lapisan)

1. **Lapisan 1 — Manajer (1 Orkestrator):** Membaca seluruh blackboard organisasi, memprioritaskan berdasar dampak rupiah/tenggat/risiko/kepastian data, mendeteksi konflik antar-spesialis, memadatkan keputusan ke `planner_agent_inbox` (≤ ±5 item/hari), dan menyusun brief bukti-terikat.
2. **Lapisan 2 — 5 Spesialis (`AgentSpec`):** Proyek/Produksi (`08b`), Keuangan (`08c`), SDM (`08d`), Purchasing (`08e`), CS (`08f`). Masing-masing diikat oleh SOP YAML, subset tool maksimal 8 tool per `(specialist, role)`, izin peran minimum, kebijakan otonomi per intent, dan suite eval. Tidak memanggil sesama spesialis langsung.
3. **Lapisan 3 — Blackboard Bersama:** Tabel baru `planner_agent_tasks`, `planner_agent_events`, `planner_agent_messages`, `planner_agent_inbox` ber-RLS + memakai ulang `planner_agent_runs/actions/reports`, `planner_reversible_actions`, dan `planner_autonomy_policies`.
4. **Lapisan 4 — Pemicu:** (a) DB triggers menulis ke `planner_agent_events`, (b) `pg_cron` (sapuan SLA 15 menit, brief pagi jam lokal org, mingguan, tutup bulan), (c) input manusia (chat/tombol/suara/foto).
5. **Lapisan 5 — Adapter Kanal:** Antarmuka tunggal (`channelGate`/`channelProvider`) dengan Telegram sebagai kanal lapangan pertama, antrean keluar patuh jam tenang & kuota dari `planner_org_proactive_budgets`, dan slot plug-in untuk WhatsApp resmi & push in-app.
6. **Lapisan 6 — Satu Tombol & Rekonsiliasi Anomali:** Pekerja tekan satu tombol → suara/foto/teks → `prepare_*` → konfirmasi satu ketukan → `commit_*`. Katalog aturan anomali data-driven memeriksa bukti foto untuk klaim selesai, kesesuaian progres vs biaya/tenaga kerja, geofence server-side, dan deviasi RAP.

---

## 4. Urutan, Ketergantungan, Kepemilikan Paralel & Gerbang (A0–A12)

| Fase | Bergantung Pada | Fokus & Kepemilikan Subagen Paralel | Peninjau Independen | Gerbang Lulus Wajib | Target Skor 08 |
|---|---|---|---|---|---|
| **A0** | — | Audit SQL/repo, Modul `08`, `PLAN-AGEN-FROYEK.md`, ledger JSON | — | `sync-readiness.mjs --check` hijau (`modules=8`, `relations=16`) | **25** |
| **A1** | A0 + 🛑 A0 | **Subagen A:** fix 4 bug `planner-agent-run` & tes. **Subagen B:** satukan `runtime.ts` + fix `decideActionStatus` + tambah `prepare/commit_progress_update`. **Subagen C:** hentikan laporan pagi statis + draft migrasi 6 tabel non-RLS + daftar 20 file JWT. | **Ya** (uji keselamatan L0–L3 × risiko × nominal) | Unit test hijau; `get_advisors` 0 ERROR baru; 0 teks/angka statis menyamar analisis | **38** |
| **A2** | A1 | **Subagen A:** `AgentSpec`, loop eksekusi SOP & validasi argumen, router bertingkat. **Subagen B:** migrasi blackboard (`tasks/events/messages/inbox`) + trigger DB + lock idempotensi + telemetri `ai_usage_logs`. | — | E2E 3 SOP pada org uji di DB; kill switch hentikan run; kuota tolak run ke-N+1; tier rendah ≥90% | **48** |
| **A3** | A2 | Wizard & percakapan profil `planner_company_profiles` (auto-infer dari data org, tanya 1 hal/giliran, versi profil, blokir SOP jika profil prasyarat kosong). | — | Org uji profil kosong → agen bertanya yg kurang lalu bekerja; versi tercatat | **52** |
| **A4** | A3 + 🛑 Foto/Privasi | Loop lapangan Telegram (`tg-link`, wajib foto selesai, `fieldProgress.ts` terjadwal, suara via `monefyi-voice-transcribe` + konfirmasi, foto papan tulis + skor kepercayaan, katalog anomali, jam tenang). | — | Simulasi 1 proyek × 3 pekerja × 7 hari: jadwal, commit progres, pengingat→eskalasi, deteksi anomali | **58** |
| **A5** | A2–A3 | Hubungkan 13 intent `financeEntryEngine` ke loop (`prepare_entry`/`commit_entry`), tampilan `get_party_debt`, `planner_collection_drafts`, rekonsiliasi harian, deteksi ganda, proyeksi 13 minggu, draft gaji tukang. | **Ya** (uji debit=kredit & idempotensi) | ≥50 skenario `financeEvalRunner` hijau; 0 selisih jurnal; idempotensi commit ganda terbukti | **64** |
| **A6** | A3, A5 | Geofence proyek server-side (`is_offsite`), anomali absensi, draft payroll dari absensi + `planner_member_compensation`, kontrol bon berbatas, persetujuan final pemilik. | — | Tes geofence (dalam/luar radius, GPS buruk, offline) lulus; draft payroll = hitungan manual | **68** |
| **A7** | A3, A5 | Domain baru Purchasing: migrasi PR, vendor quote, PO, penerimaan, retur ber-RLS per org terhubung ke RAP, stok (`planner_inventory_items`), & hutang (`planner_payables`). | — | Alur lengkap pada data uji, selisih RAP vs realisasi terlihat, isolasi RLS 2 org teruji | **72** |
| **A8** | A3–A7 + 🛑 Kanal CS | CS internal (tanya-jawab status terikat `evidence_refs`) + CS klien (portal baca-saja, lead Estimator, tiket komplain, seluruh pesan keluar berupa draft). | — | 30 pertanyaan status benar & berbukti; 0 angka tanpa `evidence_refs`; isolasi lintas-org lulus | **76** |
| **A9** | A4–A8 | Agen Manajer: baca blackboard, deteksi konflik, antrean keputusan pemilik ≤±5/hari, brief pagi & mingguan bukti-terikat (pengganti laporan statis lama), memori koreksi penolakan. | **Ya** (audit otomatis `evidence_refs`) | Simulasi 14 hari org uji: brief unik & akurat; antrean ≤5; 0 tugas dobel; 0 angka tanpa bukti | **80** |
| **A10** | A9 | Halaman "Kantor Agen" (`froyek.com`): visual 3D interaktif atom/futuristik (Manajer di inti + 5 spesialis + relasi), fallback 2D, mobile 375px, data 100% riil SQL, kill switch & urungkan (`planner_reversible_actions`). | — | E2E Playwright: seluruh angka cocok SQL; kill switch <10 detik; screenshot desktop & mobile | **84** |
| **A11** | A10 | Eval CI per domain + LLM-as-judge pemblokir merge; mode bayangan (`planner_shadow_evaluations`); kriteria naik level per intent (≥30 keputusan, ≥98% sepakat, 0 insiden kritis 14 hari, <plafon, acc pemilik); turun ke L1 saat insiden. | **Ya** (verifikasi gerbang kenaikan otonomi) | Laporan kesepakatan per intent; tidak ada intent naik level tanpa memenuhi semua syarat | **88** |
| **A12** | A11 + 🛑 Pilot | Pilot 2–4 minggu pada 1–3 org ramah mulai L1; ukur KPI nyata dari DB (% jawaban tepat waktu, deviasi progres, koreksi keuangan, menit waktu pemilik/hari, biaya AI/org/hari, insiden); keputusan go/no-go. | — | Laporan terukur berbasis data SQL/telemetri; update final ledger Modul 08 | **90+** |

---

## 5. Risiko Utama & Mitigasi

1. **Divergensi `runtime.ts` & Bug `planner-agent-run`:** Segera diisolasi & disatukan di A1 dengan peninjau independen sebelum ada eksekusi DB nyata.
2. **Batas 8 Tool di `assertRegistry()`:** Dipertahankan keras; setiap spesialis hanya melihat tool di domain & perannya agar model tier rendah tetap akurat ≥90%.
3. **Penolakan Klien / Blokir Nomor Kanal:** Telegram dipakai penuh untuk lapangan; kanal eksternal (WhatsApp) wajib persetujuan eksplisit & jalur resmi (Aturan Besi #10).
4. **Kebocoran Data Lintas-Org & Tabel Non-RLS:** Setiap tabel baru (blackboard, geofence, purchasing, portal klien) wajib RLS `org_id` + diuji dengan minimal 2 org berbeda.
5. **Kelelahan Notifikasi Pekerja & Pemilik:** Jam tenang + batas pertanyaan harian dikunci oleh `planner_org_proactive_budgets`, dan antrean pemilik dibatasi ≤ ±5 item/hari.
6. **Privasi CCTV:** Dilarang dibangun sebelum ada kebijakan privasi & persetujuan tertulis pekerja (Aturan Besi #11); mulai dari foto papan tulis & foto progres manusia.

---

## 6. Titik Keputusan Pemilik (🛑)

- **A0 → A1:** Konfirmasi repo kerja `hanifrullyantp/monefyi`, izin menandai 775 baris lama `planner_agent_reports` sebagai `legacy_placeholder`, keputusan RLS 6 tabel aplikasi presentasi, dan rencana rotasi `07-R2`.
- **A4:** Kebijakan privasi sebelum ada integrasi foto/kamera di luar foto papan tulis & progres yang dikirim manual.
- **A8:** Pilihan kanal CS klien (portal web / email / WhatsApp resmi; larangan WA tidak resmi tanpa izin).
- **A12:** Persetujuan pemilihan 1–3 org pilot & jadwal go-live L1.
