# Baseline Ukuran Bundle (`apps/web` & `modul-rab-arena`)

Pengukuran dilakukan pada cabang `feat/rab-denah-arsitek-3d--f0` sebelum perubahan kode produksi di Fase 1+.

## 1. Bundle `apps/web` (`vite-plugin-singlefile`)

Perintah:
```bash
cd apps/web && npm run build
wc -c dist/index.html
gzip -9 -c dist/index.html | wc -c
```

| Berkas | Raw (bytes) | Raw (KB / MiB) | `gzip -9` (bytes) | Vite gzip report |
|--------|------------:|---------------:|------------------:|-----------------:|
| `apps/web/dist/index.html` | `10,863,307` | `10,863.31 kB` (`10.36 MiB`) | `3,383,478` | `3,400.52 kB` |
| `apps/web/dist/index.html` (Fase 1, `f7a7f34`) | `10,935,797` | `10,935.80 kB` (`10.43 MiB`) | `3,406,523` | `3,423.94 kB` |
| `apps/web/dist/index.html` (Fase 2+3, `d151878`) | `11,003,724` | `11,003.72 kB` (`10.49 MiB`) | `3,426,597` | `3,443.77 kB` |
| `apps/web/dist/index.html` (Fase 3 `--f3fix`, `c510365`) | `11,005,600` | `11,005.60 kB` (`10.50 MiB`) | `3,427,161` | `3,444.38 kB` |
| `apps/web/dist/index.html` (Fase 4, `c215bc1`) | `11,011,462` | `11,011.46 kB` (`10.50 MiB`) | `3,429,535` | `3,446.80 kB` |

- Total modul tertransformasi: **3.638 modul** (`vite v7.3.2`, waktu build `2m 11s`).
- Catatan: `apps/web` membundel seluruh host app + `@rab-module` (`modul-rab-arena/src`) + `three` + `ag-grid` + `recharts` + `xlsx` + `pdfjs-dist` + `pdfmake` dalam satu berkas `dist/index.html` via `viteSingleFile()`.

## 2. Bundle Standalone `modul-rab-arena`

Perintah:
```bash
cd modul-rab-arena && npm run build
```

| Berkas | Raw (bytes) | Raw (Vite) | `gzip -9` (bytes) | Vite gzip Report |
|--------|------------:|-----------:|------------------:|-----------------:|
| `modul-rab-arena/dist/index.html` | `1,555,041` | `1,555.04 kB` | `436,925` | `440.28 kB` |

- Total modul tertransformasi: **2.334 modul** (`vite v7.3.7`).
