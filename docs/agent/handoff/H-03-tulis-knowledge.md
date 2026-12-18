# H-03 — Tulis dokumen kanonik `knowledge/` (K4)

**Tujuan:** Membuat dokumen pengetahuan aplikasi Froyek ber-front-matter yang menjadi satu sumber kebenaran untuk Chat AI (GM + CS).

**Root repo:** `/Users/user/.gemini/antigravity/brain/cc2ac04b-2412-4f6c-b942-392d9142b5b0/scratch/fase-h` — tulis HANYA di folder `knowledge/` (jangan sentuh berkas lain).

**Input (baca per rentang, maks ±120 baris per berkas):**
- Sumber yang ditandai "gabung→knowledge/…" di `docs/agent/H-INVENTARIS-PENGETAHUAN.md` (bagian 1 & 2; cari dengan `grep "gabung→knowledge"`).
- `agent-core/src/appKnowledgeBase.generated.ts` (21 entri yang sudah ada — pindahkan isinya ke dokumen yang sesuai).
- Rute/halaman: `apps/web/src/components/AppShell.tsx`, `apps/web/src/components/Layout.tsx` (menu sidebar), `apps/web/src/lib/chat/pageContextRegistry.ts`.
- Untuk pembelian & SDM: `agent-core/src/purchasingAgent.ts`, `agent-core/src/hrAgent.ts` (ringkas apa yang bisa dilakukan aplikasi, bukan kode), halaman `apps/web/src/pages/HrEmployees.tsx`, `WorkerDashboard.tsx` bila ada.

**Format setiap berkas (WAJIB, diperiksa skrip):**
```markdown
---
id: <kebab-case unik>
judul: <judul awam>
modul: proyek|keuangan|sdm|pembelian|cs|estimator|umum
jenis: cara_pakai|panduan_fitur|kebijakan_batas|glosarium|faq|contoh_pertanyaan|playbook
audiens: umum|pengguna_org|owner_org|admin_org|super_admin
sensitivitas: S0|S1|S2|S3
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran: [<path kode/berkas yang membuktikan isi>]
status: aktif
pemilik: tim-produk
rute: [</app/...>]           # halaman terkait, boleh kosong []
kata_kunci: [<5–12 kata/sinonim bahasa sehari-hari>]
---

## <Bagian 1>
...
```
- Setiap bagian `##` harus mandiri (dipotong per bagian untuk pencarian), 40–250 kata, bahasa Indonesia sehari-hari, langkah bernomor untuk cara pakai, sebut nama menu persis seperti di UI.
- DILARANG: memasukkan harga/strategi marketing internal, info super admin/admin platform, nama tabel DB, secret/kunci/URL internal, nama intent mesin (snake_case). Jangan mengarang fitur — bila tidak yakin fitur ada, jangan tulis.

**Daftar berkas (minimal):**
1. `knowledge/umum/memulai-froyek.md` (cara_pakai, S0) — login, onboarding pemilik/anggota, menu utama.
2. `knowledge/umum/chat-ai-cara-pakai.md` (cara_pakai, S1) — chat, @mention, perintah `/`, kartu persetujuan, Undo, mode hanya menjawab, Scan & perbaiki.
3. `knowledge/umum/glosarium-istilah-awam.md` (glosarium, S0).
4. `knowledge/umum/kamus-angka-beranda.md` (panduan_fitur, S1) — arti angka di beranda.
5. `knowledge/umum/kesehatan-bisnis-dan-rapikan-data.md` (panduan_fitur, S2, owner_org).
6. `knowledge/proyek/kelola-proyek.md` (cara_pakai, S1) — buat proyek, progres, RAP, Gantt, foto/lampiran.
7. `knowledge/keuangan/catat-transaksi-dan-kas.md` (cara_pakai, S1).
8. `knowledge/keuangan/piutang-hutang-tagihan.md` (cara_pakai, S2, owner_org).
9. `knowledge/keuangan/peran-dan-tutup-bulan.md` (panduan_fitur, S2, owner_org).
10. `knowledge/sdm/absensi-kasbon-gaji.md` (cara_pakai, S1).
11. `knowledge/pembelian/permintaan-dan-pesanan-pembelian.md` (cara_pakai, S1).
12. `knowledge/estimator/panduan-estimator.md` (cara_pakai, S1).
13. `knowledge/cs/akun-login-langganan.md` (faq, S0) — reset password (cek aturan panjang password di kode `apps/web` — cari `minLength`/`password.length`), ganti paket (tanpa angka harga), hubungi bantuan.
14. `knowledge/umum/batas-kemampuan-ai.md` (kebijakan_batas, S0) — apa yang AI tidak lakukan: kirim pesan ke pihak ketiga otomatis, transfer uang, hapus data, akses org lain, CCTV, WhatsApp tidak resmi; cara menolak sopan.
15. `knowledge/umum/contoh-pertanyaan.md` (contoh_pertanyaan, S0) — 40 contoh pertanyaan per modul.

**Definisi selesai:** ≥15 berkas, semua front-matter valid sesuai format; tidak ada kata terlarang di atas. Ringkasan ≤10 baris: jumlah berkas, jumlah bagian `##`, sumber yang digabung.
