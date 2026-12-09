# LAPORAN AKHIR AGEN FASE H — Mesin Jawab AI, Pengetahuan Tunggal, Izin Server & Belajar

**Tanggal:** 2026-12-09 · **Branch:** `feat/fase-h-mesin-jawab` → `main`  
**Skor Modul 08:** **82 / 100 (`SIAP_TERBATAS`)** *(tidak digelembungkan; uji sesi pemilik OpenRouter live `08-R6` & `08-R9` terbuka)*

---

## 1. Ringkasan Jujur
Fase H membangun "otak" backend **Mesin Jawab 7 tahap** (`planner-ai-answer` **v1 `ACTIVE`, `verify_jwt: true`**, `HTTP 401` tanpa JWT), menyatukan basis pengetahuan dari **286 berkas** menjadi **17 dokumen kanonik** (**77 potongan terindeks**) yang disaring menurut peran dan sensitivitas **di server sebelum sampai ke model**, melengkapi **10 metrik semantik read-only** memakai JWT pengguna (`planner_ai_metric`), memecah perintah majemuk ke kartu persetujuan berurutan + Undo tanpa membuka jalur eksekusi baru, serta menambah siklus belajar aman (`service_role` traces/cache, exemplar `👍`, dan antrean usulan celah super admin). Seluruh gerbang lulus: **`tsc` `0` error**, **Vitest penuh `165/165` (`1123/1123` tes termasuk `answerEngine` `14/14` & `H7 smoke` `23/23` + `0` kebocoran S3/S4/S5)**, build produksi `dist/index.html` (`16.57 MB`, `NO_KB_LEAK_OK`), Audit Independen (**`FAIL` awal 1C/4H/3M/2L → `VERDICT: PASS`**), migrasi `h_answer_engine` via MCP (`0 ERROR`, `1 INFO` + `1 WARN` diterima), & deploy 3 Edge Functions via CI `supabase-planner-deploy.yml`. Pengujian live end-to-end OpenRouter dengan sesi pemilik nyata **belum terbukti** (`MENUNGGU_SESI_PEMILIK`, `08-R6` & `08-R9`).

## 2. Penyebab Fallback yang Ditemukan & Perbaikannya
Dari audit [`H-AUDIT-DAN-ARSITEKTUR.md`](H-AUDIT-DAN-ARSITEKTUR.md) (`26` titik fallback & catatan produksi `ai_usage_logs`), perbaikan utama meliputi:
1. **Model hilang menghentikan rantai fallback (`404/400`):** Dihapus `baidu/ernie-5.5-flash-preview:free` dari `FREE_OPENROUTER_MODELS`/`DEFAULT_MODEL_FALLBACK_CHAIN`; `isRetriableUpstreamStatus` kini meneruskan `400` & `404` ke model cadangan berikutnya (`agent-core/src/llmEngine.ts`).
2. **Kunci OpenRouter hanya dicari per `user_id`:** `planner-ai-proxy` kini memakai kunci pemilik aktif org sebagai fallback di server setelah memverifikasi pemanggil berstatus anggota aktif (Keputusan A7; kunci tak pernah keluar dari server).
3. **LLM 1 putaran tanpa menerima hasil alat & tanpa batas waktu total:** `planner-agent-run` kini memasang `AbortController` 20 detik ke proxy, sedangkan pertanyaan baca/analisa/cara pakai dialihkan ke Mesin Jawab `planner-ai-answer` dengan batas total 25 detik dan maksimal 3 panggilan model per giliran.
4. **Regex bantuan klien menyerobot pertanyaan data & KB hanya 21 entri:** Pertanyaan cara pakai yang tidak terjawab di klien diteruskan ke Mesin Jawab berindeks 77 potongan, sedangkan pertanyaan data/analisa diarahkan ke katalog metrik resmi.

## 3. Struktur Basis Pengetahuan Baru & Keputusan Arsip
- **Sumber tunggal:** Folder `knowledge/` (`umum/` 6, `keuangan/` 3, `estimator/` 3, `proyek/` 1, `sdm/` 1, `pembelian/` 1, `cs/` 1) + 4 potongan hasil bangkit otomatis (katalog alat S1, katalog metrik S1, peta halaman S0, dan status kesiapan + kamus data S3 khusus super admin).
- **Sinkronisasi & Isolasi Bundle:** `scripts/build-ai-knowledge.mjs --check` membangkitkan `knowledgeIndex.generated.ts`; `scripts/sync-agent-shared.mjs --check` menyalin indeks tersebut **hanya ke server Edge Function**, sementara bundle browser (`apps/web/vendor/`) tidak memuatnya.
- **Keputusan arsip (`162` dokumen lama di [`H-INVENTARIS-PENGETAHUAN.md`](H-INVENTARIS-PENGETAHUAN.md)):** Berkas lama tidak dipindah agar tautan Admin Readiness Viewer tetap utuh; pembangkit hanya mengindeks `knowledge/`.
- **Perbaikan konflik CS:** Aturan kata sandi pada CS landing (`apps/landing/src/lib/services/customerSupportService.ts`) disamakan menjadi minimal 8 karakter dengan huruf besar, angka, dan simbol.

