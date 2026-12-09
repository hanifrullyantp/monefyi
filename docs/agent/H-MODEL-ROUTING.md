# H-MODEL-ROUTING — Kalibrasi & Pembagian Model Fase H (H0b)

**Tanggal:** 2026-12-09 · **Penilai:** Orchestrator (Opus 5.5) · **Brief baku:** [`handoff/H-00b-kalibrasi.md`](handoff/H-00b-kalibrasi.md)

## Keterbatasan alat (jujur)
Alat sub-agen di sesi ini **tidak bisa memilih model per nama** (Sonnet 5.5, Gemini carbon, neon high/medium). Pilihan yang tersedia: `inherit` (= model sesi, Opus 5.5), `pro`, `flash`, `flash_lite`. Karena itu kalibrasi dilakukan pada ketiga tingkat yang bisa dipanggil, dan paket siap-tempel untuk model bernama disiapkan di `handoff/PAKET-*.md` bila pemilik ingin menjalankannya di sesi model lain.

## Hasil kalibrasi (3 tugas mini, rubrik: benar · patuh aturan · hemat)

| Tingkat | T1 front-matter | T2 migrasi RLS | T3 perbaiki fungsi | Catatan | Skor /9 |
|---|---|---|---|---|---|
| `pro` | ✅ lengkap, sumber 11 path, ringkasan paling awam; memilih `S3/super_admin` (dapat dipertahankan: saklar flag ada di Developer Admin) | ✅ idempoten, RLS, cabut anon/PUBLIC/authenticated lalu grant minimal, `auth.uid() IS NOT NULL` ekstra, 2 indeks | ✅ benar & ringkas | Paling teliti; sedikit lebih panjang | 9 |
| `flash` | ✅ lengkap, sumber 11 path; `jenis: kebijakan_batas` kurang tepat (seharusnya `panduan_fitur`) | ✅ benar, 1 indeks, cabut anon/PUBLIC | ✅ benar & ringkas | Cepat, akurat; sedikit salah klasifikasi | 8 |
| `flash_lite` | ⚠️ valid tapi sumber hanya 1 path, `pemilik` dikarang ("Tim Frontend Froyek") | ✅ benar (tanpa indeks), kutip nama kebijakan | ✅ benar (sedikit verbose) | Cukup untuk tugas mekanis; jangan untuk klasifikasi sensitivitas | 7 |

Token per tugas tidak dilaporkan oleh alat; perkiraan relatif: `flash_lite` < `flash` < `pro` < `inherit`.

## Tabel routing Fase H (kenyataan setelah kalibrasi)

| Kelas | Contoh tugas | Model diminta pemilik | Model yang dipakai di sesi ini | Porsi perkiraan |
|---|---|---|---|---|
| K1 Kritis | arsitektur mesin, desain izin & sensitivitas, konflik panduan, audit akhir | Opus 5.5 | `inherit` (Opus 5.5) — orchestrator + auditor independen | ±25% (lebih besar dari target 15% karena K2 juga di sini) |
| K2 Implementasi inti | edge pipeline, migrasi, service, tes | Sonnet 5.5 | `inherit` (Sonnet tidak bisa dipilih) — dikerjakan orchestrator langsung | ±40% |
| K3 Baca/ringkas besar | inventaris & klasterisasi dokumen | Gemini carbon | `pro` | ±20% |
| K4 Kode/teks menengah | manifest alat, front-matter, glosarium, fixture | neon high | `flash` | ±10% |
| K5 Mekanis | lint, format, skrip, screenshot | neon medium | `flash_lite` atau skrip lokal | ±5% |

**Aturan eskalasi:** gagal 2 kali di tingkat murah → naik satu tingkat. Klasifikasi sensitivitas (S2–S5) selalu ditinjau K1, tidak pernah diputus `flash_lite`.
