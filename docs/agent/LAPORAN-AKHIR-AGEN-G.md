# LAPORAN AKHIR AGEN FASE G — Chat AI Sebagai Pusat Kerja Tunggal (Preview Lokal)

**Tanggal:** 2026-12-08  
**Branch:** `feat/fase-g-chat-pusat` (dari `origin/main` `6dcef230`)  
**Status Rilis:** **PREVIEW LOKAL (`http://127.0.0.1:4177/login`) — BELUM DI-PUSH / BELUM DEPLOY PRODUKSI**  
**Skor Jujur Modul 08:** **82 / 100 (`SIAP_TERBATAS`)** *(tidak digelembungkan; menunggu deploy & uji sesi pemilik OpenRouter live `08-R6` & `08-R8`)*

---

## 1. Ringkasan Eksekutif

Fase G mengubah arah antarmuka AI Froyek menjadi **satu pusat percakapan sederhana (`Chat AI Froyek`)** di `/app/chat`, `/app/chat/:sessionId`, dan modal popup global, tanpa membuang mesin domain backend dari Fase A–F (`businessAuditor`, `planOrchestrator`, 14 tool, L0–L3, 29 aksi terlarang, Undo, kill switch). Enam permukaan AI lama yang sebelumnya membebani pengguna awam ditahan aman di belakang feature flag org (`default = false`) di [`apps/web/src/lib/chat/uiFeatureFlags.ts`](../../apps/web/src/lib/chat/uiFeatureFlags.ts).

---

## 2. Panduan Pemilik 1 Halaman (Bahasa Non-Teknis)

1. **Cek Kesehatan Bisnis dalam 1 Klik:** Di Dashboard ringkasan, lihat kartu **Skor Kesehatan Bisnis** (mis. `55/100 · 10 hal perlu perhatian`), lalu tekan **`Scan & perbaiki`**.
2. **AI Merapikan Hal Aman, Anda Memegang Keputusan Uang:** Hal administrasi non-uang yang aman (seperti jadwal proyek atau data kontak kosong) dirapikan otomatis dan bisa langsung dibatalkan via tombol **`Batalkan semua perbaikan ini` (Undo)**. Hal yang menyangkut uang (piutang, pengeluaran, kasbon) tetap muncul sebagai kartu pilihan **`Setuju` / `Tambah perintah` / `Tunda`** — tidak pernah ada tombol *"Selalu setuju"* untuk uang.
3. **Tanya Data, Grafik, atau Cara Pakai Aplikasi:** Ketik `@` untuk menyebut proyek/karyawan/transaksi tertentu, ketik `/` untuk perintah cepat (`/scan`, `/catat`, `/foto`, `/baru`), atau tanyakan cara memakai fitur Froyek langsung di chat yang sama (tidak perlu mencari tombol bantuan CS terpisah).
4. **Mode Aman Hanya Baca:** Jika ingin AI hanya menjawab tanpa membuat draf apa pun, buka **Pengaturan AI** di kiri bawah chat lalu centang *"AI hanya menjawab, jangan mengubah data"*.

---

## 3. Penyebab Riwayat Chat Hilang yang Diperbaiki (`G0–G1`)

Berdasarkan audit [`docs/agent/G-AUDIT-CHAT.md`](G-AUDIT-CHAT.md), seluruh 5 akar masalah riwayat chat hilang diperbaiki lewat:
- Satu Zustand store persisten lintas modal & halaman penuh (`chatWorkspaceStore.ts`) tersimpan ke `localStorage` + sinkronisasi lintas tab (`bindCrossTabChatSync`).
- Rute permanen `/app/chat` dan `/app/chat/:sessionId` dengan penyimpanan posisi gulir (`scrollTopBySession`), pin, arsip, pencarian, dan tempat sampah 30 hari (`softDeleteSession` / `restoreSession`).
- Hidrasi sinkron (`hydrateSync`) saat `openChat()` dipanggil sehingga draf konteks halaman tidak pernah terhapus oleh efek mount ulang modal.

