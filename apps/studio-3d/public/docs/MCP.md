# Panduan MCP Froyek 3D Studio (`https://3d.froyek.com/mcp`)

Froyek 3D Studio menyediakan **Remote Model Context Protocol (MCP) Server** dengan transport **Streamable HTTP** dan autentikasi **OAuth 2.1 (PKCE `S256`)** sehingga asisten AI seperti **Claude**, **Gemini**, dan klien MCP lain dapat merancang rumah tinggal Indonesia langsung dari percakapan chat.

> **Prinsip Keamanan & Determinisme:**
> AI **hanya** mengirim data JSON deklaratif berversi (`schemaVersion: "HouseSceneV1"`), **tidak pernah** mengirim kode Three.js/JavaScript dan **tidak pernah** mengarang harga satuan RAB. Geometri 3D (dinding berketebalan nyata, kusen/lubang pintu-jendela, tangga, plafon, atap, furnitur bebas tabrakan) serta perhitungan volume RAB dibangun 100% deterministik oleh mesin Froyek.

---

## 1. Spesifikasi Endpoint & Keamanan

| Komponen | Nilai |
|---|---|
| **Endpoint Remote MCP** | `https://3d.froyek.com/mcp` |
| **Transport** | MCP **Streamable HTTP** (`POST / GET / DELETE`) |
| **Protected Resource Metadata (RFC 9728)** | `https://3d.froyek.com/.well-known/oauth-protected-resource` |
| **Authorization Server Metadata (RFC 8414)** | `https://3d.froyek.com/.well-known/oauth-authorization-server` |
| **Dynamic Client Registration (RFC 7591)** | `https://3d.froyek.com/api/oauth?action=register` |
| **Autentikasi & Isolasi Data** | OAuth 2.1 Authorization Code + PKCE `S256` (`design:read`, `design:write`). Setiap pengguna **hanya** dapat membaca & mengubah desain miliknya sendiri (dijaga di layer API + PostgreSQL RLS `studio_3d_designs`). |
| **Rate Limit & Batas Payload** | Maksimum **60 request / menit / pengguna** (`429 Too Many Requests` + `Retry-After`) dan ukuran payload maksimum **256 KB** (`413 Payload Too Large`). |
| **Cadangan Tanpa MCP** | `https://3d.froyek.com/?import=json` (atau menu **File → Impor JSON (AI / MCP Cadangan)…**) |

---

## 2. Cara Menghubungkan Klien AI

### A. Menghubungkan di Claude (Custom Connector)
1. Buka **Claude.ai** (Web atau Desktop) → buka **Settings → Integrations / Connectors → Add Custom Connector**.
2. Isi kolom berikut:
   - **Name:** `Froyek 3D Studio`
   - **Remote MCP Server URL:** `https://3d.froyek.com/mcp`
3. Klik **Add / Connect**. Claude secara otomatis menemukan metadata OAuth 2.1 melalui `/.well-known/oauth-protected-resource` dan `/.well-known/oauth-authorization-server`, melakukan registrasi klien dinamis, lalu membuka jendela login Froyek.
4. Masuk menggunakan email & kata sandi akun **Froyek** Anda, lalu klik **Izinkan & Hubungkan**.
5. Pastikan tool inti (`get_design_schema`, `validate_design`, `create_design`, `get_design`, `update_design`, `list_designs`) serta tool furnitur/kernel (`get_furniture_schema`, `validate_froyek_furniture`, `compile_froyek_scene_v2`, `parse_froyek_dsl`, `build_studio_link`, dll.) aktif di daftar tool percakapan.

