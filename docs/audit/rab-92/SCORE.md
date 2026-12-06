# Skor Kesiapan Engine RAB Jujur (`F4`)

- **Skor Total:** **67.19 / 100** (dibulatkan: **67 / 100**)
- **Maksimum Tanpa Gerbang Manusia:** **85 / 100** (`humanGateBlockedPoints = 15`)
- **Sumber Hasil:** `docs/audit/rab-92/latest-results.json` · `ujiHash8 = c9686d15`

## Rincian Kategori

| Kategori | Skor | Maks | Rincian Utama |
|---|---:|---:|---|
| 1. Akurasi held-out (`uji` Config `(b)`) | 24.09 | 35 | median raw=14.96% (10.04/15), ≤15%=57.14% (9.29/10), P10–P90=71.43% (4.76/5), outlier ekstrem=1 (0/5) |
| 2. Takeoff volume held-out (`uji`) | 8.1 | 10 | non-struktur=13.54% (4.36/5), struktur=31.28% (3.74/5) |
| 3. Cakupan | 15 | 15 | 7 item+antiDouble=5/5, scopeCheck=5/5, ≤45m²=15.35% (2.5/2.5), >90m²=5.2% (2.5/2.5) |
| 4. Data harga | 10 | 10 | eskalasi tunggal=4/4, sumber+halaman=3/3 (253 non-outlier), cakupan SSH=3/3 |
| 5. Realisasi lapangan [GERBANG MANUSIA] | 0 | 10 | tier=BELUM T1, berkas=false |
| 6. Produksi & kualitas | 10 | 20 | CI gate=5/5, seed live=0/5 [GERBANG MANUSIA], F7 staging/UI=0/5, docs+ledger=5/5 |

## Gerbang Data-Manusia Tertunda

- **`realisasi-lapangan` (10 poin):** data/kalibrasi/realisasi-terverifikasi.json (>=5 proyek non-sintetik di >=1 daerah) & tierEvaluation.tierAchieved !== 'BELUM T1'
- **`seed-live-verified` (5 poin):** docs/audit/rab-92/SEED-LIVE-VERIFIED.json dengan verifiedByOwner === true