---

## 4. Peta Komponen & Arsitektur Baru

| Area | Berkas Utama | Fungsi |
|---|---|---|
| **Persistensi & Sync** | `chatBlocks.ts`, `chatWorkspaceService.ts`, `chatWorkspaceStore.ts`, `20261208210000_g1_*.sql` | Skema blok terstruktur v1, sesi persisten, arsip & soft-delete 30 hari |
| **Konteks & Mention** | `pageContextRegistry.ts`, `openChat.ts`, `chatMentionSearchService.ts` | Pembaca konteks halaman + `@` 8 entitas terisolasi `orgId` + `/` perintah |
| **Pengetahuan GM + CS** | `scripts/sync-app-knowledge.mjs`, `agent-core/src/appKnowledgeSearch.ts`, `customerSupportService.ts` | Sumber pengetahuan tunggal ber-citasi resmi & penolakan jujur fitur tak tersedia |
| **Mesin Chat & Scan** | `chatCommandEngine.ts`, `businessHealthSnapshotService.ts`, `20261208210500_g6_*.sql` | Handler kas SVG, tabel piutang CSV, kartu entitas, scan→perbaiki→rescan→Undo, anti prompt-injection |
| **Antarmuka Chat & Shell** | `ChatPage.tsx`, `FroyekChatWorkspace.tsx`, `ChatMessageBlocks.tsx`, `ChatSidebar.tsx`, `ChatComposer.tsx`, `ChatAiSettingsDrawer.tsx`, `FroyekAiChatModal.tsx`, `BusinessHealthSummaryCard.tsx`, `AppShell.tsx`, `Layout.tsx`, `Dashboard.tsx`, `HeroSection.tsx`, `AgentOfficePage.tsx`, `CustomerSupportWidget.tsx` | Pengalaman chat gaya browser desktop/mobile + penahanan UI lama |

---

## 5. Daftar Permukaan UI Lama yang Ditahan (`G7`)

Didokumentasikan lengkap di [`docs/agent/G-DITAHAN.md`](G-DITAHAN.md):
- `ui.kantorAi` (`false`): `/app/kantor-agen` menampilkan pengalihan ramah ke `/app/chat`.
- `ui.rencanaPage` (`false`): Halaman rencana terpisah digantikan kartu keputusan & Undo di chat.
- `ui.agentStrip` (`false`): Sarang 3D & strip 7 agen disembunyikan dari Dashboard utama.
- `ui.notifikasiAiCard` (`false`): Digantikan kartu ringkas `BusinessHealthSummaryCard`.
- `ui.rencanaCard` (`false`): Digantikan alur latar belakang + hasil di chat.
- `ui.agentDrawer` (`false`): Detail agen terlipat di `<details>` *"Lihat langkah AI"*.

Saklar uji semua flag tersedia di **Super Admin → Developer Admin → Panel Agen AI** tanpa menghapus kode lama.

---

## 6. Hasil Uji Otomatis & Benchmark (`G8`)

- **Uji Terarah Chat & Kompatibilitas (`faseGChatCore.test.ts` + 5 suite terkait):** Menjangkau persistensi sesi, isolasi tenant `@mention`, sanitasi prompt-injection, pemblokiran `readOnlyAiMode`, pelarangan `"Selalu setuju"` pada 29 intent terlarang & transaksi uang, serta siklus penuh `Scan → Perbaiki → Rescan → Undo`.
- **Tolok Ukur 20 Pertanyaan Pengetahuan Aplikasi:** 15 pertanyaan fitur nyata Froyek terjawab akurat (`100%`) beserta tautan halaman & sumber resmi; 5 pertanyaan fitur tidak tersedia (CCTV, WA blast, kripto, saham, auto-transfer bank) ditolak jujur (`100%`, `0` halusinasi).
- **Gerbang Repo & Build:** `sync-app-knowledge.mjs --check`, `sync-agent-shared.mjs --check` (`76` file), `sync-readiness.mjs --check`, `docs-gate-check.mjs`, `ux-jargon-lint.mjs`, `tsc --noEmit` (`0` error), Vitest penuh, & build Vite produksi bersih tanpa `VITE_DEV_DEMO_AUTH`.

