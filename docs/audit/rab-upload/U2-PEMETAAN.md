# Laporan Gerbang U2 — Pemetaan Uraian RAB → Katalog WorkItem/AHSP & Skor Keyakinan

- **Tanggal:** 2026-12-07
- **Worktree:** `rab-upload-korpus`
- **Status Gerbang U2:** **LULUS** (`highConfidencePrecision = 95,51%` pada 95 item berlabel valid katalog / `90,43%` pada seluruh 100 item berlabel termasuk label warisan `struktur.beton`; ambang wajib `>= 85%`)

---

## 1. Artefak Modul (`modul-rab-arena/src/upload/`)

Seluruh kode runtime tetap memiliki **zero external runtime dependencies**:

1. [`modul-rab-arena/src/upload/mapper.ts`](../../../modul-rab-arena/src/upload/mapper.ts)
   - `mapRabRowsToCatalog(rows: ParsedRabRow[], catalog: Catalog, options?): MappingResult`
   - `reconfirmMappingRow(result: MappingResult, rowIndex: number, workItemId: string | null, catalog: Catalog, userConfirmed?: boolean): MappingResult`
2. [`modul-rab-arena/src/upload/types.ts`](../../../modul-rab-arena/src/upload/types.ts)
   - Kontrak `WorkItemCandidate` (`score`, `reason`, `matchReasons`, `unitCompatible`, `unitConversionFactor`), `MappedRabRow` (`analisisId`, `needsConfirmation`, `userConfirmed`, `unitMismatch`, `candidates`), `MappingMetrics` (`needsConfirmationCount`, `coverageByCount`, `coverageByValue`, dll.), dan `MappingResult` (`unmappedRows`, `unmappedItems`).
3. [`modul-rab-arena/src/upload/mapper.test.ts`](../../../modul-rab-arena/src/upload/mapper.test.ts)
   - Suite uji benchmark korpus nyata (`rab-19`, `rab-20`, `rab-21a`, `rab-21b` terhadap `data/katalog/se-47-2026/katalog.json`), uji kepatuhan U9, uji item tak dikenal, uji generalisasi parafrase baru (Aturan A3), dan uji `reconfirmMappingRow`.

---

## 2. Desain Pemetaan Hibrida & Aturan Disambiguasi Umum

Pemetaan menggabungkan 4 sinyal umum (tanpa hardcode ID kasus maupun kalimat fixture):

1. **Normalisasi & Sinonim Konstruksi Indonesia + IDF Katalog:**
   - Ekspansi frasa dan singkatan konstruksi umum (`pas.`/`psg`→`pasangan`, `ples.`→`plesteran`, `aci`→`acian`, `bt.`→`batu`, `krm`/`krmk`/`granit`/`homogenous tile`/`tegel`→`keramik`, `plf`/`plafond`/`triplek`/`grc`→`plafon`/`gipsum`, `km`/`km/wc`/`wc`→`kamar mandi basah`, `pj`/`pintu`/`jdl`/`jendela`/`bouvenlight`, `gal.`→`galian`, `urg.`/`uruk`/`timbunan`→`urugan`, `pond.`/`fondasi`→`pondasi`, `sl.`→`sloof`, `klm`→`kolom`, `blk`/`ring balk`→`balok`, `plt`/`pelat`/`dak`→`plat`, `bj.`/`galvalum`/`c75`→`baja ringan`, `gtg`/`seng`/`spandek`→`penutup atap genteng`, `cat`/`pengecatan`/`afwerking`/`weathershield`, `sanitair`/`kloset`/`wastafel`/`kran`/`floor drain`/`septic`/`toren`/`pompa`, `listrik`/`lampu`/`downlight`/`saklar`/`stop kontak`/`mcb`/`panel`/`grounding`/`pln`, `railing`, `kanopi`, `meja dapur`/`meja beton`, `paving`, `carport`, `pagar`, `drainase`, `smkk`/`k3`, `bekisting`, `pembesian`/`tulangan`/`wiremesh`, `cor`/`beton`, `aanstamping`/`batu kosong`, `lantai kerja`/`rabat`, `bouwplank`/`pengukuran`).
   - Penilaian F1 berbobot IDF antara token bermakna baris dengan profil `workItem` (`uraian`, `id`, `paket`, dan `analisis.uraian` bila tidak dibagi `>= 3` workItem).
   - Penjaga item tak dikenal: bila rasio cakupan kata bermakna baris (`rowPrecision`) `< 0,28`, skor dibatasi `<= 0,27` agar item non-katalog tidak dipetakan diam-diam.
2. **Konteks Seksi (`section_header` / `paketHint` → `paket` katalog):**
   - Mendukung pewarisan `section_header` bila `paketHint` baris kosong, memberi bonus `+0,08` untuk paket yang selaras dan penalti `-0,07` bila seksi bertentangan.
