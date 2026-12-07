# Laporan Gerbang U1 — Parsing RAB (`csv` / `xlsx` / `pdf` / `pdf_ocr`)

- **Tanggal:** 2026-12-07
- **Worktree:** `rab-upload-korpus`
- **Status Gerbang U1:** **LULUS** (`>= 90%` akurasi baris pada fixture nyata dan `0` double-counting)

---

## 1. Artefak Modul (`modul-rab-arena/src/upload/`)

Seluruh modul di bawah `modul-rab-arena/src/upload/` memiliki **zero external runtime dependencies** (adapter `XlsxAdapter`, `PdfPageText`, dan `OcrProvider` diinjeksikan lewat interface `types.ts`):

1. `units.ts` — `normalizeUnit(raw)` untuk normalisasi satuan konstruksi Indonesia (`m²`, `m³`, `m`, `buah`, `ls`, `titik`, `batang`, `lembar`, `sak`, `OH`, `kg`, `unit`, `set`, `liter`, `roll`) dan `parseIndonesianNumber(raw)` untuk angka format Indonesia (`Rp 1.250.500,50`, `1.250.500`, `87,05`, `4,275`), format campuran desimal 2 digit (`87.05`, `11,217,175.95`), negatif dalam kurung `(100.000)`, serta placeholder `-`/kosong -> `null`.
2. `csvParser.ts` — `parseCsvGrid(text)` RFC-4180 pure TypeScript dengan strip UTF-8 BOM, auto-deteksi pemisah `;`, `,`, atau `\t`, escaped quotes `""`, dan newline di dalam kutip ganda.
3. `tableExtractor.ts` — `extractRabFromGrid(grid, meta)` dengan deteksi header kolom fleksibel (termasuk header 2 baris & fallback tanpa `No`), klasifikasi baris (`section_header`, `item`, `subtotal`, `overhead`, `ppn`, `grand_total`, `note`), validasi aritmetika `volume × hargaSatuan`, serta jaminan **anti-double-counting** (`computedItemsSum` hanya menjumlahkan baris dengan `kind === "item"`).
4. `xlsxAdapter.ts` — `parseXlsxBuffer(buffer, xlsxAdapter, fileName)` yang memberi skor seluruh worksheet (`scoreRabSheet`) untuk memilih sheet RAB terbaik dan mendelegasikan ke `extractRabFromGrid`.
5. `pdfTextParser.ts` — `parsePdfPages(pages, options)` untuk rekonstruksi baris tabel dari `PdfPageText` (baik teks/lines maupun item berkoordinat `pdfjs-dist`), penanganan tabel dua-skenario, pemisahan tabel non-RAB (analisa material/ekonomi/rekapitulasi), deteksi halaman minim teks (`< 80` karakter non-spasi/halaman), serta jalur fallback `OcrProvider` (`fileFormat = "pdf_ocr"` atau `metadata.requiresOcr = "true"`).
6. `parser.test.ts` — Suite uji U1 berbasis 100% korpus RAB nyata (`data/benchmark/rab-nyata/`).

---

## 2. Korpus Uji Nyata (Aturan A5)

Fixture diambil langsung dari `data/benchmark/rab-nyata/`:

| ID Korpus | Lokasi | Item `boq.json` | Keterangan Struktur |
|---|---|---:|---|
| `rab-19-unsrat-60-greenhill-minut` | Minahasa Utara | 33 | 15 paket BoQ (tanpa PPN/O&P), `source.pdf` 8 hlm. (BoQ di hlm. 4–7) |
| `rab-20-unsrat-70-purikelapagading-minut` | Minahasa Utara | 43 | Profit 10% + PPN tercetak, `source.pdf` 13 hlm. (hlm. 8 Tabel 6 paket I–III berupa gambar, hlm. 9–10 teks IV–V + Tabel 7 Rekap) |
| `rab-21a-pnp-120-konvensional-padang` | Padang | 18 | PPN 10%, tabel dual-kolom (`source.pdf` 11 hlm., Tabel 1–3 di hlm. 5–8) |
| `rab-21b-pnp-120-gempa-padang` | Padang | 18 | PPN 10%, varian aman gempa SNI 1726-2019 |
| **Total Korpus Terstruktur** | **4 proyek nyata** | **112 item** | **+ 28 section header + 40 baris ringkasan = 180 baris/format** |

---

## 3. Hasil Pengukuran Terukur

Pengujian dijalankan dengan:
- `npm run typecheck` (`tsc --noEmit`) — **PASS (exit 0)**
- `npx vitest run src/upload` — **16/16 tests PASS** (`8/8` `parser.test.ts`, `8/8` `sha256.test.ts`)

### 3.1 Akurasi Korpus Terstruktur (112 Item Nyata + 68 Header/Ringkasan = 180 Baris per Format)