---

## 7. Uji Browser Playwright & Penilaian Penguji Awam

- **Laporan Browser ([`docs/agent/uji/g8-browser-report.json`](uji/g8-browser-report.json)):** **7/7 skenario awam lulus**, `consoleErrors: 0`, `pageErrors: 0`, `noMobileHorizontalOverflow: true` (`scrollWidth = 380` pada viewport `380×812`).
- **Tangkapan Layar (`docs/agent/uji/screenshots/g/akhir/`):** Mencakup Dashboard ringkas desktop/mobile (`01`, `06`), alur `Scan -> Perbaiki -> Undo` (`02`), tabel piutang CSV (`03`), panduan Pengetahuan Aplikasi (`04`), disambiguasi konteks (`04b`), mode gelap konsisten (`05`), dan chat mobile di atas `BottomNav` (`07`).
- **Tinjauan Independen Penguji Awam (tanpa membaca kode):** Putaran 1 mengidentifikasi 6 perbaikan (ruang komposer HP, mode gelap sidebar/header, istilah `position/phone`, letak kartu scan, toast kanan atas, variasi tangkapan layar). Setelah perbaikan, Putaran 2 ditutup dengan **`KESAN_UMUM: PUAS`**.

---

## 8. Studi Kecukupan Model & Status OpenRouter (`g8-model-adequacy.json`)

- Seluruh query angka, grafik kas, piutang, anggaran proyek, scan kesehatan bisnis, dan panduan aplikasi berjalan deterministik lokal (`0` pemanggilan LLM berbayar/eksternal dalam Mode Demo, rata-rata latensi klien ~`45 ms`).
- Untuk percakapan terbuka di produksi tetap direkomendasikan stack `:free` (`particle-ai/particle-1:free` + fallback `qwen/qwen3-coder:free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free`).
- Pengujian LLM OpenRouter live berstatus jujur **`MENUNGGU_SESI_PEMILIK`** (`08-R6`).

---

## 9. Batasan Jujur (Belum Terverifikasi di Produksi)

1. **Belum ada push ke `origin/main` atau deploy ke Vercel/Supabase produksi** sesuai permintaan pemilik agar masuk ke pratinjau lokal lebih dahulu.
2. **Dua migrasi SQL lokal G1 & G6 belum diterapkan** ke database Supabase jarak jauh (`zzwqfmdyncxbolestkqp`); perilaku runtime di pratinjau terverifikasi menggunakan Mode Demo & penyimpanan lokal browser.
3. **Sesi pemilik terautentikasi & OpenRouter live (`08-R6`) serta deploy Edge Function `planner-agent-plan` Fase E (`08-R8`)** masih terbuka.
4. **Data bisnis organisasi `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`) tidak dimutasi sama sekali (`0` perubahan).**

---

## 10. Langkah Berikutnya untuk Pemilik

1. Coba langsung seluruh alur di pratinjau lokal (`http://127.0.0.1:4177/login` → pilih Demo `Owner` → klik **`Scan & perbaiki`** atau **`Chat AI Froyek`**), lalu uji di desktop & layar HP (terang/gelap).
2. Jika sudah puas dan ingin rilis ke `froyek.com`, minta peluncuran merge ke `main`, penerapan 2 migrasi SQL G1/G6 ke Supabase, dan deploy Vercel + Edge Function `planner-agent-plan` (`08-R8`).
3. Login sebagai pemilik `Intero` di aplikasi live untuk menguji 1 percakapan OpenRouter nyata dan menutup sisa blocker `08-R6`.