### B. Menghubungkan di Gemini (Custom Connected App / MCP Extension)
1. Buka **Gemini** / **Google AI Studio / Gemini CLI / Workspace Connected Apps** → pilih **Connected Apps / Add Custom MCP Server**.
2. Masukkan konfigurasi server:
   - **App Name:** `Froyek 3D Studio`
   - **Transport:** `Streamable HTTP` (`httpUrl`)
   - **Server URL:** `https://3d.froyek.com/mcp`
   - **Authentication:** `OAuth 2.1` (Auto-discovery via `https://3d.froyek.com/.well-known/oauth-authorization-server`, Scopes: `design:read design:write`, PKCE `S256`).
   - *(Jika memakai konfigurasi JSON pada Gemini CLI `~/.gemini/settings.json`):*
     ```json
     {
       "mcpServers": {
         "froyek-3d": {
           "httpUrl": "https://3d.froyek.com/mcp"
         }
       }
     }
     ```
3. Jalankan otorisasi akun Froyek saat diminta di browser. Setelah terhubung, minta Gemini merancang rumah dalam bahasa Indonesia.

### C. Jalur Cadangan Tanpa MCP ("Impor JSON")
Jika Anda menggunakan paket AI gratis yang belum mendukung konektor MCP kustom:
1. Buka `https://3d.froyek.com/?import=json` (atau klik **Wizard Rumah → Impor JSON AI**).
2. Klik tombol **"Salin instruksi untuk AI"** — seluruh skema `HouseSceneV1`, aturan KDB/GSB/sirkulasi, dan contoh JSON tersalin otomatis.
3. Tempel ke chat Claude / Gemini / ChatGPT beserta kebutuhan lahan dan ruang Anda.
4. Salin JSON balasan AI → tempel atau unggah di modal **Impor JSON** → klik **Validasi JSON** → klik **Bangun & Buka di Studio 3D**.

### D. Pasang Lokal Tanpa OAuth: Claude Desktop (.mcpb), Gemini CLI Extension & Skill Pratinjau 2D/3D
Paket siap unduh tersedia di menu **File → Pasang MCP & Skill** (atau `/downloads/manifest.json` di 3d.froyek.com):

| Paket | File | Cara pasang |
|---|---|---|
| Claude Desktop (MCP) | `/downloads/froyek-3d-claude-desktop.mcpb` | Klik dua kali file `.mcpb` → Install di Claude Desktop. |
| Ekstensi Gemini CLI (MCP + panduan + skill) | `/downloads/froyek-3d-gemini-extension.zip` | Ekstrak → `gemini extensions link ./froyek-3d` → jalankan ulang `gemini`. |
| Skill Froyek 3D (pratinjau 2D/3D) | `/downloads/froyek-3d-skill.zip` | Ekstrak folder `froyek-3d-design/` ke `~/.claude/skills/` (atau folder skill agen Anda). |
| Server MCP stdio manual (Node 20+) | `/downloads/froyek-mcp-stdio.mjs` | `node froyek-mcp-stdio.mjs` — daftarkan sebagai server MCP stdio di klien mana pun. |

Konfigurasi manual Claude Desktop (jika tidak memakai `.mcpb`):

```json
{
  "mcpServers": {
    "froyek3d": {
      "command": "node",
      "args": ["/lokasi/froyek-mcp-stdio.mjs"],
      "env": { "FROYEK_STUDIO_URL": "https://3d.froyek.com" }
    }
  }
}
```

Skill `froyek-3d-design` mengajarkan AI menyusun JSON (rumah / kitchen set / scene), memvalidasinya, lalu menjalankan:

```bash
node froyek-3d-design/assets/preview.mjs froyek-design.json
```

Halaman pratinjau menampilkan **sketsa 2D** (tampak depan kabinet + denah ruang, atau denah rumah dengan dinding/pintu/jendela) di kiri, **pratinjau 3D interaktif** di kanan, dan tombol **"Buka di 3d.froyek.com ↗"** yang langsung menampilkan hasil generate lewat `https://3d.froyek.com/?import=auto#froyek_lz=...` (satu klik, tanpa salin JSON). Semua tool yang valid (`validate_design`, `validate_froyek_furniture`, `compile_froyek_scene_v2`, `parse_froyek_dsl`, `build_studio_link`) mengembalikan `openUrl` dengan format yang sama.

