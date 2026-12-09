# H-02 — Inventaris dokumen pengetahuan (K3, read-only)

**Tujuan:** Daftar semua dokumen/konten yang bisa menjadi "pengetahuan aplikasi" bagi AI, dengan keputusan pertahankan/gabung/arsipkan/perbarui.

**Root repo:** `/Users/user/.gemini/antigravity/brain/cc2ac04b-2412-4f6c-b942-392d9142b5b0/scratch/fase-h`

**Input (cari dengan `find`/`grep`, baca hanya judul + 30 baris awal per berkas):**
- `docs/**/*.md` (kecuali `docs/agent/uji/**`), `AGENTS.md`, `README*.md` modul, `agent-core/src/appKnowledgeBase.generated.ts`, `scripts/sync-app-knowledge.mjs`
- `data/readiness/froyek-readiness.json` (struktur saja), `agent-core/sops/**` atau folder SOP YAML bila ada
- Konten bantuan/FAQ/tour di `apps/web/src/**` (cari `faq`, `helpContent`, `tour`, `panduan`, `knowledge`, `customerSupport`), `apps/landing/src/**` (FAQ landing)
- Folder CS AI / edge `stay-ai`, `ai-user-coach` (hanya catat apa isinya)

**Batasan:** read-only. Tandai dokumen yang memuat strategi/marketing internal, info super admin, atau secret sebagai sensitivitas tinggi (S3–S5) — JANGAN kutip isi rahasia.

**Definisi selesai:** tulis `docs/agent/handoff/out/H-02-hasil.md`:
1. Tabel: path, judul, modul (proyek/keuangan/sdm/pembelian/cs/estimator/umum/internal), jenis (cara_pakai|panduan_fitur|kebijakan_batas|skema_data|glosarium|faq|contoh_pertanyaan|playbook|laporan_dev|audit), audiens usulan, sensitivitas usulan S0–S5, tanggal/versi bila ada, status (mutakhir/usang/duplikat/bertentangan), keputusan (pertahankan|gabung→target|arsipkan|perbarui).
2. Daftar duplikat & konflik (pasangan berkas + inti konflik).
3. Sumber kebenaran yang bisa dipakai pembangkit otomatis (registry alat, rute `AppShell.tsx`, skema DB migrasi, readiness json), dengan path.
4. Rekomendasi satu lokasi sumber kebenaran (mis. `knowledge/`) dan alasannya.

**Keluaran ke orchestrator:** ringkasan ≤10 baris (jumlah dokumen per keputusan). Batas: ±50 pemanggilan alat.
