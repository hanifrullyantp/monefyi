# SOP Kesiapan & Penilaian Jujur Ekosistem Froyek.com

Dokumen ini menjadi panduan wajib bagi seluruh agent AI di chat baru maupun developer manusia saat mengerjakan perbaikan, fitur baru, audit, atau upgrade pada bagian mana pun dari aplikasi **Froyek.com**.

## Sumber Kebenaran Tunggal (*Single Source of Truth*)

1. **Ledger Terstruktur (Skor, Graf Dinamis, Relasi & Konteks Dokumen):** [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json)
2. **Dokumen Analisa per Bagian:** [`docs/readiness/modules/`](./modules/) (`01` s.d. `07` + modul baru)
3. **Skrip Sinkronisasi, Diagram Dinamis & Bundler Dokumen:** [`scripts/sync-readiness.mjs`](../../scripts/sync-readiness.mjs)
4. **Ringkasan Auto-Generated:** [`docs/readiness/READINESS-SUMMARY.md`](./READINESS-SUMMARY.md)
5. **Tampilan Admin Helicopter View:**
   - Di App SuperAdmin: `/admin` → tab **"Helicopter & Kesiapan"** (`apps/web/src/components/admin/AdminHelicopterReadinessTab.tsx`)
   - Di Landing Admin (`froyek.com/admin`): `/admin/readiness` (`apps/landing/src/app/admin/readiness/page.tsx`)

---

## Langkah 0 — READ-FIRST (Wajib Sebelum Coding / Planning)

Sebelum menyentuh kode:
1. Baca [`data/readiness/froyek-readiness.json`](../../data/readiness/froyek-readiness.json) dan dokumen modul terkait di `docs/readiness/modules/`.
2. Tinjau `relations[]` dan `contextualDocs[]` agar perubahan menjaga kompatibilitas antar-modul dan tidak memutus alur yang sudah stabil.

---

## Rubrik & Aturan Anti-Penggelembungan Nilai

Nilai setiap modul dihitung deterministik oleh `scripts/sync-readiness.mjs` (termasuk normalisasi bobot otomatis bila jumlah modul bertambah):
- **Stabilitas Runtime (`25%`)**: bebas crash, error UI/API, dan infinite loop.
- **Akurasi Data & Logika (`25%`)**: kebenaran perhitungan angka (RAB, RAP, laba/rugi, geometri, AI tanpa mengarang angka).
- **Kelengkapan Fitur Alur (`20%`)**: seluruh langkah utama end-to-end berjalan tanpa dead button.
- **Keamanan & Kesiapan Deploy (`15%`)**: RLS DB, autentikasi, secrets, migrasi SQL, dan status live produksi.
- **Pengujian Otomatis (`15%`)**: cakupan & kelulusan unit/integrasi/E2E test.

### Aturan Pembatas Blocker (*Honest Blocker Cap*)
- Jika sebuah bagian masih memiliki **≥ 2 blocker berlabel `KRITIS`**, skor bagian tersebut **dibatasi maksimal `52 / 100`** (`INDIKATIF_BETA` atau `BELUM_LAYAK`).
- Jika memiliki **1 blocker `KRITIS`**, skor dibatasi **maksimal `74 / 100`** (`SIAP_TERBATAS`).
- Aturan yang sama berlaku pada skor ekosistem: **≥ 2 blocker `KRITIS` membatasi skor maksimal `52 / 100`**, sedangkan **1 blocker `KRITIS` membatasi skor maksimal `74 / 100`**.
- Status **`SIAP_PAKAI` (`≥ 80`)** hanya boleh tercapai jika `0` blocker `KRITIS` terbuka.
- Perubahan DB/Edge Function/domain publik yang baru dibuat lokal **wajib tetap di `remainingItems`** sampai benar-benar di-deploy & terverifikasi di produksi.

---

## Ekspansi Dinamis (Saat Menambah Fitur / Hubungan / Dokumen Baru)

Jika pekerjaan di luar cakupan 7 modul awal:
1. **Modul baru:** Buat `docs/readiness/modules/XX-<slug>.md`, lalu tambahkan modul baru ke `modules[]` (dalam `stageGroup` `"extensions"` atau yang relevan). Bobot akan otomatis dinormalisasi.
2. **Hubungan baru:** Tambahkan objek ke `relations[]` (`id`, `from`, `to`, `kind`: `"flow" | "sync_2way" | "feedback" | "foundation"`, `label`, `protocol`, `description`).
3. **Dokumen baru:** Daftarkan path file `.md` ke `contextualDocs[]` (atau `globalDocs[]`) agar otomatis ikut dibundel oleh `sync-readiness.mjs` ke dalam Viewer Dokumen Kontekstual di Admin Dashboard.

---

## Checklist Penutup Wajib Agent

1. Perbarui `docs/readiness/modules/XX-*.md` dengan bukti kode, file, & hasil verifikasi nyata.
2. Perbarui `data/readiness/froyek-readiness.json` (`doneItems`, `remainingItems`, `subScores`, `relations`, `contextualDocs`, `agentHistory`, `updatedAt`, `updatedBy`).
3. Jalankan dan pastikan exit `0`:
   ```bash
   node scripts/sync-readiness.mjs
   node scripts/sync-readiness.mjs --check
   ```