---

## 3. Daftar Tools MCP & Alur Kerja Wajib AI

AI diarahkan mengikuti alur deterministik 4 langkah:
1. **`get_design_schema`** — Membaca enum valid, konvensi koordinat meter, standar luas minimum ruang, dan aturan arsitektur.
2. **`validate_design`** — Mengirim draf JSON untuk diperiksa tanpa menyimpan. Jika gagal (`valid: false`), server mengembalikan pesan error bahasa Indonesia yang sangat spesifik agar AI memperbaiki sendiri, contohnya:
   - `rooms[3] ("Dapur") tumpang tindih dengan rooms[4] ("Kamar Mandi") sebesar 0,50 m² pada koordinat X=[1.70..2.20], Z=[7.00..8.00].`
   - `Tapak bangunan lantai dasar (68,40 m² / 76%) melebihi batas KDB 60% (54,00 m²) sebesar 14,40 m².`
   - `Untuk mencapai "Kamar Mandi Belakang", penghuni terpaksa melewati kamar tidur — tambahkan akses langsung dari koridor atau ruang keluarga.`
3. **`create_design`** / **`update_design`** — Menyimpan desain valid ke akun pengguna dan mengembalikan **`viewerUrl`** (`https://3d.froyek.com/?design=dsn_...#arch=...`) yang **langsung membuka model 3D di viewer** beserta perhitungan volume RAB otomatis.
4. **`get_design`** & **`list_designs`** — Mengambil kembali atau melihat daftar revisi desain milik pengguna yang sedang login.

Tool tambahan (furnitur, kernel 3D, gambar kerja, tautan satu-klik):
- **`get_furniture_schema`** — Panduan + contoh `FroyekFurnitureV1/V2` (kitchen set, lemari, kabinet, vanity, backdrop TV).
- **`validate_froyek_furniture`** — Validasi + kompilasi furnitur; jika valid mengembalikan `unitCount` dan `openUrl`.
- **`parse_froyek_dsl`** & **`compile_froyek_scene_v2`** — Parse `FroyekDSL` (.f3d) dan kompilasi `FroyekSceneV2` + CSG boolean; hasil valid menyertakan `openUrl`.
- **`inspect_scene_diagnostics`** — Diagnosa spasial terstruktur (`FroyekSceneV2`) untuk perbaikan oleh AI.
- **`generate_working_drawing`** — Gambar kerja 2D (denah, tampak, potongan, kusen) dalam SVG.
- **`build_studio_link`** — Membangun `openUrl` satu-klik (`https://3d.froyek.com/?import=auto#froyek_lz=...`) dari `design`, `scene`, `furniture`, atau `dsl`.

---

## 4. Skema Lengkap `HouseSceneV1` (Input Deklaratif AI)

