---
name: froyek-3d-design
description: Desain rumah/denah (HouseSceneV1), kitchen set/lemari/kabinet (FroyekFurnitureV1/V2), dan adegan 3D bebas (FroyekSceneV2/FroyekDSL) untuk Froyek 3D Studio. Setelah JSON dibuat, tampilkan pratinjau canvas 2D (sketsa kabinet / denah) + 3D, dengan tombol satu klik "Buka di 3d.froyek.com" yang langsung menampilkan hasilnya.
---

# Froyek 3D Design — Pratinjau 2D/3D + Buka di 3d.froyek.com

Gunakan skill ini setiap kali pengguna meminta:
- **Denah rumah / desain rumah** → `HouseSceneV1`
- **Kitchen set, lemari, kabinet, vanity, backdrop TV, meja belajar** → `FroyekFurnitureV1` / `FroyekFurnitureV2`
- **Adegan 3D bebas / produk / interior** → `FroyekSceneV2` (JSON kanonik) atau `FroyekDSL` (`.f3d`)

## Alur kerja (wajib)

1. **Susun JSON sesuai format.**
   - Furnitur: ikuti `references/furniture-schema.json` (guide + contoh kitchen set lengkap). Satuan meter; `xM` = pusat panjang, `zM` = pusat kedalaman, `yM` = tinggi bawah unit.
   - Rumah: ikuti skema `HouseSceneV1` (site, levels, rooms, archWalls, openings, roof, facade, furniture). Jika MCP `froyek3d` tersedia, panggil dulu `get_design_schema`.
   - Kernel/scene: ikuti `references/FROYEK-3D-AI-LANGUAGE.md`.

2. **Validasi.** Jika MCP `froyek3d` terpasang:
   - Furnitur: `get_furniture_schema` → `validate_froyek_furniture` (perbaiki semua `errors[]` sampai `ok=true`).
   - Rumah: `validate_design` (perbaiki sampai `valid=true`).
   - Scene/DSL: `compile_froyek_scene_v2` / `parse_froyek_dsl` (perbaiki sampai `ok=true`).

3. **Tampilkan pratinjau canvas 2D + 3D.** Simpan JSON ke `froyek-design.json`, lalu jalankan:
   ```bash
   node assets/preview.mjs froyek-design.json
   ```
   Halaman pratinjau terbuka di browser: **kiri** = sketsa 2D (kitchen set: tampak depan kabinet + denah ruang; rumah: denah dengan ruang, dinding, pintu/jendela; kernel: tampak atas), **kanan** = pratinjau 3D interaktif (seret untuk memutar, gulir untuk zoom), dan tombol **"Buka di 3d.froyek.com ↗"** yang membawa JSON otomatis lewat `?import=auto#froyek_lz=...` sehingga satu klik langsung menampilkan hasilnya di kanvas 3D.

   Opsi: `--out pratinjau.html` (lokasi file hasil, default `./froyek-preview.html`), `--no-open` (jangan buka browser otomatis). Input juga bisa dari stdin: `node assets/preview.mjs - < froyek-design.json`.

   Pengguna juga bisa membuka `assets/preview-template.html` langsung lalu menekan **Muat JSON** / **Tempel JSON** / **Contoh**.

4. **Sertakan tautan satu-klik di jawaban.** Jika MCP tersedia, ambil `openUrl` dari `build_studio_link({ furniture | design | scene | dsl })` atau dari hasil `validate_froyek_furniture` / `validate_design` / `compile_froyek_scene_v2`. Jika MCP tidak tersedia, `node assets/preview.mjs` mencetak URL tersebut ke terminal — tulis ulang di jawaban.

## Format tautan

`https://3d.froyek.com/?import=auto#froyek_lz=<LZString.compressToEncodedURIComponent(JSON.stringify(data))>`

(atau `#froyek_b64=<base64url>`). Halaman 3d.froyek.com membaca hash tersebut, memvalidasi JSON, lalu menampilkannya langsung di kanvas 3D / Modeler Kernel.

## Instalasi skill

- **Claude Code / Claude Desktop (skill):** ekstrak zip lalu salin folder `froyek-3d-design/` ke `~/.claude/skills/` (atau `.claude/skills/` proyek).
- **Gemini CLI:** ekstrak zip ekstensi lalu jalankan `gemini extensions link ./froyek3d-gemini-extension` — MCP server + panduan `GEMINI.md` ikut aktif.
- **Claude Desktop (MCP):** klik dua kali file `.mcpb` (atau Instal di Claude Desktop). Untuk stdio manual: `node froyek-mcp-stdio.mjs`.

## Isi paket

| Path | Fungsi |
|---|---|
| `assets/preview.mjs` | CLI pembuat halaman pratinjau dari file JSON |
| `assets/preview-template.html` | Halaman pratinjau mandiri (canvas 2D + 3D + tombol 3d.froyek.com) |
| `assets/lz-string.min.js` | Kompresi URL auto-import (lz-string, MIT) |
| `assets/example-kitchen.json` | Contoh kitchen set valid (`FroyekFurnitureV1`) |
| `assets/example-house.json` | Contoh denah rumah valid (`HouseSceneV1` / input desain) |
| `references/furniture-schema.json` | Panduan + contoh skema furnitur |
| `references/FROYEK-3D-AI-LANGUAGE.md` | Bahasa 3D `FroyekSceneV2` & `FroyekDSL` |
