# Peta Layar, Agen, Dialog & Chat AI Froyek (Audit Baseline F0 — `origin/main` `9884bd35`)

> **Tujuan Dokumen:** Menjadi sumber kebenaran tunggal untuk inventarisasi seluruh layar AI, modal/laci, chat, dan ketidakselarasan daftar agen sebelum implementasi Fase F ("Pekerjaan AI & Bahasa Manusia").

---

## 1. Sumber Kebenaran Kode yang Diaudit (F0)

- Branch Kerja: `feat/fase-f-pekerjaan-ai` (berbasis `origin/main` `9884bd35`).
- Screenshot baseline (`dist-awal` / Mode Demo): tersimpan di [`docs/agent/uji/screenshots/f/awal/`](uji/screenshots/f/awal/) (`desktop-ringkasan-light.png`, `desktop-laci-proses.png`, `desktop-ringkasan-dark.png`, `desktop-monitor-light.png`, `desktop-rencana-light.png`, `desktop-chat-light.png`, `mobile-ringkasan-light.png`, `mobile-monitor-light.png`) — `0` error konsol, `0` page error, `0` horizontal overflow.

---

## 2. Peta Seluruh Layar AI Saat Ini

| # | Layar / Komponen | Rute / Pemicu | Kondisi Saat Ini | Rencana Fase F |
|---|---|---|---|---|
| 1 | **Dashboard Ringkasan** (`Dashboard.tsx` view `'ringkasan'`, `HeroSection.tsx`, `Workspace.tsx`) | `/app?tab=home` | Memuat 4 KPI (`Proyek aktif`, `Kas masuk`, `SDM hadir`, `Menunggu Anda`), strip 6 agen (`AtomOffice`), `NotificationAiCard`, daftar proyek, & antrean keputusan (`SafeDecisionCard`). Masih menampilkan istilah teknis (`perlu_data`, `SOP 0 · Draf 3`) dan hanya 6 agen (tanpa `Purchasing`). | Pertahankan tata letak Light default; ganti strip agen ke **7 Agen Resmi**, samakan hitungan dengan `workItemsService`, hilangkan jargon mesin. |
| 2 | **Monitor 6 Agen / Sarang Komando 3D** (`Dashboard.tsx` view `'monitor'`, `AtomOffice3d.tsx`) | `/app?tab=home&view=monitor` atau tombol `Monitor 6 Agen` / grid header | Peta 6 node (tanpa `Purchasing`), `Estimator` ditampilkan seperti aktif, panel kanan menampilkan `Core manager`, `Tugas Aktif 0`, `Antrean Draft 0`, `Kendala/Gagal 0`, `AKTIVITAS TERBARU (0)`, dan status mesin (`QUEUED`, `perlu_data`). Di mobile (`380px`), pill `DEMO` bertabrakan dengan tombol kunci `3`. | Upgrade ke **Sarang 7 Agen Resmi**, ganti panel kanan dengan komponen terpadu [`AgentOfficePanel.tsx`](../../apps/web/src/components/dashboard/agent/AgentOfficePanel.tsx), perbaiki overflow pill header mobile. |
| 3 | **Halaman Rencana Orkestrator** (`OrchestratorPlanPage.tsx`) | `/app?tab=home&view=rencana` | Dropdown memakai string mentah `menunggu_persetujuan`; header sub-kartu menunjukkan `0/0` pada agen kosong (`GM 0/0`, `Purchasing 0/0`); detail langkah belum terhubung ke `WorkItemDetailModal` terpadu. | Hubungkan ke status manusiawi + `WorkItemDetailModal`, hilangkan angka `0/0` & token mentah. |
| 4 | **Halaman Hasil Perbaikan & Undo** (`PlanExecutionResultPage.tsx`) | `/app?tab=home&view=perbaikan` | Menampilkan hasil eksekusi rencana, tombol Undo, dan Keluhan Sistem (`Kelas D`). | Pastikan seluruh kartu hasil & undo bisa membuka detail pekerjaan serta bahasa non-teknis. |
| 5 | **Halaman Audit & Undo Server** (`Dashboard.tsx` view `'audit'`) | `/app?tab=home&view=audit` | Menampilkan antrean inbox maks 5, log audit, undo 7 hari, pemakaian AI, kebijakan otonomi (`L0–L3`). | Bungkus info teknis dalam bagian terlipat `"Detail teknis"`, pertahankan akses admin/audit. |
| 6 | **Halaman Kantor Agen Terpisah** (`AgentOfficePage.tsx` & `<KantorAgenRedirect />`) | `/app/kantor-agen/*` | `AppShell.tsx` memasang `<KantorAgenRedirect />` yang melempar ke `/app?tab=home&view=...`, sementara `AgentOfficePage.tsx` masih ada di repo (masih mengimpor `AgentOfficeAtomCanvas` yang bermasalah/usang). | Arahkan `/app/kantor-agen/*` ke `AgentOfficePage.tsx` yang memakai **komponen persis sama** (`Sarang 7 Agen` + `AgentOfficePanel` + `AgentDrawer` + `WorkItemDetailModal` + bagian `"Teknis"` terlipat). |
| 7 | **Halaman Uji Agen** (`AgentTrialPage.tsx`) | `/app/uji-agen/*` | Halaman khusus simulasi skenario & uji admin. | Tetap sebagai alat uji developer/admin (diluar alur pemilik awam). |