- **Satuan & Sistem Koordinat:** Meter (`m`), tangan-kanan (`Y-up`). `X` melebar dari kiri (`0`) ke kanan (`site.landWidthM`). `Z = 0` adalah garis sempadan bangunan depan menghadap jalan (`-Z`), memanjang ke belakang hingga `landDepthM - setbackFrontM - 1.0`.
- **Struktur Objek Utama:**
  - `schemaVersion`: `"HouseSceneV1"` (wajib)
  - `app`: `"froyek-3d"`, `kind`: `"house_scene"`, `version`: `1`
  - `meta`: `{ projectName, location?, revision, modelVersion, budgetTargetRp? }` (`location` opsional tanpa default kota tertentu)
  - `site`: `{ landWidthM (3.5..80), landDepthM (5..100), roadDirection (0|90|180|270), setbackFrontM (0..20, default 3.0 m), kdbLimit (0.2..0.95, default 0.60) }` — perubahan `kdbLimit` atau `setbackFrontM` di luar default memunculkan peringatan regulasi kepada pengguna
  - `rooms[]` (`1..48` ruang):
    - `id`: string unik (mis. `"r-keluarga"`)
    - `name`: label ruang bahasa Indonesia
    - `fungsi`: salah satu dari `kamar_utama`, `kamar_tidur`, `kamar_mandi`, `dapur`, `ruang_tamu`, `ruang_makan`, `ruang_keluarga`, `teras`, `carport`, `cuci`, `gudang`, `tangga`, `koridor`, `kerja`
    - `level`: `0` (Lantai 1), `1` (Lantai 2), dst.
    - `polygon`: array titik `[{ x, z }, ...]` minimal 3 titik (disarankan persegi/poligon ortogonal berlawanan/searah jarum jam tanpa tumpang tindih)
    - `floorMaterial?`: `keramik` | `granit` | `parket_kayu` | `beton_ekspos` | `batu_alam`
    - `wallColor?`: warna hex (mis. `"#F2EFE9"`)
  - `stairs[]` (wajib bila `level >= 1`, atau dibuat otomatis di ruang hub tengah bila dikosongkan):
    - `{ id?, fromLevel, toLevel, shape: "lurus"|"L"|"U", xM, zM, widthM (>=0.85), lengthM (>=2.1), rotationDeg }`
  - `roof`: `{ type: "pelana"|"perisai"|"limasan"|"datar"|"sandar", pitchDeg?, overhangM?, material?: "genteng_beton"|"genteng_keramik"|"metal_pasir"|"spandek"|"dak_beton" }`
  - `facade`: `{ style: "minimalis"|"tropis"|"skandinavia"|"klasik_modern"|"industrial", palette: "putih-kayu"|"krem-terakota"|"hijau-tropis"|"abu-beton"|"putih-klasik"|"gelap-modern", canopy: boolean, balcony?: boolean, secondarySkin: boolean, fence: boolean, carport: "tidak"|"terbuka"|"tertutup" }`
  - `spec`: `{ finishing: "standar"|"menengah"|"premium", soil: "baik"|"sedang"|"buruk", ceilingHeightM (2.4..5.5) }`

### Standar Minimum Ruang & Validasi
| Fungsi Ruang | Luas Minimum | Lebar Sisi Terpendek | Aturan Tambahan |
|---|---:|---:|---|
| `kamar_utama` | `7,5 m²` | `2,40 m` | Wajib punya dinding luar / menghadap courtyard terbuka |
| `kamar_tidur` | `5,8 m²` | `2,00 m` | Wajib punya dinding luar / menghadap courtyard terbuka |
| `ruang_keluarga` | `6,5 m²` | `2,20 m` | Hub sirkulasi utama |
| `ruang_tamu` | `5,5 m²` | `2,10 m` | Dekat teras / pintu masuk |
| `ruang_makan` | `4,5 m²` | `1,90 m` | Hub sirkulasi tengah |
| `kerja` | `4,0 m²` | `1,75 m` | Ruang kerja / WFH |
| `dapur` | `3,2 m²` | `1,50 m` | Zona servis basah |
| `kamar_mandi` | `2,1 m²` | `1,15 m` | Hindari menempel tepat di fasad terdepan |
| `carport` | `9,0 m²` | `2,30 m` | Terbuka di depan; tidak dihitung sebagai ruang tertutup KDB |
| `teras` | `1,8 m²` | `1,00 m` | Ruang transisi pintu utama |
| `koridor` | `1,2 m²` | `0,90 m` | Penghubung kamar agar tidak transit melewati kamar tidur |

---

## 5. Tiga Contoh JSON Valid Siap Pakai