3. **Kompatibilitas Satuan (`normalizeUnit` & `unitsMatch`):**
   - Kecocokan eksak (`unitsMatch`): `+0,14` (`unitMismatch: false`, `unitConversionFactor: 1`).
   - Setara hitung diskrit (`buah` ↔ `unit`, `set` ↔ `unit`/`buah`, serta `buah`/`unit` ↔ `titik` untuk MEP): `+0,07..+0,12` (`unitMismatch: false`, `unitConversionFactor: 1`).
   - Satuan `ls` terhadap satuan fisik: `-0,04` (`unitMismatch: true`, tetap memungkinkan pemetaan bila leksikal kuat, dengan bendera konfirmasi).
   - Ketidakcocokan dimensi (`m³` vs `kg` vs `m²` vs `m`): penalti `-0,26` (`unitMismatch: true`).
4. **Aturan Disambiguasi Domain Konstruksi:**
   - Elemen struktur (`sloof`, `kolom`, `balok`, `plat`, `tangga`, `footplat`) × operasi (`beton`/`cor`/`K-225` vs `besi`/`pembesian`/`D13`/`kg` vs `bekisting`/`m²`) + `plat_beton` vs `plat_beton_tipis` vs `lantai.rabat_kerja`.
   - `dinding.keramik_basah` (keramik + `dinding`) vs `lantai.keramik` (termasuk keramik lantai KM/WC tanpa kata `dinding`) vs `lantai.plin`.
   - `cat.plafon` vs `cat.dinding_eksterior` (`eksterior`/`luar`/`tahan cuaca`/`weathershield`) vs `cat.dinding`.
   - `tanah.urug_pasir_pondasi` vs `tanah.urug_pasir` vs `tanah.urug`.
   - `tangga.railing_balkon` vs `tangga.railing`.
   - `listrik.stop_kontak` vs `listrik.lampu` vs `listrik.panel` vs `listrik.pembumian` vs `listrik.sambungan_utilitas`.
   - `sanitair.bak_mandi` vs `sanitair.set` vs `sanitair.kran` vs `sanitair.septictank` vs `sanitair.toren_pompa` vs `sanitair.air`.

---

## 3. Hasil Pengukuran Jujur pada Korpus Nyata (`112` Item)

Korpus: `rab-19` (`33` item), `rab-20` (`43` item), `rab-21a` (`18` item), `rab-21b` (`18` item) = **112 item total**, di mana **100 item** berlabel `workItemId` (**95 item** dengan ID yang ada di `data/katalog/se-47-2026/katalog.json`, **5 item** di `rab-19` berlabel warisan `struktur.beton` yang sudah dipecah per elemen di katalog v2.1, dan **12 item** belum berlabel di `boq.json`).

### 3.1 Distribusi Pita Keyakinan (Seluruh 112 Item)

| Pita Keyakinan | Ambang Skor | Jumlah Baris | `needsConfirmation` | `userConfirmed` Awal |
|---|---|---:|---|---|
| `tinggi` | `>= 0,72` & selisih kandidat-2 `>= 0,08` | **101** | `false` (`0` butuh konfirmasi) | `false` |
| `sedang` | `0,45 .. < 0,72` (atau selisih tipis) | **10** | `true` (**100%**) | `false` (**100%**) |
| `rendah` | `0,30 .. < 0,45` | **1** | `true` (**100%**) | `false` (**100%**) |
| `unmapped` | `< 0,30` (`workItemId: null`, `analisisId: null`) | **0** *(pada 112 baris korpus; 4/4 pada uji item non-katalog)* | `true` (**100%**) | `false` (**100%**) |

### 3.2 Precision & Recall pada Item Berlabel

| Metrik Evaluasi | Nilai Terukur | Keterangan Jujur |
|---|---:|---|
| **High-Confidence Precision (95 label valid di katalog)** | **85 / 89 = 95,51%** | **LULUS Gerbang U2 (`>= 85%`)** |
| **High-Confidence Precision (seluruh 100 label, termasuk 5 `struktur.beton` warisan)** | **85 / 94 = 90,43%** | Tetap `>= 85%` meskipun 5 label `struktur.beton` dihitung salah |
| **Overall Precision (95 label valid di katalog)** | **91 / 95 = 95,79%** | 91 dari 95 item valid cocok persis |
| **Overall Recall (95 label valid di katalog)** | **91 / 95 = 95,79%** | 0 item valid yang gagal terpetakan (`unmapped = 0`) |

### 3.3 Rincian Jujur Seluruh Ketidakcocokan Label (`9` dari `100` Item Berlabel)