---

## 3. Audit 3 Sistem Modal / Laci & Duplikasi Saat Ini

1. **`AgentDrawer` (`Overlays.tsx`)** — Laci kanan 2-tab (`01 Rencana` | `02 Proses`).
   - *Temuan F0:* Menampilkan badge `LIVE` terus-menerus walaupun mode Demo atau tanpa koneksi realtime; garis kemajuan menunjukkan `0%`; timeline mencampur teks `TELAH DITINJAU`, `Status: draft`, dan `Divisi: Pak Raka`.
   - *Aksi F4:* Perbaiki badge `LIVE` (hanya muncul bila realtime aktif & tersambung), pertahankan 2 tab (`Rencana` Kanban 5 kolom + `Proses` garis waktu), & sambungkan setiap kartu pekerjaan ke `WorkItemDetailModal`.
2. **`AgentDetailModal.tsx` (`components/dashboard/orchestrator/AgentDetailModal.tsx`)** — **TIDAK TERPAKAI / ORPHAN (`0` import aktif di `apps/web/src/`)**.
   - *Aksi F8:* Hapus berkas mati setelah semua referensi/uji diverifikasi tidak bergantung padanya.
3. **`SafeDecisionCard.tsx` / `DataQuickPopover.tsx`** — Kartu persetujuan cepat & ringkasan KPI di Beranda.
   - *Aksi F5–F6:* Seluruh klik pekerjaan dari Kartu Agen, Panel Agen, Laci `Rencana`/`Proses`, Antrean Persetujuan, & Kartu Rencana membuka **`WorkItemDetailModal`** yang seragam dengan 5 opsi pemilik.

---

## 4. Audit 2 Titik Chat & Konteks Saat Ini

1. **`FroyekAiChatModal.tsx` + `KantorAiChatPanel.tsx`** — Dibuka dari tombol `✦` di bottom navbar, tombol `Agent · Froyek AI` di sidebar, tombol `Chat Agent`, tombol `Perintahkan Ruang GM`, atau view `chat`.
   - *Temuan F0:* Sudah memiliki multi-sesi persisten, kutipan (`aiChatQuote`), dan pra-isi (`aiChatPrefill`), tetapi belum menyertakan snapshot halaman/konteks otomatis, 3–5 pil balasan cepat sekali klik, kartu konfirmasi perintah pemilik (`perintah_pemilik`), maupun pintasan perintah per agen.
