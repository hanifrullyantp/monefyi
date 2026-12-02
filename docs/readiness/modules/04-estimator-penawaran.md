# 04 · Estimator Penawaran & Pipeline Sales

- **Route / Permukaan:** `/app/estimator`
- **Lokasi Kode:** `apps/web/src/pages/estimator/`, `apps/web/src/components/estimator/`, `apps/web/src/services/estimatorService.ts`, `apps/web/src/services/rabService.ts`
- **Bobot Ekosistem:** `16%`
- **Skor Terkini:** **82 / 100** (`SIAP_PAKAI`) · Target: `92 / 100`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `docs/plans/FROYEK-3D-ARCHITECT-STUDIO.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 84 |
| Akurasi Data | 80 |
| Kelengkapan Fitur | 86 |
| Keamanan & Deploy | 78 |
| Pengujian Otomatis | 80 |

## Sudah Selesai & Terbukti
- **`04-D1` Tabel BOQ Estimator, margin %, diskon/bonus, termin DP/1–3/Pelunasan & 15+ template PDF + tanda tangan digital:** Lengkap dan dipakai operasional penawaran.
- **`04-D2` Jembatan 1-klik RAB -> Estimator & Launcher Studio 3D (Kabinet + Rumah Arsitek):** `rabService.test.ts` (4/4), `intero3dService.test.ts` (7/7), & `froyek3dBridge.test.ts` (2/2) lulus.
- **`04-D3` Gating UI & akses Estimator aman:** Tidak bocor ke pengguna tanpa lisensi.

## Belum Selesai / Blocker Terbuka
- **`04-R1` [SEDANG] Portal persetujuan klien online & pengiriman WA/Email otomatis:** Memudahkan klien menyetujui penawaran langsung dari tautan unik.
- **`04-R2` [SEDANG] Banner pengingat indikatif otomatis untuk draft yang diimpor dari Engine RAB belum terkalibrasi:** Mencegah tim mengirim harga indikatif tanpa review pricelist lokal.

## Riwayat Update Agent
- **2026-12-01 — Estimator & Bridge Verifier (`82/100`):** Bridge Studio 3D + RAB ke Estimator dan seluruh tes layanan lulus.