### Contoh 1 — Rumah Kompak Tipe 45 (1 Lantai, Lahan 7×13 m, Linear Hemat)
```json
{
  "schemaVersion": "HouseSceneV1",
  "app": "froyek-3d",
  "kind": "house_scene",
  "version": 1,
  "meta": {
    "projectName": "Rumah Kompak Tipe 45 Hemat",
    "revision": 1,
    "modelVersion": 1,
    "budgetTargetRp": 240000000
  },
  "site": {
    "landWidthM": 7,
    "landDepthM": 13,
    "roadDirection": 0,
    "setbackFrontM": 3,
    "kdbLimit": 0.65
  },
  "rooms": [
    { "id": "r-teras", "name": "Teras Depan", "fungsi": "teras", "level": 0, "polygon": [{ "x": 0, "z": 0 }, { "x": 3.6, "z": 0 }, { "x": 3.6, "z": 1.3 }, { "x": 0, "z": 1.3 }] },
    { "id": "r-carport", "name": "Carport", "fungsi": "carport", "level": 0, "polygon": [{ "x": 3.6, "z": 0 }, { "x": 6.6, "z": 0 }, { "x": 6.6, "z": 3.4 }, { "x": 3.6, "z": 3.4 }] },
    { "id": "r-keluarga", "name": "R. Tamu & Keluarga", "fungsi": "ruang_keluarga", "level": 0, "polygon": [{ "x": 0, "z": 1.3 }, { "x": 3.6, "z": 1.3 }, { "x": 3.6, "z": 7.0 }, { "x": 0, "z": 7.0 }] },
    { "id": "r-dapur", "name": "Dapur", "fungsi": "dapur", "level": 0, "polygon": [{ "x": 0, "z": 7.0 }, { "x": 2.2, "z": 7.0 }, { "x": 2.2, "z": 8.8 }, { "x": 0, "z": 8.8 }] },
    { "id": "r-km", "name": "Kamar Mandi", "fungsi": "kamar_mandi", "level": 0, "polygon": [{ "x": 2.2, "z": 7.0 }, { "x": 3.6, "z": 7.0 }, { "x": 3.6, "z": 8.8 }, { "x": 2.2, "z": 8.8 }] },
    { "id": "r-ku", "name": "Kamar Utama", "fungsi": "kamar_utama", "level": 0, "polygon": [{ "x": 3.6, "z": 3.4 }, { "x": 6.6, "z": 3.4 }, { "x": 6.6, "z": 6.0 }, { "x": 3.6, "z": 6.0 }] },
    { "id": "r-kt2", "name": "Kamar Tidur Anak", "fungsi": "kamar_tidur", "level": 0, "polygon": [{ "x": 3.6, "z": 6.0 }, { "x": 6.6, "z": 6.0 }, { "x": 6.6, "z": 8.6 }, { "x": 3.6, "z": 8.6 }] }
  ],
  "roof": { "type": "pelana", "pitchDeg": 28, "overhangM": 0.6 },
  "facade": { "style": "minimalis", "palette": "putih-kayu", "canopy": true, "secondarySkin": false, "fence": false, "carport": "terbuka" },
  "spec": { "finishing": "standar", "soil": "sedang", "ceilingHeightM": 3.1 }
}
```