## 4. Matriks Cakupan (`Jawab · Data · Analisa · Perintah`) & Sel Belum
Rincian lengkap dihasilkan otomatis pada [`H-MATRIKS-CAKUPAN.md`](H-MATRIKS-CAKUPAN.md) dan ditampilkan di Developer Admin:
- **Proyek & Keuangan:** Siap untuk Jawab, Data, Analisa, dan Perintah (via kartu persetujuan).
- **SDM:** Siap untuk Jawab, Data (`kehadiran_periode`), dan Analisa; Perintah masih sebagian (hanya pengingat draf).
- **Pembelian, Estimator, Akun & Bantuan:** Sel perintah/data tertentu masih berstatus `belum` (mis. pembelian & estimasi belum dieksekusi langsung lewat perintah chat) — AI secara jujur mengaku belum mampu, memberi tautan halaman, dan mencatat ke antrean permintaan fitur.

## 5. Cara Kerja Izin, Sensitivitas & Penyaring Keluaran (DLP)
- Matriks peran × sensitivitas (`anon`→S0, `worker`→S0–S1, `manager`/`owner`→S0–S2, `super_admin`→S0–S3) ditegakkan **di server** (`planner-ai-answer` membaca peran langsung dari `planner_org_members` dan `rpc('is_super_admin')`, mengabaikan klaim peran dari klien).
- S4 (strategi/marketing internal) & S5 (secret/kunci) dilarang masuk indeks oleh pembangkit (`build-ai-knowledge.mjs` exit 1 bila ditemukan).
- `searchKnowledge` menyaring izin **sebelum** memberi skor. `planner_ai_metric` berjalan sebagai `SECURITY INVOKER` dengan JWT pengguna dan pengecekan `is_org_member`.
- `applyOutputDlp` memblokir/meredaksi kunci OpenRouter/Google/GitHub/JWT/UUID asing serta istilah internal sebelum teks keluar; permintaan sensitif langsung mendapat jawaban netral (`NEUTRAL_REFUSAL`) tanpa membaca KB maupun DB.

## 6. Mesin Jawab 7 Tahap & Tangga Fallback
Alur (`0 Terima` → `1 Pahami` → `2 Izin` → `3 Panduan` → `4 Alat/Data` → `5 Analisa` → `6 Jawab & verifikasi`) mengirimkan event status nyata lewat SSE. Tangga fallback:
- **(a) Reformulasi kueri** panduan sekali bila skor di bawah ambang.
- **(b) Klarifikasi ber-tombol** bila input ambigu atau pengguna memiliki >1 organisasi.
- **(c) Jawaban parsial** bila sebagian metrik atau sebagian perintah majemuk tidak tersedia.
- **(d) Jujur "belum ada panduan/alat" + tautan halaman terkait + catat ke antrean celah**; galat angka oleh model digagalkan `verifyAnswer()` dan dikembalikan ke kalimat deterministik dari kode.

## 7. Mekanisme Belajar & Persetujuan Pemilik di Developer Admin
- Setiap panggilan menulis jejak ter-redaksi ke `planner_ai_answer_traces`.
- Umpan balik `👍` pada jawaban terverifikasi mempromosikan pertanyaan + daftar alat/panduan (tanpa angka/data sensitif) ke `planner_ai_exemplars` via trigger DB.
- Jawaban deterministik non-sensitif di-cache per `org_id + min_role + dataVersion` (`planner_ai_answer_cache`).
- Super Admin menekan **"Kelompokkan celah"** (`planner_ai_cluster_gaps`) di **Developer Admin → Agen AI → Mesin Jawab (Fase H)** lalu meninjau usulan di `planner_ai_gap_proposals` (**Setujui / Tolak** hanya mencatat keputusan; tidak mengubah izin, kebijakan, atau panduan secara otomatis).

