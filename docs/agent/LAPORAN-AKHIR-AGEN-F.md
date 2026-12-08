# LAPORAN-AKHIR-AGEN-F — Model "Pekerjaan AI" Terpadu, Daftar Resmi 7 Agen & Bahasa Non-Teknis

**Tanggal Laporan:** 2026-12-08  
**Repositori Aktif:** `hanifrullyantp/monefyi` (`feat/fase-f-pekerjaan-ai` → `main`)  
**Org Uji Referensi (`owner` aktif):** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`)  
**Skor Kesiapan Modul 08 (Kalibrasi Jujur):** **82 / 100 (`SIAP_TERBATAS`)**  
**Total Biaya AI Uji Tambahan (Fase F):** **$0.0000 (`Rp 0`)**  
**Mutasi Data Bisnis `Intero` oleh Orchestrator:** **0 baris**

---

## 1. Ringkasan Eksekutif

Fase F (`F0–F10`) menyatukan seluruh konsep kerja tim AI agar mudah dipahami pemilik usaha non-teknis tanpa menghapus kedalaman teknis maupun pengaman otonomi:

1. **Satu Konsep "Pekerjaan AI" (`Work Item`):** Temuan pemeriksa bisnis, notifikasi AI, draf persetujuan inbox, langkah rencana perbaikan, tugas SOP agen, maupun perintah baru dari chat pemilik (`origin: 'perintah_pemilik'`) kini menyatu dalam 1 model berstatus 5 tahap berbahasa Indonesia awam: **`Perlu Anda`**, **`Menunggu giliran`**, **`Sedang dikerjakan`**, **`Selesai`**, dan **`Ditunda / Diabaikan`**.
2. **Satu Daftar Resmi 7 Agen (`OFFICIAL_AGENTS`):** Seluruh layar (Beranda, Sarang 3D, Monitor, Panel Agen, Kartu Rencana, Chat AI, `/app/kantor-agen`, dan Admin Panel) merujuk sumber kebenaran tunggal di [`agent-core/src/officialAgents.ts`](../../agent-core/src/officialAgents.ts): **Manajer Umum (GM)**, **Agen Proyek**, **Agen Keuangan**, **Agen SDM & Upah**, **Agen Pembelian**, **Agen Layanan Klien**, serta **Agen Penawaran & RAB (Estimator)** yang ditandai jujur **`Belum aktif`**.
3. **Bahasa Manusia untuk Awam, Detail Teknis Terlipat:** Token mentah seperti `tenggat_terlewat`, `open`, `queued`, `perlu_data`, `evidence_refs`, atau nama model teknis tidak lagi muncul di permukaan layar pemilik, tetapi tetap tersedia di dalam lipatan `<details>` **"Detail teknis"** bagi admin/pengguna lanjut.
4. **Penyatuan `/app/kantor-agen` & Pembersihan Kode Mati:** Rute `/app/kantor-agen/*` kini merender komponen Dashboard yang sama persis (`AtomOffice3d`, `AgentOfficePanel`, `AgentDrawer`, `WorkItemDetailModal`, `KantorAiChatPanel`), sementara komponen usang `AgentDetailModal.tsx` dan `AgentOfficeAtomCanvas.tsx` dihapus bersih.

---

## 2. Arsitektur & Peta Perubahan (`F0–F10`)

- **Database Read-Model (`F1`):** Migrasi [`20261208120000_f1_work_items_read_model.sql`](../../my-supabase-project/supabase/migrations/20261208120000_f1_work_items_read_model.sql) (+ rollback) menambahkan view `public.planner_v_agent_work_items` (`security_invoker = true`, `REVOKE ALL FROM anon`, `GRANT SELECT TO authenticated`, RLS tabel dasar `is_org_member`).
- **Kamus & Layanan Client (`F1`):** [`workItemLabels.ts`](../../apps/web/src/lib/agent/workItemLabels.ts) + [`workItemsService.ts`](../../apps/web/src/services/workItemsService.ts) (mengelompokkan tugas kembar `10x` milik `Intero` secara presentasi tanpa mengubah data DB, menghitung ringkasan per agen secara konsisten, dan mendukung pembuatan perintah pemilik via `createOwnerCommandWorkItem`).
- **Kanvas, Panel & Modal Terpadu (`F2–F5`):**
  - `AtomOffice.tsx` & `AtomOffice3d.tsx` menampilkan 7 agen resmi lengkap dengan cincin progres, badge jumlah tugas/perlu cek, atau status `Siaga` / `Belum aktif`.
  - [`AgentOfficePanel.tsx`](../../apps/web/src/components/dashboard/agent/AgentOfficePanel.tsx) menjadi panel detail agen tunggal (6 blok ringkas + `<details>` `"Detail teknis"`).
  - `AgentDrawer` (`Overlays.tsx`) menyatukan tab `01 Rencana` (Kanban 5 status) & `02 Proses` (garis waktu aktivitas) dengan badge `LIVE` yang **hanya muncul bila koneksi Realtime nyata aktif**.
  - [`WorkItemDetailModal.tsx`](../../apps/web/src/components/dashboard/agent/WorkItemDetailModal.tsx) menyediakan 5 keputusan jelas untuk pemilik (**Setujui & Jalankan**, **Setuju, tetapi…**, **Tunda dulu**, **Abaikan / Tolak**, **Tanya AI dulu**).
- **Beranda, Chat Kontekstual & Admin (`F6–F10`):**
  - Beranda (`Dashboard.tsx`, `HeroSection.tsx`, `Workspace.tsx`, `OrchestratorPlanCard.tsx`, `OrchestratorPlanPage.tsx`) diselaraskan dengan hitungan `workItemsService` dan tanggal Indonesia.
  - `KantorAiChatPanel.tsx` & `FroyekAiChatModal.tsx` kini menampilkan konteks layar saat ini, pil pilih agen, 4 pil saran cepat, dan kartu konfirmasi kuning **`Konfirmasi Perintah ke ...`** sebelum membuat pekerjaan `perintah_pemilik`.
  - `AdminAgentAiPanel.tsx` menambahkan timeline `F0–F10`, checklist browser Fase F, dan grid **Registri Resmi 7 Agen**.

---

## 3. Batasan Keamanan & Perlindungan Data `Intero`

- **0 mutasi data bisnis** pada org `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`). Seluruh verifikasi UI memakai Mode Demo terisolasi dan fixture unit test.
- **Lapisan keselamatan tidak dilonggarkan:** L0–L3, 29 intent terlarang otomatis, allowlist L2 reversible, `kill_switch`, riwayat Undo 7 hari, dan kewajiban `evidence_refs` tetap utuh.
- **Keamanan DB terverifikasi:** `planner_v_agent_work_items` memakai `security_invoker=true`, akses `anon` = `false`, dan `supabase_mcp:get_advisors(security)` = `0 ERROR`.

---

## 4. Hasil Verifikasi Nyata & Penilaian Penguji Awam

- **Unit, Integrasi, & Gerbang Teknis (Pasca Merge Fase E + Fase F):** `160/160` file Vitest penuh lulus (**`1080/1080` tes**, `--testTimeout=15000`, termasuk `workItems.test.ts` `8/8`, `faseETruth.test.ts` `7/7`, dan `AdminAgentAiPanel.test.ts` `2/2`), `tsc --noEmit` **`0` error**, `sync-agent-shared --check` (`70` file), `sync-readiness --check` (`81/100`, Modul `08` `82/100 SIAP_TERBATAS`, `91/91` docs), `docs-gate-check` (`PASS`), `ux-jargon-lint` (`7` file, `0` pelanggaran), serta build Vite produksi bersih tanpa `VITE_DEV_DEMO_AUTH` (**`3751` modul**, `dist/index.html 15,803.80 kB`).
- **Playwright Chromium (3 Putaran, 11 Screenshot Akhir di [`docs/agent/uji/screenshots/f/akhir/`](uji/screenshots/f/akhir/)):**
  - Desktop `1280×800` (Light/Dark, Ringkasan, Laci Rencana, Laci Proses, Detail Modal, Monitor, `/app/kantor-agen`, Popup Chat) & Mobile `380×812` (Ringkasan, Monitor, Detail Modal).
  - [`f9-browser-report.json`](uji/f9-browser-report.json): **`6/6` pemeriksaan utama `true`**, **`0` horizontal overflow**, **`0` tumpang-tindih header**, **`0` token mentah bocor**, **`0` console errors**, **`0` page errors**.
- **Penguji Awam Independen (Sub-Agent Persona Pemilik Non-Teknis):** Putaran 3 menilai **`KESAN_UMUM: PUAS`** dengan konfirmasi bahwa judul HP `PUSAT AI` utuh, KPI `Perlu izin Anda` jelas, modal chat bebas ruang kosong berlebih, dan seluruh tombol aksi dipahami awam.

---

## 5. Kejujuran Skor Modul 08 & Yang Belum Terbukti Live

Sesuai aturan **Anti-Penggelembungan Nilai** di `AGENTS.md`:
- **Skor Modul `08` dijaga jujur tetap `82 / 100` (`SIAP_TERBATAS`)** (bukan `SIAP_PAKAI` dan tidak dinaikkan secara artifisial).
- **Apa yang jujur BELUM terbukti live (`08-R6 TINGGI` tetap terbuka):** eksekusi nyata 5 model OpenRouter `:free` dan eksekusi rencana pada sesi login pemilik `Intero` yang terautentikasi (`real_ai_spend_usd = 0`). Agent pengembang tidak mem-bypass JWT pemilik sehingga hal ini hanya dapat dibuktikan saat pemilik login sendiri di produksi.
- **Agen Estimator:** tetap ditampilkan jujur dengan label **`Belum aktif`** hingga mesin RAB-AI khusus diaktifkan di fase mendatang.

---

## 6. Tiga Langkah Berikutnya untuk Pemilik

1. **Uji Live Sesi Pemilik (`08-R6`):** Login ke `https://froyek.com/app?tab=home` sebagai Owner `Intero`, buka tombol hijau **Tanya atau Perintahkan AI** (`✦`), kirim 1 pertanyaan di mode `dry_run` atau buka `/app/uji-agen` untuk membuktikan koneksi OpenRouter live dengan kunci `sk-...c401` Anda.
2. **Tinjau Pekerjaan `Perlu Anda` Pertama Kali:** Klik ikon agen yang bertanda `perlu` atau tombol **`Menunggu Anda`**, baca alasan & dampak pada jendela detail, lalu pilih `Setujui & Jalankan` hanya pada item yang memang Anda setujui (bisa di-Undo 7 hari).
3. **Tautkan Telegram (`08-R7`):** Bila ingin menerima ringkasan harian proaktif di Telegram, buka pengaturan kanal (`tg-link`) dari akun pemilik Anda.

---

## 7. Panduan Singkat Pemilik — 1 Halaman Non-Teknis

### Apa itu "Tim 7 Agen AI"?
Bayangkan Anda punya **6 asisten aktif + 1 posisi Penawaran/RAB (`Belum aktif`)** yang bekerja bersama memantau usaha Anda:
- **GM (Manajer Umum):** merangkum prioritas harian dan menyusun urutan perbaikan.
- **Proyek:** memantau progres lapangan & proyek yang mendekati tenggat.
- **Keuangan:** menjaga catatan kas & mengingatkan piutang yang jatuh tempo.
- **SDM:** mengecek kehadiran tukang/staf & batas kasbon.
- **Pembelian (Purchasing):** mengawasi pengajuan belanja & PO terhadap anggaran.
- **Layanan Klien (CS):** menyiapkan draf balasan/update untuk klien *(tidak pernah mengirim keluar tanpa izin Anda)*.
- **Estimator:** dipersiapkan untuk bantu hitung penawaran *(saat ini masih `Belum aktif`)*.

### Arti 5 Status "Pekerjaan AI"
1. **Perlu Anda:** AI sudah menyiapkan usulan atau menemukan hal penting—butuh persetujuan Anda.
2. **Menunggu giliran:** Pekerjaan sudah disetujui/terjadwal, antre dikerjakan.
3. **Sedang dikerjakan:** Sedang diproses oleh agen terkait.
4. **Selesai:** Sudah beres dikerjakan (aksi yang mengubah data punya tombol **Urungkan** 7 hari).
5. **Ditunda / Diabaikan:** Sengaja Anda tunda atau tolak agar tidak dijalankan.

### Cara Cepat Memberi Perintah Lewat Chat
1. Tekan tombol hijau **`✦`** di bilah bawah (HP) atau **`Tanya atau Perintahkan AI`** di beranda.
2. Pilih agen yang ingin disuruh (misalnya `GM` atau `Keuangan`), lalu ketik perintah atau klik salah satu tombol cepat.
3. Tinjau kotak kuning **`Konfirmasi Perintah`** yang muncul — bila cocok, tekan **`Konfirmasi & Buat Pekerjaan`** agar masuk ke daftar kerja agen tersebut.
4. Untuk bantuan teknis/admin umum aplikasi, gunakan ikon chat hijau kecil **"Bantuan CS (Mbak Esti)"** di pojok kanan bawah.
