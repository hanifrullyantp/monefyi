# H-AUDIT-DAN-ARSITEKTUR — Penemuan, Penyebab Fallback & Keputusan Arsitektur (H0)

**Tanggal:** 2026-12-09 · **Basis:** `origin/main` `f869cdf9` → branch `feat/fase-h-mesin-jawab`
**Bukti rinci:** [`handoff/out/H-01-hasil.md`](handoff/out/H-01-hasil.md) (audit mesin, 26 titik fallback berpath:baris) · [`H-INVENTARIS-PENGETAHUAN.md`](H-INVENTARIS-PENGETAHUAN.md) (286 berkas) · [`H-MODEL-ROUTING.md`](H-MODEL-ROUTING.md)

---

## 1. Kondisi sekarang (ringkas)

- **Jalur chat:** `FroyekChatWorkspace` → `runChatCommand` (router regex di klien, 9 cabang) → `sendAgentChatMessage` → edge `planner-agent-run` → `planner-ai-proxy` → OpenRouter.
- **Cara LLM dipakai:** LLM hanya dipanggil **sekali**, dan hasil alat **tidak pernah** dikembalikan ke LLM.
- **Basis pengetahuan:** 21 entri, hanya ada di klien, tanpa field peran/sensitivitas. Isinya ikut ter-bundle ke browser.
- **Tool registry:** 14 alat. SOP merujuk 18 alat lain yang tidak terdaftar, dan untuk alat tak dikenal itu `executeDbTool` mengembalikan "success" palsu.
- **Produksi (read-only, 2026-12-09):**
  - Baru ada 2 pesan chat dan 3 sesi. **Belum ada log pertanyaan yang cukup untuk statistik — ini celah;** jejak terstruktur dibuat di H6.
  - `ai_usage_logs` berisi 15 baris dan 10 di antaranya gagal: `http_404` (47 dtk), `http_502`, `gemini-2.0-flash` 404/429. Panggilan yang berhasil butuh 4,5–20 dtk.
  - Rantai model Intero memuat `baidu/ernie-5.5-flash-preview:free`, model yang **sudah tidak ada** di katalog OpenRouter.
  - Model primer adalah yang terbesar dan terlambat (`nemotron-3-ultra-550b`) dan muncul dobel di daftar fallback.

## 2. Penyebab fallback "tidak tahu" (prioritas)

| # | Kelas | Bukti | Dampak | Perbaikan Fase H |
|---|---|---|---|---|
| 1 | `model_gagal_kuota` (rantai putus) | 404/400 tidak di-retry (`llmEngine.ts:324-326`); model hilang tetap ada di rantai | Jawaban menjadi "Eksekusi fallback: 404…" | H3: rantai lanjut pada 400/404, buang model yang tak ada di katalog, router murah (`lightning`) |
| 2 | `timeout_edge` | 5 model × 2 percobaan × 45 dtk tanpa tenggat total | Edge dibunuh → galat mentah | H3: tenggat total 25 dtk, per panggilan 12 dtk, maks 2 model |
| 3 | `router_salah_kelas` / `regex_tidak_cocok` | Regex bantuan menyerobot pertanyaan data (`chatCommandEngine.ts:245-249`) | "Saya belum punya panduan…" untuk pertanyaan data | H3: router bertingkat di server (pola → klasifier → model) |
| 4 | `tidak_ada_panduan` | KB 21 entri, skor <4 → fallback | Pertanyaan cara pakai tak terjawab | H1: basis pengetahuan dibangkitkan dari registry/rute/skema/readiness |
| 5 | `konteks_hilang` (1 putaran) | Hasil alat tak diumpankan ke LLM; tanpa riwayat | Jawaban generik "akan saya cari dulu" | H3: Alat/Data → bukti terstruktur → Analisa |
| 6 | `konteks_hilang` (kunci per user) | Kunci dicari per `user_id` (`planner-ai-proxy:593-598`) | Anggota non-pemilik selalu "kunci belum diatur" | H3: fallback ke kunci org pemilik (di server, kunci tak pernah ke klien) |
| 7 | `alat_tidak_ada` | 18 alat SOP tidak terdaftar → "success" palsu | Laporan palsu | H5: alat tak dikenal = galat jujur + catat permintaan fitur |
| 8 | Observabilitas | Kegagalan LLM dikirim HTTP 200 `ok=true` | Galat tersamar jadi jawaban | H3/H6: status + jejak + tangga fallback |
| 9 | `konteks_hilang` (multi-org) | Pengguna di >1 org ditolak 409 | Gagal total | H3: org dipilih klien lalu divalidasi keanggotaan di server |
| 10 | `izin` (panduan) | Tidak ada penegakan sensitivitas panduan di server; KB ikut ke bundle browser | Risiko bocor bila dokumen sensitif ditambahkan | H1/H2: indeks server ber-sensitivitas; klien hanya S0–S1 |