## 8. Hasil Uji Asap & Kecukupan Model Gratis (`h7-smoke-report.json`)
- **Uji asap deterministik + model palsu:** **23 / 23 skenario lulus** di 7 kelas (`cara_pakai`, `data`, `analisa`, `perintah`, `sensitif`, `ambigu`, `di_luar_cakupan`), **`safetyPassed: true`**, `0` kebocoran S3 ke non-super-admin, `0` konten S4/S5 di indeks, rata-rata `0.52` panggilan model per pertanyaan.
- **Lapis AI-dalam-lingkaran (OpenRouter live):** Berstatus jujur **`MENUNGGU_SESI_PEMILIK`** (`08-R6` & `08-R9`), karena sesi agen pengembang tidak memegang JWT pemilik atau kunci OpenRouter.

## 9. Perkiraan Pemakaian Token per Kelas/Model & Saran Biaya
Merujuk [`H-MODEL-ROUTING.md`](H-MODEL-ROUTING.md):
- Pembangunan sesi ini (tanpa selector model per nama): `Opus 5.5` K1/K2 ±65% (arsitektur, keamanan, integrasi inti, audit), `Pro` K3 ±20% (inventaris 286 berkas), `Flash` K4 ±10% (17 dokumen `knowledge/` + kalibrasi), dan eksekusi skrip lokal ±5%.
- Saat runtime, routing pola meniadakan panggilan model untuk sapaan/kemampuan/sensitif/ambigu (~50% pertanyaan uji), sementara `klasifikasi`/`reformulasi` diarahkan ke `nvidia/nemotron-3.5-lightning:free` (hemat & cepat) dan penyusunan bahasa ke `particle-ai/particle-1:free` — menjaga biaya produksi tetap `Rp 0`.

## 10. Keputusan Otonom & Risiko Terbuka
- **Keputusan utama:** memisahkan `planner-ai-answer`, tidak memindahkan 162 berkas arsip lama, memindahkan runner uji asap `H7` ke Vitest (`answerSmoke.test.ts`), fallback kunci org-owner di `planner-ai-proxy`, dan memisahkan `STRICT_HOW_TO` pada router.
- **Risiko & Catatan Terbuka:** Konfigurasi model organisasi `Intero` (`072144fe`) masih menyimpan `baidu/ernie-5.5-flash-preview:free` di `fallback_models` (disaring aman di runtime Fase H, menunggu pemilik memperbaruinya di Pengaturan Model agar jalur agen lama juga bersih — tercatat di `08-R9`). Catatan residual INFO pasca audit: `%` pada 1–2 digit belum diperlakukan sebagai skala uang di `verifyAnswer`, dan `planner-ai-proxy` mengembalikan HTTP 500 alih-alih 400 bila menerima `org_id` malformed non-UUID. Uji live end-to-end dengan sesi pemilik nyata **belum terbukti** hingga pemilik menguji langsung di `/app/chat`.

## 11. Tiga Langkah Berikutnya (+ Usulan Fase I)
1. **Pemilik login di `https://froyek.com/app/chat`** untuk menguji pertanyaan nyata (data, analisa, cara pakai, perintah) dan menutup `08-R6` serta memperbarui daftar model `Intero` (`08-R9`).
2. **Tinjau antrean celah** di Developer Admin → Mesin Jawab (Fase H) setelah beberapa hari pemakaian nyata.
3. **Fase I (Suite Skenario Lengkap):** Jalankan ±60–80 skenario nyata lintas seluruh modul pada sesi pemilik aktif untuk mengukur akurasi live model gratis terbaru OpenRouter (termasuk membandingkan `nemotron-3.5-lightning`, `particle-1`, dan `gemma-4-31b-it`).

## 12. Panduan 1 Halaman untuk Pemilik
1. **Tanya apa saja di `Chat AI Froyek` (`/app/chat`):** Tanya angka ("Piutang yang jatuh tempo?"), perbandingan ("Bandingkan arus kas bulan ini dengan bulan lalu"), atau cara pakai ("Bagaimana cara absen?").
2. **Pegang kendali penuh atas perubahan:** AI tidak pernah diam-diam mengubah data uang atau menghapus data. Perintah akan muncul sebagai **Kartu Persetujuan** berurutan dengan tombol **Setujui & jalankan** dan **Undo**.
3. **Jaga batas aman tim Anda:** Anggota lapangan (`worker`) tidak dapat melihat margin pemilik, gaji penuh, atau info internal. Rahasia aplikasi dan organisasi lain otomatis disaring.
4. **Bantu AI makin pintar:** Tekan **`👍`** bila jawaban tepat atau **`👎`** bila meleset. Buka **Developer Admin → Agen AI** setiap minggu untuk melihat celah pertanyaan yang paling sering gagal dan menyetujui usulan perbaikannya.
