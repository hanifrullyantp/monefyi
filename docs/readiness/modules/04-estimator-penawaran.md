# 04 · Estimator Penawaran & Pipeline Sales

- **Route / Permukaan:** `/app/estimator`
- **Lokasi Kode:** `apps/web/src/pages/estimator/`, `apps/web/src/components/estimator/`, `apps/web/src/services/estimatorService.ts`, `apps/web/src/services/rabService.ts`
- **Bobot Ekosistem:** `13%`
- **Skor Terkini:** **92 / 100** (`SIAP_PAKAI`) · Target: `95 / 100`
- **Sumber Bukti:** `docs/audit/rab-upload/LAPORAN.md` · `docs/audit/rab-92/LAPORAN-AKHIR.md` · `docs/audit/rab-92/F7-PRODUKSI.md` · `docs/audit/AUDIT-KESIAPAN-RAB-KOMERSIAL-2026-12-06.md` · `FIX_FINAL_REPORT.md` · `docs/plans/FROYEK-3D-ARCHITECT-STUDIO.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 92 |
| Akurasi Data | 92 |
| Kelengkapan Fitur | 94 |
| Keamanan & Deploy | 86 |
| Pengujian Otomatis | 93 |

## Sudah Selesai & Terbukti
- **`04-D1` Tabel BOQ Estimator, margin %, diskon/bonus, termin DP/1–3/Pelunasan & 15+ template PDF + tanda tangan digital:** Lengkap dan dipakai operasional penawaran.
- **`04-D2` Jembatan 1-klik RAB -> Estimator & Launcher Studio 3D (Kabinet + Rumah Arsitek):** `rabService.test.ts` (6/6), `intero3dService.test.ts` (7/7), & `froyek3dBridge.test.ts` (2/2) lulus.
- **`04-D3` Gating UI & akses Estimator aman:** Tidak bocor ke pengguna tanpa lisensi.
- **`04-D4` Penutupan `04-R2` — Banner & Catatan Pengingat Indikatif Otomatis + Sinkronisasi Profil Komersial SE 47:** `QuotationRequest.meta` + `rabProjectToEstimationDraft` meneruskan overhead/profit/PPN RAB dan menyisipkan `[PERINGATAN INDIKATIF RAB]` beserta banner di `EstimatorForm.tsx` ketika RAB belum terkalibrasi penuh (`rabService.test.ts` `6/6` lulus).
- **`04-D5` Ringkasan Penawaran Klien & Kirim Persetujuan WhatsApp Aman (`feat/rab-perfect-90-plus`):** Menambahkan `buildRabShareSummary()` dan `buildWhatsAppShareUrl()` pada `rabService.ts` yang selalu menjaga tag `[PERINGATAN INDIKATIF RAB]` saat status indikatif, serta tombol *Salin Ringkasan Klien* dan *Kirim WA Persetujuan* langsung di banner `EstimatorForm.tsx`; terverifikasi oleh `rabService.test.ts` (`7/7` lulus).

## Belum Selesai / Blocker Terbuka
- **`04-R1` [RENDAH] Portal Persetujuan Klien Publik Bertoken Unik:** Fitur kirim ringkasan WhatsApp & salin teks klien sudah selesai (`04-D5`); tinggal menambahkan halaman portal tanda tangan klien publik dengan token unik & histori persetujuan.

## Riwayat Update Agent
- **2026-12-28 — Readiness Dev OS UI lokal (skor tetap):** Pipeline estimator/RAB dan status sambungan ditampilkan di Dev OS bersama bukti lokal. Typecheck Landing dan tes dashboard lulus; belum deploy.
- **2026-12-26 — Audit final Track E (92/100 tetap):** Web typecheck dan build lulus; full Vitest lulus 199/199 file dan 1.337/1.337 test dengan placeholder Supabase lokal. Placeholder hanya membuka koleksi unit test dan tidak menjadi bukti live atau deploy.
- **2026-12-26 — Rekonsiliasi baseline lokal (`92/100` tetap, belum deploy):** Perubahan Manager Workspace, daftar Estimator, jembatan Studio 3D, handoff, dan poster penawaran yang sudah ada di checkout release dicatat sebagai source lokal yang belum diverifikasi deploy. Tidak ada blocker portal persetujuan yang ditutup dan skor tetap `92/100`.
- **2026-12-23 — Implementasi lokal Unified Manager UM-01–UM-12 (`92/100` tetap, deployment terbuka):** `PROGRESS-UNIFIED-ECOSYSTEM.md` mencatat UM-05 Web `158/1047` setelah timeout awal 5s dan isolated exit 0, UM-06 Web `187/1274`, UM-09 Web typecheck exit 0 setelah `235.88s` serta focused `2 files / 7 tests`, UM-10 focused `7 tests` dan Web `190 files / 1288 tests`, serta UM-12 focused `8 tests` dan Web `191 files / 1296 tests`. Handoff config, Deno, live RLS, browser visual, deployment, dan integrasi WPC/kernel tetap terbuka; skor tidak berubah.
- **2026-12-14 — Perbaikan Tata Letak & Anti-Terpotong 10 Template PDF Invoice (`92/100` tetap):** Memperbaiki bug terpotongnya kolom kanan (`SUB TOTAL`, `TAX / PPN`, `TOTAL`, dan tanda tangan) di tepi kertas A4 pada seluruh 10 template PDF invoice (`greenpoly`, `innovagreen`, `atlasblue`, `bluepill`, `cardblue`, `navyorange`, `realestate`, `wellness`, `yellowblock`, `yellowcharcoal`) beserta `helpers.ts`, `shared.ts`, dan `proformaPdfTemplate.ts` dengan merender tabel 5 kolom `Rincian Termin Pembayaran` pada lebar penuh konten A4, meratakan batas kanan ringkasan total ke margin halaman, membatasi lebar kolom header alamat panjang, serta mendukung tanda tangan dua pihak lebar penuh. Terverifikasi oleh tes regresi koordinat `pdfjs-dist` (`pdfTemplates.test.ts` + `contractPdf.test.ts` + `kwitansiPdfContext.test.ts`: `3/3` file, `27/27` tes lulus termasuk skenario nominal miliaran Rupiah) dan inspeksi render PNG 10 template. Skor Modul `04` dijaga jujur tetap `92/100`.
- **2026-12-07 — Fase U7 Sinkronisasi Jalur Upload RAB & Korpus Berpersetujuan (`92/100` tetap):** Mendaftarkan `docs/audit/rab-upload/LAPORAN.md` ke `contextualDocs` Modul `04`. Jalur Upload RAB & analisa selisih (`F-U1` di `RabDetail` / `UploadRab`) berjalan terpisah tanpa memaksa opt-in korpus (`F-U2`), menjaga flag produksi `isRabEnabled() === false`, peringatan `[PERINGATAN INDIKATIF RAB]`, serta status `DRAFT_BELUM_DITINJAU_HUKUM` (**WAJIB DITINJAU PIHAK HUKUM sebelum rilis — UU PDP No. 27/2022**). Skor Modul `04` tetap `92/100` (`04-R1` `RENDAH`).
- **2026-12-06 — Fase F8 Final Audit & Sinkronisasi Laporan Akhir (`92/100` tetap):** Mendaftarkan `docs/audit/rab-92/LAPORAN-AKHIR.md` sebagai bukti final integrasi RAB→Estimator (status estimasi awal klien **LAYAK DENGAN SYARAT** dengan label `INDIKATIF`, `P10–P90`, dan `[PERINGATAN INDIKATIF RAB]`, sedangkan penawaran mengikat menunggu harga lokal *Harga Saya* + konfirmasi struktur). Skor Modul `04` tetap `92/100` (`04-R1` `RENDAH`).
- **2026-12-06 — Fase F7 Verifikasi Kejujuran UI/WhatsApp, Flag Produksi & Build `apps/web` (`92/100` tetap):** Mengonfirmasi integrasi `RabPage.tsx`, `rabService.ts` (`rabProjectToEstimationDraft`, `buildRabShareSummary`, `extractRabNoteHighlights`), `whatsappQuotationMessage.ts` (`buildWhatsAppQuotationMessage`), dan `whatsappEstimationPresets.ts` (`buildWhatsAppFollowUpMessage`) selalu menjaga `[PERINGATAN INDIKATIF RAB]` beserta kisaran `P10–P90` bila belum terkalibrasi penuh, serta `isRabEnabled()` default `false` (`apps/web/src/lib/rab.ts`). Verifikasi `apps/web` lulus penuh: `npm run typecheck`, `npm run build` (`dist/index.html 12,308.13 kB`, `3682` modul), dan `4/4` file (`23/23` tes: `rab.test.ts` `8/8`, `rabService.test.ts` `7/7`, `whatsappEstimationPresets.test.ts` `5/5`, `rabPriceService.test.ts` `3/3`). Skor Modul `04` tetap `92/100` (`04-R1` `RENDAH`).
- **2026-12-06 — Ringkasan Klien & Kirim WA Persetujuan (`88 -> 92/100`):** Menambahkan `buildRabShareSummary` + `buildWhatsAppShareUrl` pada `rabService.ts` dan tombol *Salin Ringkasan Klien* / *Kirim WA Persetujuan* di `EstimatorForm.tsx` (`rabService.test.ts` `7/7` lulus), serta menurunkan cakupan `04-R1` menjadi portal token e-sign (`RENDAH`).
- **2026-12-06 — Penutupan `04-R2` Peringatan Indikatif & Sinkronisasi Profil RAB (`88/100`):** Menutup `04-R2` (`QuotationRequest.meta`, `rabService.ts`, `RabPage.tsx`, banner `EstimatorForm.tsx`, `rabService.test.ts` `6/6`). Skor Modul `04` naik dari `82` -> `88/100`.
- **2026-12-01 — Estimator & Bridge Verifier (`82/100`):** Bridge Studio 3D + RAB ke Estimator dan seluruh tes layanan lulus.