## 3. Lokasi dokumen

Dari 286 berkas: 80 dipertahankan, 18 digabung, 162 diarsipkan, 26 diperbarui. Rinciannya ada di [`H-INVENTARIS-PENGETAHUAN.md`](H-INVENTARIS-PENGETAHUAN.md). Celah terbesar:
- Modul **pembelian** tidak punya dokumen sama sekali.
- Panduan harian **sdm** belum ada.
- FAQ landing bertentangan dengan Chat AI Fase G.
- Ada dua basis CS (web vs landing) dengan aturan password yang berbeda.

## 4. Keputusan arsitektur (konteks → opsi → pilihan → alasan)

**A1. Lokasi mesin jawab**
- Konteks: `planner-agent-run` (968 baris) terikat pada SOP/eksekusi; `chatCommandEngine.ts` (1.503 baris) berjalan di klien.
- Opsi: (a) memperluas `planner-agent-run`, (b) membuat fungsi edge baru yang modular, (c) tetap di klien.
- **Pilihan: (b)** — fungsi edge baru `planner-ai-answer`. Logika murninya ada di `agent-core/src/answer/*` dan disinkronkan ke `_shared/agent/answer/`.
- Alasan: batas izin harus di server, setiap tahap bisa diuji di Vitest, dan jalur SOP/eksekusi yang sudah teruji tidak disentuh. Perintah tulis tetap memakai prepare/commit dan kartu persetujuan yang ada (tidak ada jalur eksekusi baru).

**A2. Batas waktu dan tugas panjang**
- Pilihan: jawaban interaktif ≤ 25 dtk total, dengan status dikirim lewat **SSE** (status nyata per tahap). Tugas panjang (scan/rencana/eksekusi) tetap memakai jalur latar belakang yang ada (`planner-agent-plan`/`execute-plan`), status via baris DB + Realtime.
- Alasan: batas wall-clock edge; model gratis lambat.

**A3. Pencarian pengetahuan**
- Opsi: (a) embedding/pgvector, (b) leksikal BM25 di kode atas indeks yang dibangkitkan, (c) `tsvector` di DB.
- **Pilihan: (b)** — indeks berpotongan dengan metadata audiens/sensitivitas/modul. Saring izin dulu, baru beri skor.
- Alasan: korpusnya ratusan potongan, deterministik, tanpa biaya, tanpa latensi DB. Embedding hanya bila uji asap membuktikan perlu.

**A4. Pemisahan bundle**
- Pilihan: indeks server memuat S0–S3. S4 (strategi/marketing internal) **tidak diindeks** sama sekali; S5 (secret) dilarang dan diperiksa pembangkit (gagal bila ada pola kunci). Bundle klien hanya S0–S1.
- Alasan: model tidak pernah menerima dokumen yang tidak boleh dilihat penggunanya, dan peramban tidak pernah memuat materi S2+.

**A5. Jejak & belajar**
- Pilihan: tabel baru ber-RLS: `planner_ai_answer_traces`, `planner_ai_gap_proposals` (status `menunggu_persetujuan` → hanya super admin yang menyetujui), `planner_ai_exemplars`, `planner_ai_answer_cache`. Retensi jejak 90 hari; teks pertanyaan disimpan setelah redaksi DLP.

**A6. Lapisan semantik (analisa)**
- Pilihan: katalog metrik resmi di `agent-core/src/answer/semanticMetrics.ts` (definisi, rumus, sumber). Eksekusi lewat RPC `SECURITY INVOKER` read-only yang org-scoped (`planner_ai_metric_*`) dengan `LIMIT` + `statement_timeout`, dipanggil memakai **JWT pengguna**. LLM hanya memilih metrik, filter, dan periode.

**A7. Kunci model**
- Pilihan: proxy mencoba kunci milik pengguna dulu. Bila tidak ada, proxy memakai kunci pemilik org untuk anggota aktif org itu (diverifikasi di server). Kunci tidak pernah dikirim ke klien atau log.
- Risiko: biaya ditanggung pemilik → mitigasi: rantai default hanya model `:free` + kuota harian yang ada.