### Contoh 2 — Rumah Tropis Inner Courtyard Tipe 105 (2 Lantai, Lahan 8×15 m)
```json
{
  "schemaVersion": "HouseSceneV1",
  "app": "froyek-3d",
  "kind": "house_scene",
  "version": 1,
  "meta": {
    "projectName": "Rumah Tropis Courtyard 2 Lantai",
    "location": "Bandung",
    "revision": 1,
    "modelVersion": 1,
    "budgetTargetRp": 550000000
  },
  "site": {
    "landWidthM": 8,
    "landDepthM": 15,
    "roadDirection": 0,
    "setbackFrontM": 3,
    "kdbLimit": 0.6
  },
  "rooms": [
    { "id": "r0-teras", "name": "Teras Tropis", "fungsi": "teras", "level": 0, "polygon": [{ "x": 0, "z": 0 }, { "x": 4.6, "z": 0 }, { "x": 4.6, "z": 1.4 }, { "x": 0, "z": 1.4 }] },
    { "id": "r0-carport", "name": "Carport", "fungsi": "carport", "level": 0, "polygon": [{ "x": 4.6, "z": 0 }, { "x": 7.6, "z": 0 }, { "x": 7.6, "z": 4.0 }, { "x": 4.6, "z": 4.0 }] },
    { "id": "r0-keluarga", "name": "R. Keluarga Menghadap Taman", "fungsi": "ruang_keluarga", "level": 0, "polygon": [{ "x": 0, "z": 1.4 }, { "x": 4.6, "z": 1.4 }, { "x": 4.6, "z": 6.6 }, { "x": 0, "z": 6.6 }] },
    { "id": "r0-km1", "name": "Kamar Mandi Bawah", "fungsi": "kamar_mandi", "level": 0, "polygon": [{ "x": 0, "z": 6.6 }, { "x": 1.5, "z": 6.6 }, { "x": 1.5, "z": 9.4 }, { "x": 0, "z": 9.4 }] },
    { "id": "r0-dapur", "name": "Dapur & Makan Taman", "fungsi": "dapur", "level": 0, "polygon": [{ "x": 1.5, "z": 6.6 }, { "x": 3.5, "z": 6.6 }, { "x": 3.5, "z": 9.4 }, { "x": 1.5, "z": 9.4 }] },
    { "id": "r0-kt1", "name": "Kamar Tamu Taman", "fungsi": "kamar_tidur", "level": 0, "polygon": [{ "x": 3.5, "z": 6.6 }, { "x": 7.6, "z": 6.6 }, { "x": 7.6, "z": 9.4 }, { "x": 3.5, "z": 9.4 }] },
    { "id": "r1-ku", "name": "Kamar Utama Lt.2", "fungsi": "kamar_utama", "level": 1, "polygon": [{ "x": 0, "z": 0 }, { "x": 7.6, "z": 0 }, { "x": 7.6, "z": 3.4 }, { "x": 0, "z": 3.4 }] },
    { "id": "r1-hall", "name": "Lounge Atas", "fungsi": "ruang_keluarga", "level": 1, "polygon": [{ "x": 0, "z": 3.4 }, { "x": 4.6, "z": 3.4 }, { "x": 4.6, "z": 5.8 }, { "x": 0, "z": 5.8 }] },
    { "id": "r1-km2", "name": "Kamar Mandi Atas", "fungsi": "kamar_mandi", "level": 1, "polygon": [{ "x": 0, "z": 5.8 }, { "x": 1.8, "z": 5.8 }, { "x": 1.8, "z": 8.6 }, { "x": 0, "z": 8.6 }] },
    { "id": "r1-kt2", "name": "Kamar Tidur Anak", "fungsi": "kamar_tidur", "level": 1, "polygon": [{ "x": 1.8, "z": 5.8 }, { "x": 4.6, "z": 5.8 }, { "x": 4.6, "z": 8.6 }, { "x": 1.8, "z": 8.6 }] }
  ],
  "stairs": [
    { "id": "stair-1", "fromLevel": 0, "toLevel": 1, "shape": "L", "xM": 1.2, "zM": 4.6, "widthM": 0.95, "lengthM": 3.3, "rotationDeg": 0 }
  ],
  "roof": { "type": "limasan", "pitchDeg": 28, "overhangM": 0.65 },
  "facade": { "style": "tropis", "palette": "krem-terakota", "canopy": true, "balcony": true, "secondarySkin": true, "fence": true, "carport": "terbuka" },
  "spec": { "finishing": "menengah", "soil": "sedang", "ceilingHeightM": 3.2 }
}
```

