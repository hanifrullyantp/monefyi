# 02 · Studio 3D Arsitek, Kabinet & AI Co-pilot

- **Route / Permukaan:** `3d.intero.id` · `3d.froyek.com` · Modal `?embed=1` di Froyek
- **Lokasi Kode:** `apps/studio-3d/src/` (`@froyek/studio-3d`), `intero/3d-intero-app/src/architecture/`, `apps/web/src/services/froyek3dBridge.ts`, `apps/web/src/components/studio3d/Froyek3DStudioModal.tsx`
- **Bobot Ekosistem:** `15%`
- **Skor Terkini:** **80 / 100** (`SIAP_TERBATAS`) · Target: `95 / 100`
- **Sumber Bukti:** `AUDIT.md` · `docs/plans/FROYEK-3D-ARCHITECT-STUDIO.md` · `docs/plans/RAB-3D-INTERO-BRIDGE.md` · `modul-rab-arena/scripts/check-studio-bridge-e2e.mjs` · `apps/studio-3d/scripts/check-3d-canvas-e2e.mjs` · `apps/studio-3d/tests/phase1-regressions.test.ts`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 84 |
| Akurasi Data | 84 |
| Kelengkapan Fitur | 72 |
| Keamanan & Deploy | 74 |
| Pengujian Otomatis | 82 |

## Sudah Selesai & Terbukti
- **`02-D1` Kontrak kanonik `HouseSceneV1` & sinkronisasi 2 arah ke Engine RAB:** `contract.ts`, `houseSceneContract.ts` (2/2 tes), `bridgeRuntime.ts`, `froyek3dBridge.ts` (7/7 tes).
- **`02-D2` Toolset lengkap Arsitek Mudah & Pro, Denah 2D SVG, & Ekspor `.glb`/`.obj`:** `apps/studio-3d` lulus `18/18` file / `85/85` tes Vitest + `tsc --noEmit` + `vite build`.
- **`02-D3` AI Co-pilot Arsitek (teks + suara `id-ID` + chip konteks klik 3D + diff preview + undo):** `aiArchitect.ts`, `commands.ts`, & `AiAssistant.tsx` mempertahankan fitur Kitchen Set 100%.
- **`02-D4` Deploy produksi `main` (`ef65a6c`) -> live di `https://3d.intero.id`:** Vercel status `success` & HTTP `200`.
- **`02-D5` Migrasi `apps/studio-3d/`, Isolasi Froyek, & Deploy Produksi `https://3d.froyek.com` (Merge `218fc85f`):** Redirect `308` ke `3d.intero.id` dihapus, origin+nonce bridge tervalidasi (`check-studio-bridge-e2e.mjs`), & live smoke OK.
- **`02-D6` Perbaikan Export `.glb`, Suite E2E Playwright WebGL Kanvas, & Workflow CI (Commit `38a06adb`):** Suite [`check-3d-canvas-e2e.mjs`](apps/studio-3d/scripts/check-3d-canvas-e2e.mjs) & [`.github/workflows/studio-3d-e2e.yml`](.github/workflows/studio-3d-e2e.yml).
- **`02-D7` Deploy Produksi Proyek Terpisah `froyek-studio-3d` (`38a06adb`):** Domain `3d.froyek.com` live di `froyek-studio-3d`.
- **`02-D8` Audit Menyeluruh (`AUDIT.md`) & Remediasi Bug/Keamanan Fase 1 (`8ab6c553`, `f94bb408`):** Vite code-split chunked build (SW `froyek-3d-v4` bypass `/api/` & `/mcp`), validasi `TRUSTED_VERCEL_PREVIEW_RE` + CSP `vercel.json` (tutup wildcard `*.vercel.app`), sanitasi cetak `Blueprint2DModal`, guard 5MB XLSX, `/admin` guard, autosave Dexie `houseScenes`, `#arch=` share hash, alat ukur `tape` 2-titik, serta header & mobile UI `1440/1280/768/390px` tanpa overlap.
- **`02-D9` Perbaikan Geometri Arsitektur, Fasad, & Kalibrasi PBR Kontras 60 FPS Fase 1 (`a1cb1896`, `ac2ec0e9`):** `BufferGeometry` atap (`limasan`/`pelana`/`perisai`/`datar`) dengan soffit + lisplang menempel rapat, aturan pintu akses balkon Lt 2 (`hasBalconyAccessDoor`) & deteksi tabrakan fasad (`facadeLayout.ts`), jalan berorientasi `roadDirection`, unifikasi luas bangunan poligon L/U + carport (`orthogonalUnionPolygon2D`), `SRGBColorSpace` + `AgXToneMapping` + 4 preset pencahayaan (`Siang`, `Sore`, `Malam`, `Maket Putih`, clipping putih `0% < 2%`) + slider exposure, AO sudut dinding, garis tepi `EdgesGeometry`, dual grid `1m`/`5m`, & `check-3d-canvas-e2e.mjs` lokal (`ok: true`, `.glb` `674.236 B`).