2. **`CustomerSupportWidget.tsx` ("Mbak Esti")** — Floating green button di kanan bawah layar (`44x44px`), layanan tanya jawab CS & eskalasi Telegram/WA admin.
   - *Aksi F6:* Tetap dipertahankan terpisah sebagai **"Bantuan CS / Hubungi Admin"** agar pengguna awam tidak bingung antara asisten layanan pelanggan vs **Ruang Kerja AI (Kantor Agen)**, serta rapikan posisi agar tidak bertumpuk dengan elemen kartu bawah di mobile.

---

## 5. Ketidakselarasan Daftar Agen & Data Produksi `Intero` (F0)

### 5.1 Ketidakselarasan Kode Sebelum Fase F

| Sumber Kode | Daftar Agen | Masalah Utama |
|---|---|---|
| Backend Engine (`agent-core/src/agentSpec.ts`) | `manager`, `project`, `finance`, `hr`, `purchasing`, `cs` (6 agen) | Memiliki `purchasing`, **tidak** memiliki `estimator`. |
| Dashboard HQ (`futuristicAdapter.ts` / `AtomOffice.tsx` / `AtomOffice3d.tsx`) | `gm`, `proyek`, `keuangan`, `estimator`, `hrd`, `cs` (6 agen) | Memiliki `estimator` seakan aktif, **menghilangkan** `purchasing` dari kartu & sarang 3D (tetapi muncul di `OrchestratorPlanCard` sebagai `Agen Purchasing 0/0`!). |

### 5.2 Daftaran Resmi 7 Agen Froyek (Single Source of Truth Fase F)

| # | Core ID | HQ ID | Nama Indonesia | Peran Singkat | Mesin Backend Aktif? | Domain Terkait |
|---|---|---|---|---|---|---|
| 1 | `manager` | `gm` | **Manajer Umum (GM)** | Koordinator & ringkasan harian | ✅ Ya | Lintas divisi |
| 2 | `project` | `proyek` | **Agen Proyek** | Lapangan, jadwal & progres | ✅ Ya | Proyek & Lapangan |
| 3 | `finance` | `keuangan` | **Agen Keuangan** | Kas, piutang & tagihan | ✅ Ya | Keuangan |
| 4 | `hr` | `hrd` | **Agen SDM & Upah** | Absensi, kasbon & lembur | ✅ Ya | SDM & Absensi |
| 5 | `purchasing` | `purchasing` | **Agen Pembelian** | Belanja, PO & pemasok | ✅ Ya | Purchasing & Stok |
| 6 | `cs` | `cs` | **Agen Layanan Klien** | Update rutin & pesan klien | ✅ Ya | CS & Portal Klien |
| 7 | `estimator` | `estimator` | **Agen Penawaran & RAB** | Estimasi & kontrol biaya RAB | ⏸️ **Belum aktif** | Estimasi & RAB |

### 5.3 Temuan Akar Masalah Data Nyata `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`, Read-Only F0)

- `planner_agent_tasks`: `10` baris (`status = 'queued'`, `assigned_agent = 'project'`, seluruhnya memiliki `sop_id = 'minta_update_progres_lapangan'`, **tanpa `payload.title`** -> UI menampilkan `"Tugas SOP: minta_update_progres_lapangan"` 10x berulang meskipun tiap baris memuat `payload.item_name` proyek berbeda).
- `planner_agent_inbox`: `5` baris (`agent_id = 'finance'`, `status = 'pending'`, judul `DRAF Tindak Lanjut Piutang: ...`).
- `planner_agent_notices`: `1` baris (`2026-12-07`); `planner_agent_plans`: `1` baris (`planner-agent-plan_steps`: `0` baris karena batas waktu pada pindaian live sebelumnya).
- `planner_agent_findings`: `252` baris; `planner_agent_chat_sessions`: `0` baris.
- **Prinsip Pengukuran UI:** Mode Demo tidak pernah diubah menjadi data produksi `Intero`; pada data `Intero`, fase ini **hanya membaca** atau memakai view/normalisasi UI — **tidak pernah** mengubah data bisnis `Intero`.