### Contoh 3 — Rumah Sudut Hook Modern Atap Sandar (1 Lantai + Ruang Kerja, Lahan 10×14 m)
```json
{
  "schemaVersion": "HouseSceneV1",
  "app": "froyek-3d",
  "kind": "house_scene",
  "version": 1,
  "meta": {
    "projectName": "Rumah Hook Kontemporer Atap Sandar",
    "location": "Surabaya",
    "revision": 1,
    "modelVersion": 1,
    "budgetTargetRp": 420000000
  },
  "site": {
    "landWidthM": 10,
    "landDepthM": 14,
    "roadDirection": 0,
    "setbackFrontM": 3,
    "kdbLimit": 0.6
  },
  "rooms": [
    { "id": "rh-teras", "name": "Teras Lebar", "fungsi": "teras", "level": 0, "polygon": [{ "x": 0, "z": 0 }, { "x": 5.4, "z": 0 }, { "x": 5.4, "z": 1.5 }, { "x": 0, "z": 1.5 }] },
    { "id": "rh-carport", "name": "Carport", "fungsi": "carport", "level": 0, "polygon": [{ "x": 5.4, "z": 0 }, { "x": 9.0, "z": 0 }, { "x": 9.0, "z": 4.3 }, { "x": 5.4, "z": 4.3 }] },
    { "id": "rh-tamu", "name": "R. Keluarga & Makan", "fungsi": "ruang_keluarga", "level": 0, "polygon": [{ "x": 0, "z": 1.5 }, { "x": 5.4, "z": 1.5 }, { "x": 5.4, "z": 6.2 }, { "x": 0, "z": 6.2 }] },
    { "id": "rh-kerja", "name": "Ruang Kerja Hook", "fungsi": "kerja", "level": 0, "polygon": [{ "x": 5.4, "z": 4.3 }, { "x": 9.0, "z": 4.3 }, { "x": 9.0, "z": 6.2 }, { "x": 5.4, "z": 6.2 }] },
    { "id": "rh-koridor", "name": "Koridor Privat", "fungsi": "koridor", "level": 0, "polygon": [{ "x": 3.8, "z": 6.2 }, { "x": 6.6, "z": 6.2 }, { "x": 6.6, "z": 7.2 }, { "x": 3.8, "z": 7.2 }] },
    { "id": "rh-km", "name": "Kamar Mandi", "fungsi": "kamar_mandi", "level": 0, "polygon": [{ "x": 0, "z": 6.2 }, { "x": 1.6, "z": 6.2 }, { "x": 1.6, "z": 9.2 }, { "x": 0, "z": 9.2 }] },
    { "id": "rh-dapur", "name": "Dapur Bersih", "fungsi": "dapur", "level": 0, "polygon": [{ "x": 1.6, "z": 6.2 }, { "x": 3.8, "z": 6.2 }, { "x": 3.8, "z": 9.2 }, { "x": 1.6, "z": 9.2 }] },
    { "id": "rh-ku", "name": "Kamar Utama", "fungsi": "kamar_utama", "level": 0, "polygon": [{ "x": 3.8, "z": 7.2 }, { "x": 6.6, "z": 7.2 }, { "x": 6.6, "z": 10.0 }, { "x": 3.8, "z": 10.0 }] },
    { "id": "rh-kt2", "name": "Kamar Anak", "fungsi": "kamar_tidur", "level": 0, "polygon": [{ "x": 6.6, "z": 6.2 }, { "x": 9.0, "z": 6.2 }, { "x": 9.0, "z": 9.8 }, { "x": 6.6, "z": 9.8 }] }
  ],
  "roof": { "type": "sandar", "pitchDeg": 14, "overhangM": 0.6 },
  "facade": { "style": "minimalis", "palette": "hijau-tropis", "canopy": true, "secondarySkin": true, "fence": true, "carport": "terbuka" },
  "spec": { "finishing": "menengah", "soil": "baik", "ceilingHeightM": 3.3 }
}
```

---

## 6. Lima Contoh Kalimat Permintaan (Prompt Pengguna)

Salin salah satu kalimat berikut langsung ke Claude atau Gemini yang sudah terhubung ke MCP Froyek 3D Studio:

