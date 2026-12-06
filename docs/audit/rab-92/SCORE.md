# Skor Kesiapan Engine RAB Jujur (`F1`)

- **Skor Total:** **36.91 / 100** (dibulatkan: **37 / 100**)
- **Maksimum Tanpa Gerbang Manusia:** **85 / 100** (`humanGateBlockedPoints = 15`)
- **Sumber Hasil:** `docs/audit/rab-92/latest-results.json` · `ujiHash8 = c9686d15`

## Rincian Kategori

| Kategori | Skor | Maks | Rincian Utama |
|---|---:|---:|---|
| 1. Akurasi held-out (`uji` Config `(b)`) | 20.11 | 35 | median raw=15.37% (9.63/15), ≤15%=42.86% (5.72/10), P10–P90=71.43% (4.76/5), outlier ekstrem=1 (0/5) |
| 2. Takeoff volume held-out (`uji`) | 1.3 | 10 | non-struktur=20.89% (1.3/5), struktur=64.49% (0/5) |
| 3. Cakupan | 2.5 | 15 | 7 item+antiDouble=0/5, scopeCheck=0/5, ≤45m²=20.3% (0/2.5), >90m²=2.24% (2.5/2.5) |
| 4. Data harga | 3 | 10 | eskalasi tunggal=0/4, sumber+halaman=3/3 (243 non-outlier), cakupan SSH=0/3 |
| 5. Realisasi lapangan [GERBANG MANUSIA] | 0 | 10 | tier=BELUM T1, berkas=false |
| 6. Produksi & kualitas | 10 | 20 | CI gate=5/5, seed live=0/5 [GERBANG MANUSIA], F7 staging/UI=0/5, docs+ledger=5/5 |

## Gerbang Data-Manusia Tertunda

- **`realisasi-lapangan` (10 poin):** data/kalibrasi/realisasi-terverifikasi.json (>=5 proyek non-sintetik di >=1 daerah) & tierEvaluation.tierAchieved !== 'BELUM T1'
- **`seed-live-verified` (5 poin):** docs/audit/rab-92/SEED-LIVE-VERIFIED.json dengan verifiedByOwner === true
