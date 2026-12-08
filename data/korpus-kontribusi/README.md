# Korpus Kontribusi Pengguna (`data/korpus-kontribusi/`)

Direktori ini menampung manifes kandidat korpus RAB/RAP yang dikontribusikan pengguna secara sukarela setelah melalui seluruh gerbang tata kelola **U1–U8** dan aturan kejujuran **A1–A8**.

## Aturan Wajib Masuk Manifes

1. **Opt-In Sukarela & Terpisah (U1/U2):** Hanya unggahan dengan persetujuan eksplisit (`internal_calibration` atau `internal_plus_aggregate`) yang terpisah dari Syarat Layanan dan belum dicabut (`revokedAt === null`).
2. **Validasi & Moderasi Wajib (U3):** Tidak ada unggahan yang langsung berstatus `"aktif"`. Setiap entri wajib lolos 6 gerbang validasi otomatis (`CONSISTENCY_ITEMS`, `ARITHMETIC_CLEAN`, `METADATA_COMPLETE`, `COST_PER_M2_RANGE`, `ZERO_PII_GATE`, `NO_DUPLICATE`) dan disetujui admin (`status === "aktif"`).
3. **Pencabutan Seketika (U3):** Pencabutan persetujuan oleh pemilik data (`status === "dicabut"` atau `revokedAt !== null`) seketika mengeluarkan kasus dari seluruh loader aktif, backtest, dan perhitungan skor.
4. **Split Deterministik Immutable (U4):** `assignedSplit` (`"kalibrasi"` ~65% / `"uji"` ~35%) dan `splitHash` ditetapkan saat pembuatan kandidat dari `sha256("froyek-rab-split-v1:" + caseId)` sebelum evaluasi engine, dan tidak pernah boleh diubah.
5. **Pemisahan `rab_perencanaan` vs `realisasi_lapangan` (U5):** Kasus `rab_perencanaan` tidak pernah dihitung sebagai proyek realisasi lapangan (`03-R4` / `fieldActuals`). Gerbang realisasi lapangan hanya memperhitungkan kasus `realisasi_lapangan` aktif yang non-sintetis, tervalidasi, berpersetujuan aktif, dan bebas PII.
6. **Zero-PII Gate (U6):** `piiLeakCount === 0` dan `detectPiiLeaks(anonymized).length === 0`. Berkas mentah tidak pernah masuk repositori atau korpus ini (tetap terisolasi di bucket privat `rab-uploads-private`).
7. **Nol Rekayasa Data (A5):** Dilarang keras memasukkan data sintetis, simulasi, atau karangan ke dalam `manifest.json`. Jika belum ada kontribusi nyata terverifikasi, `cases` wajib tetap kosong (`[]`).
8. **Isolasi Baseline Held-Out (A2/A4):** Korpus kontribusi tidak pernah memodifikasi `data/benchmark/rab-nyata/` maupun `docs/audit/rab-92/UJI-HASH.json`.
