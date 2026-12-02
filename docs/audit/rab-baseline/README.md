# Perbandingan Baseline RAB — Pra vs Pasca Fase A (`2026-12-01`)

Skrip generator: [`modul-rab-arena/scripts/rab-baseline.ts`](../../../modul-rab-arena/scripts/rab-baseline.ts)  
Skrip pembanding: [`modul-rab-arena/scripts/compare-baseline.ts`](../../../modul-rab-arena/scripts/compare-baseline.ts)  
Matriks proyek (216 kasus): luas `{36, 45, 70, 90, 120, 150}` m², lantai `{1, 2}`, finishing `{standar, menengah, premium}`, lokasi `{Yogyakarta, Jakarta, Kupang}`, mode katalog `{belum, terverifikasi}`, tanggal tetap `2026-12-01T00:00:00Z`.

## Ringkasan Perbandingan (216 Kasus)

| Metrik | Sebelum Fase A | Sesudah Fase A | Catatan |
|---|---:|---:|---|
| Jumlah kasus | 216 | 216 | Identik |
| Selisih nominal rupiah (`total`, `directCost`, `perM2`) | — | **0 kasus berbeda** | Aritmetika harga & volume tidak diubah |
| Item berlabel `"Akurat"` (total 216 kasus) | **432** | **0** | Katalog SE 47 masih `sumberJenis: "asumsi"` / `lokasi: "nasional"` |
| Proyek berlabel `"Akurat"` | **0** | **0** | Belum ada proyek memenuhi syarat `"Akurat"` |
| Median `verifiedPercent` | **50%** | **0%** | Tidak ada klaim terverifikasi palsu |
| Median `priceConfidence` | **1** (100%) | **0** (0%) | Harga asumsi nasional kini jujur dihitung belum bersumber |
| Median `indikator.koefisien` | — | **0%** | Indikator terpisah baru di Fase A |
| Median `indikator.hargaDasar` | — | **0%** | Indikator terpisah baru di Fase A |
| Median `indikator.volume` | — | **2%** | Mengikuti konfirmasi slot default |

## Backtest Terhadap Korpus Nyata (`2026-12-01-faseA`)

- Perbandingan [`docs/audit/backtest/2026-12-01/results.json`](../backtest/2026-12-01/results.json) vs [`docs/audit/backtest/2026-12-01-faseA/results.json`](../backtest/2026-12-01-faseA/results.json) pada 40 pasangan kasus×skema (`se47_default`, `se47_normalized`, `seed_default`, `seed_normalized`): **0 selisih** pada `engineTotal` maupun `enginePerM2`.
- File snapshot:
  - Sebelum Fase A: [`2026-12-01-sebelum-faseA.json`](./2026-12-01-sebelum-faseA.json)
  - Sesudah Fase A: [`2026-12-01-sesudah-faseA.json`](./2026-12-01-sesudah-faseA.json)

