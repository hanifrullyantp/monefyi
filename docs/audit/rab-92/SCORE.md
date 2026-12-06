# Skor Kesiapan Engine RAB Jujur (`F0-BASELINE`)

- **Skor Total:** **30.34 / 100** (dibulatkan: **30 / 100**)
- **Maksimum Tanpa Gerbang Manusia:** **85 / 100** (`humanGateBlockedPoints = 15`)
- **Sumber Hasil:** `docs/audit/rab-92/BASELINE.json` · `ujiHash8 = c9686d15`

## Rincian Kategori

| Kategori | Skor | Maks | Rincian Utama |
|---|---:|---:|---|
| 1. Akurasi held-out (`uji` Config `(b)`) | 14.59 | 35 | median raw=20.89% (4.11/15), ≤15%=42.86% (5.72/10), P10–P90=71.43% (4.76/5), outlier ekstrem=2 (0/5) |
| 2. Takeoff volume held-out (`uji`) | 2.75 | 10 | non-struktur=17.4% (2.75/5), struktur=62.91% (0/5) |
| 3. Cakupan | 0 | 15 | 7 item+antiDouble=0/5, scopeCheck=0/5, ≤45m²=20.89% (0/2.5), >90m²=22.82% (0/2.5) |
| 4. Data harga | 3 | 10 | eskalasi tunggal=0/4, sumber+halaman=3/3 (243 non-outlier), cakupan SSH=0/3 |
| 5. Realisasi lapangan [GERBANG MANUSIA] | 0 | 10 | tier=BELUM T1, berkas=false |
| 6. Produksi & kualitas | 10 | 20 | CI gate=5/5, seed live=0/5 [GERBANG MANUSIA], F7 staging/UI=0/5, docs+ledger=5/5 |

## Gerbang Data-Manusia Tertunda

- **`realisasi-lapangan` (10 poin):** data/kalibrasi/realisasi-terverifikasi.json (>=5 proyek non-sintetik di >=1 daerah) & tierEvaluation.tierAchieved !== 'BELUM T1'
- **`seed-live-verified` (5 poin):** docs/audit/rab-92/SEED-LIVE-VERIFIED.json dengan verifiedByOwner === true
