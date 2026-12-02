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
| `apps/web/dist/index.html` (Fase 5, `52312f2`) | `11,050,410` | `11,050.41 kB` (`10.54 MiB`) | `3,442,410` | `3,458.87 kB` |
| `apps/web/dist/index.html` (Pasca-Rekonsiliasi `origin/main` `bbd2d9aa`, `faea8f18`) | `11,700,308` | `11,700.31 kB` (`11.16 MiB`) | `3,651,703` | `3,669.23 kB` |

- Delta `gzip -9` Fase 5 pra-rekonsiliasi (`3,442,410 B`) terhadap baseline Fase 0 (`3,383,478 B`): **`+58,932 B`** (`+58.93 kB` / `+57.55 KiB`) — kontribusi bersih cabang `feat/rab-denah-arsitek-3d` memenuhi batas anggaran `<= +400 KB` (`409,600 B`).
- Tambahan pasca-rekonsiliasi (`3,442,410 B` -> `3,651,703 B`, `+209,293 B` gzip-9) berasal dari masuknya `origin/main` `bbd2d9aa` (Fase A–G akurasi RAB: katalog `SE-47-2026-v2.1`, `@rab-repo-harga` / `data/harga/2026-Q4/referensi-draft.json`, `PriceBook.tsx`, `structuralTakeoff.ts`, `smkk.ts`).
- Total modul tertransformasi: **3.671 modul** pasca-rekonsiliasi (Fase 5 pra-rekonsiliasi: **3.658 modul**, Fase 0: **3.638 modul**).
- Catatan: `apps/web` membundel seluruh host app + `@rab-module` (`modul-rab-arena/src`) + `three` + `ag-grid` + `recharts` + `xlsx` + `pdfjs-dist` + `pdfmake` dalam satu berkas `dist/index.html` via `viteSingleFile()`.

## 2. Bundle Standalone `modul-rab-arena`

Perintah:
```bash
cd modul-rab-arena && npm run build
```

| Berkas | Raw (bytes) | Raw (Vite) | `gzip -9` (bytes) | Vite gzip Report |
|--------|------------:|-----------:|------------------:|-----------------:|
| `modul-rab-arena/dist/index.html` | `1,555,041` | `1,555.04 kB` | `436,925` | `440.28 kB` |
| `modul-rab-arena/dist/index.html` (Fase 5, `52312f2`) | `1,723,530` | `1,723.53 kB` | `488,952` | `493.05 kB` |
| `modul-rab-arena/dist/index.html` (Pasca-Rekonsiliasi `bbd2d9aa`, `faea8f18`) | `1,766,886` | `1,766.89 kB` | `502,285` | `506.30 kB` |

- Total modul tertransformasi pasca-rekonsiliasi: **2.358 modul** (`vite v7.3.7`; Fase 5 pra-rekonsiliasi: **2.351 modul**; baseline Fase 0: **2.334 modul**).

## 3. Bundle Mandiri `apps/studio-3d` (`@froyek/studio-3d`)

Perintah:
```bash
cd apps/studio-3d && npm run build
wc -c < dist/index.html
gzip -9 -c dist/index.html | wc -c
```

| Berkas | Raw (bytes) | Raw (KB / MiB) | `gzip -9` (bytes) | Vite gzip Report |
|--------|------------:|---------------:|------------------:|-----------------:|
| `apps/studio-3d/dist/index.html` (Fase 5, `52312f2`) | `3,088,976` | `3,088.98 kB` (`2.95 MiB`) | `919,041` | `927.51 kB` |
| `apps/studio-3d/dist/index.html` (Pasca-Rekonsiliasi `bbd2d9aa`, `faea8f18`) | `3,089,446` | `3,089.45 kB` (`2.95 MiB`) | `919,165` | `927.67 kB` |

- Total modul tertransformasi: **1.966 modul** (`vite v7.3.2`, `vite-plugin-singlefile`). Bundle ini mandiri untuk aplikasi Studio 3D (`3d.froyek.com` / `?bridge=1`) dan tidak ikut membebani singlefile `apps/web/dist/index.html`.