1. **Rumah Pertama Pasangan Muda (Hemat Biaya):**
   > *"Tolong buatkan desain rumah 1 lantai di Froyek 3D Studio untuk lahan 6×12 meter hadap selatan, budget sekitar 220 juta. Saya butuh 2 kamar tidur, 1 kamar mandi, ruang keluarga menyatu dapur di belakang, teras kecil, dan carport 1 mobil dengan atap pelana minimalis putih-kayu. Validasi dulu sampai lolos KDB 60% lalu kirimkan link 3D-nya."*

2. **Rumah Keluarga Tropis dengan Taman Dalam (Inner Courtyard):**
   > *"Rancangkan rumah 2 lantai gaya tropis krem-terakota di Froyek 3D pada kavling 8×15 m di Sleman. Saya ingin ada taman dalam (inner courtyard) di tengah supaya dapur dan ruang keluarga terang dan adem, 3 kamar tidur (1 kamar tamu untuk orang tua di lantai bawah, kamar utama + balkon dan 1 kamar anak di lantai atas), 2 kamar mandi, dan atap limasan."*

3. **Rumah + Ruang Kerja WFH di Kavling Hook:**
   > *"Buatkan desain rumah modern kontemporer atap sandar di Froyek 3D untuk tanah hook 10×14 meter di Surabaya. Butuh ruang kerja WFH dekat depan yang tenang, 2 kamar tidur yang punya jendela luar, dapur bersih lega, pagar depan, dan kisi kayu secondary skin."*

4. **Revisi Desain yang Sudah Ada (`list_designs` -> `get_design` -> `update_design`):**
   > *"Cek daftar desain saya di Froyek 3D Studio, ambil desain terakhir saya, lalu perbarui: perbesar dapur minimal jadi 7 m², ganti model atap jadi limasan dengan palet hijau-tropis, pastikan tidak ada ruang yang tumpang tindih, dan berikan link viewer revisi terbarunya."*

5. **Rumah Tumbuh 2 Lantai untuk Kontraktor Kecil:**
   > *"Saya kontraktor yang sedang menyiapkan proposal untuk klien dengan tanah 7×15 m dan KDB maksimum 60%. Tolong buatkan desain rumah tumbuh 2 lantai di Froyek 3D dengan 4 kamar tidur, 2 kamar mandi, ruang cuci jemur di belakang, tangga bentuk L yang hemat ruang, dan finishing kelas menengah. Pastikan lolos semua validasi arsitektur Froyek lalu kirimkan link 3D-nya."*


---

## 7. Paket Unduhan, Remote MCP & Skill Pratinjau

- **Remote MCP (OAuth 2.1):** `https://3d.froyek.com/mcp` (Streamable HTTP).
- **Unduhan:** `/downloads/manifest.json` memuat daftar paket (`froyek-3d-claude-desktop.mcpb`, `froyek-3d-gemini-extension.zip`, `froyek-3d-skill.zip`, `froyek-mcp-stdio.mjs`) beserta ukuran dan sha256.
- **Server stdio lokal:** satu file bundel ESM (`froyek-mcp-stdio.mjs`, Node 20+, tanpa `npm install`), mendaftarkan 14 tool yang sama dengan remote MCP. Basis URL tautan dapat diatur lewat env `FROYEK_STUDIO_URL` (default `https://3d.froyek.com`).
- **Skill:** `froyek-3d-design/` berisi `SKILL.md`, `assets/preview.mjs`, `assets/preview-template.html` (offline), contoh JSON, dan referensi bahasa 3D. Jalankan `node assets/preview.mjs <file.json> [--out pratinjau.html] [--no-open]`.
- **Auto-import:** halaman 3d.froyek.com membaca `?import=auto#froyek_lz=<lz-string>` (atau `#froyek_b64=`) lalu membuka `FroyekFurnitureV1/V2`, `HouseSceneV1`, `FroyekSceneV2`, atau `ProjectData` langsung di kanvas.
- **Build ulang paket:** `cd apps/studio-3d && npm run build:downloads`.