## Belum Selesai / Blocker Terbuka
- **`02-R4` (Tinggi) — Fase 2: Wizard Rumah Terstruktur & Generator 3 Alternatif Denah 2D Beda Konsep:** Memisahkan konsep/topologi dari solver geometri deterministik ber-seed (`schemaVersion`), validasi KDB/sempadan/sirkulasi/cahaya, serta regenerasi dengan kunci ruang & riwayat versi.
- **`02-R5` (Tinggi) — Fase 3: Geometri 3D Presisi dari Denah Terpilih & Optimasi Mobile 30 FPS:** Dinding tebal nyata, lubang pintu/jendela/kusen/plafon/tangga dari denah 2D, furnitur terkalibrasi tanpa tabrakan, LOD/instancing, serta ekspor PNG HD & GLB.
- **`02-R6` (Sedang) — Fase 4: Penyempurnaan UI/UX Bertahap:** Seleksi ruang interaktif (lihat ukuran & ganti material), kontrol sentuh lebih halus, dan alur wizard bertahap dengan progres jelas.
- **`02-R7` (Tinggi) — Fase 5: Remote MCP Server (`https://3d.froyek.com/mcp`) & Fallback Impor JSON:** Transport Streamable HTTP + OAuth 2.1, rate limit, 6 tools skema/validasi/CRUD + error spesifik, halaman Impor JSON, `docs/MCP.md`, dan uji MCP Inspector + klien AI.
- **`02-R8` (Tinggi) — Deploy Rilis Upgrade Studio 3D ke Produksi `https://3d.froyek.com`:** Semua perbaikan Fase 1 baru terverifikasi di branch lokal `feat/froyek-3d-studio-upgrade`; menunggu selesainya fase berikutnya & persetujuan deploy user.

## Riwayat Update Agent
- **2026-12-01 — Studio 3D Architect Builder (`74/100`):** Menyelesaikan Studio 3D Arsitek, AI Co-pilot, Denah 2D SVG, & bridge 2 arah. Skor ditahan `74` hingga deploy produksi selesai.
- **2026-12-02 — Release & Readiness Sync (`86/100`):** Merge ke `main` (`ef65a6c`) & deploy live ke `3d.intero.id` terverifikasi (`Vercel: success`, `HTTP 200`). Status naik ke `SIAP_PAKAI`.
- **2026-12-02 — Rekonsiliasi & Uji E2E 2-Arah `apps/studio-3d` (`86/100` tetap):** Memindahkan mesin utama ke `apps/studio-3d/` dan membuktikan E2E 2-arah.
- **2026-12-02 — Rilis Produksi `https://3d.froyek.com` (`86/100` tetap):** Merge `218fc85f` dan deploy `--prod` ke `https://3d.froyek.com`.
- **2026-12-02 — Perbaikan Export `.glb`, E2E WebGL `check-3d-canvas-e2e.mjs`, & CI (`90/100`):** Commit `38a06adb`, E2E lokal lulus & CI ditambahkan.
- **2026-12-03 — Rilis Proyek Khusus `froyek-studio-3d` & Lulus E2E WebGL Live (`92/100`):** Deploy `studio-3d-deploy.yml` (`#46979973287`), pindah atomik `3d.froyek.com`, dan lulus E2E live.
- **2026-12-14 — Audit Mendalam `AUDIT.md` & Eksekusi Fase 1 (`80/100` `SIAP_TERBATAS`):** Menutup seluruh bug Kritis+Tinggi Fase 0 (lisplang atap melayang, balkon tanpa pintu, tabrakan fasad, wildcard `*.vercel.app`, print XSS, autosave `houseScenes`, `#arch=` share 500 error, overlap header/HUD 1280/768/390px) serta mengkalibrasi `AgXToneMapping` + `SRGBColorSpace` + 4 preset (`0%` clipping putih) + demand-driven 60 FPS loop (`85/85` tes `apps/studio-3d`, `8/8` `modul-rab-arena`, `7/7` `apps/web`, `check-3d-canvas-e2e.mjs` `ok: true`). Penilaian diturunkan jujur ke `80/100` (`SIAP_TERBATAS`) karena roadmap Fase 2–5 (`02-R4`..`02-R7`) dan deploy produksi rilis upgrade (`02-R8`) masih terbuka.
