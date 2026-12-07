# Log Eksekusi Held-Out Split `uji` (`UJI-LOG.md`)

Setiap eksekusi `modul-rab-arena/scripts/backtest.ts --mode=full` tercatat otomatis di bawah ini (Aturan A2).

| timestamp | phase | gitSha | ujiHash8 | medianRawB | pct15RawB | p10p90CovB | nonStructVolUji | structVolUji | reason |
|---|---|---|---|---:|---:|---:|---:|---:|---|
| 2026-12-06T14:22:44.460Z | `F0-BASELINE` | `9ba7f90e` | `c9686d15` | 20.89% | 42.86% | 71.43% | 17.4% | 62.91% | Baseline audit F0 sebelum perbaikan |
| 2026-12-06T15:15:55.823Z | `F1` | `c5ae6174` | `c9686d15` | 15.37% | 42.86% | 71.43% | 20.89% | 64.49% | Validasi F1 perbaikan bias rumah kecil (SMKK, sanitair, eksterior, dinding bersih, bekisting 2 sisi) |
| 2026-12-06T16:04:08.689Z | `F2` | `8dfee8dd` | `c9686d15` | 16.58% | 42.86% | 57.14% | 20.89% | 64.49% | Validasi F2 pemisahan efek waktu (IHPB bahan-only ke 2026-11) & perbaikan pemetaan SSH |
| 2026-12-06T16:25:39.650Z | `F3` | `bfc19c43` | `c9686d15` | 18.69% | 42.86% | 57.14% | 20.89% | 64.49% | Validasi F3 pemetaan 7 item hilang, label keyakinan jujur, & guard anti-hitung-ganda |
| 2026-12-06T16:45:31.783Z | `F4` | `9b0b5cfa` | `c9686d15` | 14.96% | 57.14% | 71.43% | 13.54% | 31.28% | Validasi F4 perbaikan geometri takeoff struktur & non-struktur berbasis denah |
| 2026-12-06T17:07:25.402Z | `F5` | `b0e61d1b` | `c9686d15` | 14.73% | 57.14% | 85.71% | 15.65% | 31.28% | Validasi F5 kalibrasi ketidakpastian Monte Carlo P10-P90 berbasis MAD residual kalibrasi |
| 2026-12-06T18:19:21.109Z | `F8-FINAL` | `bbee2337` | `c9686d15` | 14.73% | 57.14% | 85.71% | 15.65% | 31.28% | Verifikasi akhir F8 sebelum pengajuan PR ke main |