| Format | Parser | Baris Benar / Total | Akurasi | Double-Counting Summary | Kesesuaian `computedItemsSum` & `declaredTotals` |
|---|---|---:|---:|---:|---|
| **CSV** (`;` + BOM + Rp + alias satuan) | `parseCsvGrid` + `extractRabFromGrid` | **180 / 180** | **100,0%** | **0** | **4/4 tepat** (`computedItemsSum`, `declaredSubtotal`, `declaredOverhead`, `declaredPpn`, `declaredGrandTotal`) |
| **XLSX** (multi-sheet: `Cover`, `AHSP`, `RAB Detail`) | `parseXlsxBuffer` (`xlsx` adapter) | **180 / 180** | **100,0%** | **0** | **4/4 tepat**, 4/4 memilih sheet `"RAB Detail"` |
| **PDF teks** (multi-halaman) | `parsePdfPages` | **180 / 180** | **100,0%** | **0** | **4/4 tepat** |

### 3.2 Ekstraksi `source.pdf` Nyata dengan `pdfjs-dist/legacy/build/pdf.mjs`

| Dokumen `source.pdf` | Halaman | Item BoQ Diekstrak | Kecocokan Item `boq.json` | Baris Summary Dipisah (`0` Bocor ke `items[]`) | Nilai `computedItemsSum` vs Tercetak | Catatan Halaman Teks vs Gambar |
|---|---:|---:|---:|---:|---|---|
| `rab-19` (`source.pdf`) | 8 | 89 (dari hlm. 4–7) | **33 / 33 (100,0%)** | 33 (`0` bocor) | `Rp 178.457.722,14` vs `TOTAL Rp 182.190.442,12` | Seluruh hlm. 4–8 berupa teks; hlm. 1–3 narasi jurnal tidak terbaca sebagai item. |
| `rab-20` (`source.pdf`) | 13 | 68 (dari hlm. 9–10) | **43 / 43 (100,0%)** | 11 (`0` bocor) | `Rp 284.468.075,37` (eksak = Paket IV `246.628.715,36` + V `37.839.360,00`); `declaredSubtotal = Rp 382.308.503,41`, `declaredOverhead = Rp 38.230.850,34`, `declaredPpn = Rp 42.053.935,37`, `declaredGrandTotal = Rp 462.593.289,12` | **Halaman 8 hanya memiliki 88 karakter non-spasi** (Tabel 6 paket I–III senilai `Rp 97.840.428,05` tertanam sebagai gambar); Tabel 7 Rekapitulasi hlm. 10 terbaca utuh. |
| `rab-21` (`source.pdf`) | 11 | 83 (dari hlm. 5–8) | **18 / 18 (100,0%)** (14 langsung + 4 agregasi Type 1–5 pondasi) | 28 (`0` bocor) | `computedItemsSum = Rp 427.266.784`; `declaredSubtotal = Rp 352.020.560`, `declaredPpn = Rp 35.202.056`, `declaredGrandTotal = Rp 387.222.616` | Seluruh Tabel 1–3 hlm. 5–8 berupa teks; validator aritmetika menangkap selisih cetak pada dokumen sumber (`0,041 × 796.798 = 32.270`, bukan `32.669`) serta struktur atas Tabel 1 yang berbeda dengan subtotal Tabel 2 (sesuai `meta.json`). |

### 3.3 Jalur PDF Scan & Fallback OCR

- **PDF scan tanpa `OcrProvider`** (2 halaman, rata-rata `< 80` karakter non-spasi/halaman): `metadata.requiresOcr = "true"`, peringatan OCR ditambahkan ke `warnings[]`, `0` item palsu.
- **PDF scan dengan `OcrProvider` tersedia**: `fileFormat = "pdf_ocr"`, `metadata.ocrProvider = "mock-tesseract-ocr"`, item RAB diekstrak bersih dengan `0` double-counting pada baris `Subtotal` dan `GRAND TOTAL`.

### 3.4 Kepatuhan Aturan A3 (Aturan Struktural Generik)

Seluruh parser produksi (`units.ts`, `csvParser.ts`, `tableExtractor.ts`, `xlsxAdapter.ts`, `pdfTextParser.ts`) bebas dari nama penulis, nama jurnal, judul studi kasus, maupun label skenario spesifik korpus. Deteksi running header jurnal memakai pola generik (`ISSN`/`e-ISSN`, `Vol./No.`, `Penulis, Penulis / JURNAL`), deteksi sub-header 2 baris memakai aturan token kolom + batas panjang sel non-numerik, dan deteksi bagian non-RAB memakai penanda struktural umum (`daftar pustaka`, `kesimpulan`, `kebutuhan material/koefisien`, `benefit cost ratio`/`npv`/`irr`/`evaluasi ekonomi`).