Tidak ada kesalahan semantik yang nyata pada 9 perbedaan berikut; seluruhnya berasal dari granularitas katalog `SE-47-2026-v2.1` yang lebih rinci dibanding label lama pada `boq.json`:

1. **`rab-19` — 5 item berlabel warisan `struktur.beton` (tidak ada di `katalog.json`):**
   - `Pek. Sloof Beton 15/20 cm camp 1:2:3` → dipetakan `struktur.sloof_beton` (`tinggi`, `1.000`)
   - `Pek. Kolom Beton 11/11 cm camp 1:2:3` → dipetakan `struktur.kolom_beton` (`tinggi`, `1.000`)
   - `Pek. Kolom 14/25 camp 1:2:3` → dipetakan `struktur.kolom_beton` (`tinggi`, `0.982`)
   - `Pek. Ring Balok 11/14 cm 1:2:3` → dipetakan `struktur.balok_beton` (`tinggi`, `1.000`)
   - `Pek. Balok 11/25 cm camp 1:2:3` → dipetakan `struktur.balok_beton` (`tinggi`, `1.000`)
2. **`rab-20` — 4 item yang pada `boq.json` memakai label payung lebih umum:**
   - `Pemasangan Rangka Plafon Besi Hollow 40.40 (Lt.1)` & `(Lt.2)` — label `boq.json`: `plafon.gipsum`, prediksi mapper: `plafon.rangka` (`tinggi`, `1.000`). Item katalog `plafon.rangka` memang bernama `"Rangka plafon besi hollow galvanis 40.40 mm"`.
   - `Cat Dinding Luar (Lt.1)` & `(Lt.2)` — label `boq.json`: `cat.dinding`, prediksi mapper: `cat.dinding_eksterior` (`tinggi`, `1.000`). Item katalog `cat.dinding_eksterior` memang khusus cat tembok eksterior.

### 3.4 Perilaku pada Item Non-High-Confidence & Item Belum Berlabel

- Baris bersatuan `Ls` atau berbeda satuan (mis. `Pek. Penutup Atap` `Ls` vs `m²`, `Pek. Pilar Beton Muka Fascade` `m³` vs `unit`, `Pek. Meja Beton` `m³` vs `m`, `Railing balkon panel plat cutting laser` `m²` vs `m`) otomatis masuk ke pita `sedang` / `rendah` dengan `needsConfirmation = true` dan `unitMismatch = true`.
- Item keramik lantai kamar mandi tanpa kata `"dinding"` (`Keramik Lantai area KM/WC 30x30 cm`, `Pasangan keramik 25x25 (KM/WC)`) dipetakan tepat ke `lantai.keramik` pada pita `sedang` (`0.709`–`0.716`) dengan `needsConfirmation = true`.
- Item `Pek. Cor Lantai 1:3:5 t=5cm` (`rab-19 #9`, tanpa label) terpetakan tepat ke `lantai.rabat_kerja` (`sedang`, `0.674`).
- 4 item uji tak dikenal di luar katalog (`Ornamen ukiran batu alam fasad klasik`, `Pemasangan wallpaper motif marmer ruang tamu`, `Pengadaan smart door lock sidik jari bluetooth`, `Kolam ikan koi minimalis + sistem filter`) seluruhnya masuk ke `unmappedItems[]` (`band: "unmapped"`, `workItemId: null`, `analisisId: null`, `needsConfirmation: true`).

---

## 4. Kepatuhan Aturan U9, A3 & Verifikasi

- **Aturan U9:** 100% baris `sedang`, `rendah`, dan `unmapped` memiliki `needsConfirmation === true` dan `userConfirmed === false`. `unmappedItems[]` dan `unmappedRows[]` terisi konsisten. Fungsi `reconfirmMappingRow` teruji untuk konfirmasi, penggantian ke `workItemId` lain, serta penetapan eksplisit `null` (`unmapped`) secara imutabel dengan pembaruan `metrics`.
- **Aturan A3 (Generalisasi):** 15 dari 15 variasi parafrase baru di luar `boq.json` (seperti `"Pengecatan tembok eksterior tahan cuaca 2x"`, `"Pekerjaan sloof bertulang K225"`, `"Pembesian kolom struktur D13"`, `"Pasang kloset duduk + wastafel kamar mandi"`, `"Pemasangan talang PVC atap"`, dll.) terpetakan tepat ke `workItemId` sasaran.
- **Verifikasi Command (Worktree `rab-upload-korpus`):**
  - `npm run typecheck` (`tsc --noEmit`) — **PASS (exit 0)**
  - `npx vitest run src/upload/mapper.test.ts` — **5/5 tests PASS**
  - `npx vitest run src/upload` — **21/21 tests PASS** (`8/8` `parser.test.ts`, `5/5` `mapper.test.ts`, `8/8` `sha256.test.ts`)
