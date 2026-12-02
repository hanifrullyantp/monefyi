# 03 · Engine RAB Deterministik & Katalog AHSP

- **Route / Permukaan:** `/app/rab` · `modul-rab-arena`
- **Lokasi Kode:** `modul-rab-arena/src/engine/`, `modul-rab-arena/src/geometry/`, `modul-rab-arena/src/data/`, `data/katalog/se-47-2026/`
- **Bobot Ekosistem:** `20%`
- **Skor Terkini:** **52 / 100** (raw `65`, dibatasi `3` blocker KRITIS akurasi) · Target: `88 / 100`
- **Status:** `INDIKATIF_BETA`
- **Sumber Bukti:** `docs/audit/RAB-ENGINE-AKURASI-2026-12-01.md` · `docs/audit/RAB-AUDIT-2026-12-01.md` · `docs/prompts/ORCH-RAB-ENGINE-AKURASI.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 84 |
| Akurasi Data | 32 |
| Kelengkapan Fitur | 60 |
| Keamanan & Deploy | 75 |
| Pengujian Otomatis | 86 |

## Sudah Selesai & Terbukti
- **`03-D1` Fase A Kejujuran Label Keyakinan & Blokir Verifikasi Massal Palsu (`F-01`, `F-02`):** `komponenSource.ts` memisahkan asumsi nasional vs harga daerah terverifikasi; `engine.test.ts` + `geometry.test.ts` + `auditFixes.test.tsx` (64/64) dan `upgrade.test.ts` (31/31) lulus.
- **`03-D2` Kalkulator RAP/Overhead/Margin/PPN, P10–P90 Monte Carlo, Optimizer, & Bridge 3D:** Sinkron real-time dengan `HouseSceneV1`.
- **`03-D3` Fase B+C Infrastruktur Riset Harga (`draft`) & Alat Ukur Backtest 15 Kasus Nyata (bukan peningkatan akurasi):** Resolver harga deterministik (`priceResolver.ts`), UI *Harga Saya* (`PriceBook.tsx`, impor **CSV**), 128 draf `2026-Q4` (112 non-outlier dari 6 SSH daerah + 31 nasional), korpus **15 RAB nyata** (`9 kalibrasi / 6 uji`, `validasi-benchmark.ts` **LULUS**), dan `backtest.ts` 3 uji: headline `uji` Config `(a)` & `(b)` identik **39,94/100** (median selisih total **11,97%**, `<= 10%` sebanyak **50%**, MAPE paket **115,48%**; gabungan 15 kasus median **53,16%**), **Uji 1** volume median **28,35%** (77 pasangan), **Uji 2** harga satuan median **67,85%** (default) vs **59,29%** (`priceOverrides` `harga-dasar.json` `rab-20`).
- **`03-D4` Fase D Re-ekstraksi Lampiran VI SE 47, Master Komponen Granular, & Katalog v2 (`A-03`, `B-01..B-04` DITUTUP):** `parse.mjs`/`validate.mjs` menerima `2.490` dari `2.699` baris (`needsReview` `2.094 -> 84`, `masterKomponen: 2.246`); v1 diarsipkan (`*.v1.json`) dan katalog `SE-47-2026-v2` berisi `159` komponen, `123` analisis (`109 se47`, `0 se47_diubah`, `14 komposit`), `38` `workItems`; 18 analisis dimodifikasi dipulihkan (termasuk `2.2.1.8.2`), `struktur.beton`/`cat.dinding`/`lantai.keramik`/`kusen.pintu` dipetakan ulang, `se47Accuracy.test.ts` (`8/8`) lulus; backtest Fase D `uji` median **11,79%** (`Skor Gabungan: 40,09`), gabungan median **48,74%**.
- **`03-D5` Fase E Takeoff Struktur Per Elemen, Bekisting SE 47, Bukaan Denah, Item Wajib & SMKK (`C-01..C-04`, `D-01..D-03` DITUTUP):** `structuralTakeoff.ts` memecah sloof, kolom struktur/praktis, ring balok/balok induk, plat, dan tangga (rasio awal terkalibrasi dari median korpus `rab-09a`, `rab-18a`, `rab-19`, `rab-20`); `panjang_pondasi` tanpa faktor `0,5`; `Opening[]` & `luas_plafon` ruang berplafon; `smkk.ts` 9 komponen A–I SE 47 Lampiran III hlm. 2, 28, 30–38 (`exemptDirectCost` 0% overhead/profit); katalog `SE-47-2026-v2.1` (`168` komponen, `131` analisis, `64 workItems`); `phaseE.test.ts` (`5/5`) lulus; backtest Fase E: struktur 2 lantai `-1,7%` (`rab-01`) s.d. `+4,9%` (`rab-20`), gabungan median `48,74% -> 39,45%`, non-struktur Uji 1 median **16,81%**, `uji` median **31,14%** (skor **15,52**, memaparkan `1,39x` tumpuk markup `E-01`).

## Belum Selesai / Blocker Terbuka (Penghalang Akurasi Kontrak)
- **`03-R1` [KRITIS] `A-01` & `A-02` BPS IKK & IHPB `BELUM`, `0` Referensi Terbit, `0` Kota Korpus Punya SSH Lokal:** Seluruh 166 entri `2026-Q4` masih berstatus `draft` (`0` terbit), **BPS IKK & IHPB BELUM** (IKK terhalang Cloudflare Turnstile), migrasi SQL harga belum diterapkan live (RLS belum diuji live), dan `0 dari 15` kota korpus benchmark tercakup oleh 6 SSH daerah sehingga `regionIndex` masih asumsi (`ORCH-RAB-ENGINE-AKURASI.md` Fase B).
- **`03-R3` [KRITIS] `E-01` & `E-02` Struktur Komersial SE 47 & Penghapusan Hitung Ganda Biaya (`1,39x`) (Terbuka Fase F):** Menghilangkan biaya tak langsung `6%` yang bertumpuk dengan `overhead 8% + profit 7%` (`1,39x` menjadi sesuai SE 47 hlm. 5137 / 6441), membuat basis overhead/profit dapat dikonfigurasi (`direct` vs `rap`), dan menambah profil komersial (`hps_pemerintah`, `kontraktor_swasta`, `borongan_tukang`).
- **`03-R4` [KRITIS] Fase C Lanjutan & G: `0` Kasus `> 90 m²` & Kalibrasi Aktual Terbuka:** Alat ukur 15 kasus sudah ada (`uji` skor `39,94`, Uji 2 override `59,29%`), namun korpus masih `0` kasus `> 90 m²` dan kalibrasi empiris pasca-perbaikan Fase D–F masih harus dijalankan di Fase G hingga skor T1/T2 terpenuhi.
- **`03-R5` [SEDANG] Upgrade Denah Arsitektur (1.120/1.120 layak = 100%), Editor Inline `PlanEditor` + Delta RAB Real-time, & Sinkronisasi Volume `Opening` (`derived.ts`):** Terbukti di cabang `feat/rab-denah-arsitek-3d` (`fa42e9aa` / `4235bda5`: `230/230` tes `modul-rab-arena`, `10/10` tes `apps/web`, `totalDiff: 0` di 8/8 layar non-target, `check-plan-inline.mjs` 360px 0 overflow, Preview <https://estimator-7s70gebkd-interoproject.vercel.app>), **belum merge ke `main` dan belum deploy produksi** (terdapat risiko rekonsiliasi konflik area engine/harga vs cabang `ORCH-RAB-ENGINE-AKURASI`, serta temuan `E-02` `carport`/`teras` menunggu keputusan pemilik produk).

## Riwayat Update Agent
- **2026-12-02 — Fase E Takeoff Struktur Per Elemen, Bekisting SE 47, & SMKK (`52/100` tetap):** Menutup `C-01..C-04` dan `D-01..D-03`: katalog `SE-47-2026-v2.1` (`64 workItems`), `structuralTakeoff.ts`, `smkk.ts` (9 komponen A–I tanpa O&P), `phaseE.test.ts` (`5/5`), `apps/web` build + 14/14 tes lulus. Backtest Fase E: struktur 2 lt `-1,7%..+4,9%`, gabungan `39,45%`, `uji` `31,14%` (memaparkan tumpukan markup `E-01`). Skor tetap `52/100` (3 blocker KRITIS `03-R1`, `03-R3`, `03-R4`).
- **2026-12-02 — Fase D Re-ekstraksi Lampiran VI, Master Komponen, & Katalog v2 (`52/100` tetap):** Menutup `03-R2` (`A-03`, `B-01..B-04`): `needsReview` turun `2.094 -> 84`, katalog `SE-47-2026-v2` (`159` komponen, `123` analisis dengan `0 se47_diubah`, `38` `workItems`), `se47Accuracy.test.ts` `8/8` lulus, backtest Fase D `uji` `40,09` (median `11,79%`). Skor tetap `52/100` karena 3 blocker KRITIS (`03-R1`, `03-R3`, `03-R4`) masih terbuka.
- **2026-12-02 — Upgrade Denah Arsitektur & Editor Inline RAB (`52/100` tetap):** Menambahkan item `03-R5` untuk hasil Fase 0–4 pada cabang `feat/rab-denah-arsitek-3d` (`fa42e9aa` / `4235bda5`). Skor tetap ditahan `52` karena perubahan belum di-merge ke `main`/produksi dan blocker akurasi harga/koefisien (`03-R1..03-R4`) masih terbuka.
- **2026-12-02 — Fase B & Fase C (`52/100` tetap):** Menambahkan resolver harga + buku *Harga Saya* + 128 draf `2026-Q4` (Fase B) serta korpus 15 RAB nyata (`9 kalibrasi / 6 uji`), `validasi-benchmark.ts` LULUS, dan backtest 3 uji (skor headline `uji` `39,94`; Uji 1 volume `28,35%`; Uji 2 `67,85%` vs `59,29%`). Belum ada kenaikan skor karena `0` referensi terbit, BPS IKK/IHPB `BELUM`, `0` kota korpus punya SSH lokal, temuan `B/C/D/E` masih terbuka, dan `0` kasus `> 90 m²`.
- **2026-12-01 — Audit Akurasi RAB + Fase A (`52/100`):** Audit baseline memberi skor 39/100; Fase A menutup manipulasi label (`F-01`/`F-02`). Skor tetap dibatasi di `INDIKATIF_BETA` hingga Fase B–G diselesaikan.

