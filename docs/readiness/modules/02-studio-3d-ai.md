# 02 · Studio 3D Arsitek, Kabinet & AI Co-pilot

- **Route / Permukaan:** `3d.intero.id` · `3d.froyek.com` · Modal `?embed=1` di Froyek
- **Lokasi Kode:** `apps/studio-3d/src/` (`@froyek/studio-3d`), `intero/3d-intero-app/src/architecture/`, `apps/web/src/services/froyek3dBridge.ts`, `apps/web/src/components/studio3d/Froyek3DStudioModal.tsx`
- **Bobot Ekosistem:** `15%`
- **Skor Terkini:** **92 / 100** (`SIAP_PAKAI`) · Target: `92 / 100`
- **Sumber Bukti:** `docs/plans/FROYEK-3D-ARCHITECT-STUDIO.md` · `docs/plans/RAB-3D-INTERO-BRIDGE.md` · `modul-rab-arena/scripts/check-studio-bridge-e2e.mjs` · `apps/studio-3d/scripts/check-3d-canvas-e2e.mjs`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 92 |
| Akurasi Data | 90 |
| Kelengkapan Fitur | 90 |
| Keamanan & Deploy | 95 |
| Pengujian Otomatis | 95 |

## Sudah Selesai & Terbukti
- **`02-D1` Kontrak kanonik `HouseSceneV1` & sinkronisasi 2 arah ke Engine RAB:** `contract.ts`, `houseSceneContract.ts` (2/2 tes), `bridgeRuntime.ts`, `froyek3dBridge.ts` (2/2 tes).
- **`02-D2` Toolset lengkap Arsitek Mudah & Pro, Denah 2D SVG, & Ekspor `.glb`/`.obj`:** `3d-intero-app` lulus `16/16` file / `68/68` tes Vitest + `vite build` + 0 error TS di modul baru.
- **`02-D3` AI Co-pilot Arsitek (teks + suara `id-ID` + chip konteks klik 3D + diff preview + undo):** `aiArchitect.ts`, `commands.ts`, & `AiAssistant.tsx` mempertahankan fitur Kitchen Set 100%.
- **`02-D4` Deploy produksi `main` (`ef65a6c`) -> live di `https://3d.intero.id`:** Vercel status `success` & HTTP `200`.
- **`02-D5` Migrasi `apps/studio-3d/`, Isolasi Froyek, & Deploy Produksi `https://3d.froyek.com` (Merge `218fc85f`):** Redirect `308` ke `3d.intero.id` dihapus (`vercel.json`, `apps/landing/next.config.ts`, dll.), `kitchen_users` diputus, origin+nonce bridge 2-arah tervalidasi (`check-studio-bridge-e2e.mjs` `ok: true` + `MISSING_NONCE`), `apps/studio-3d` lulus `17/17` file / `79/79` tes, dan deploy `--prod` ke `estimator-ddailbhk6-interoproject.vercel.app` (`https://3d.froyek.com`) terbukti live via `curl -sI` (`HTTP/2 200`, CSP `frame-ancestors`) serta Playwright smoke (`?bridge=1&nonce=smoke123` -> title `"Froyek 3D Studio"`, `pageErrors: []`, `0` `/api/3d/auth/*`).
- **`02-D6` Perbaikan Export `.glb`, Suite E2E Playwright WebGL Kanvas, & Workflow CI (Commit `38a06adb`):** Memperbaiki `TopToolbar.tsx`/`file-actions.ts`/`SceneController.ts`/`persistence.ts` agar **"Export glTF (.glb)"** benar-benar mengunduh file `.glb` (`architecture-geometry-meshes.test.ts` `17/17` file / `79/79` tes), menambah suite [`check-3d-canvas-e2e.mjs`](apps/studio-3d/scripts/check-3d-canvas-e2e.mjs) lulus lokal, serta menambah CI [`.github/workflows/studio-3d-e2e.yml`](.github/workflows/studio-3d-e2e.yml).
- **`02-D7` Deploy Produksi Proyek Terpisah `froyek-studio-3d` (`38a06adb`) & E2E WebGL Kanvas Live pada `https://3d.froyek.com`:** Deploy via `studio-3d-deploy.yml` (Run `#46979973287` sukses), domain `3d.froyek.com` dipindah atomik dari `estimator` ke `froyek-studio-3d` (`HTTP/2 200`, `3.089.850 B`), dan `STUDIO_3D_URL=https://3d.froyek.com node apps/studio-3d/scripts/check-3d-canvas-e2e.mjs` lulus penuh (`ok: true`, `drawWall`, `sectionCut` `2.5m`, `blueprint2dOk: true`, unduh `Rumah_Tropis_Modern_70m.glb` `532.796 B` magic `"glTF"`, bridge 2-arah `levels 2 -> 3`, `authRequests: []`, `pageErrors: []`).

## Belum Selesai / Blocker Terbuka
- *(Tidak ada blocker tersisa pada Modul 02; target kesiapan `92/100` telah tercapai).*

## Riwayat Update Agent
- **2026-12-01 — Studio 3D Architect Builder (`74/100`):** Menyelesaikan Studio 3D Arsitek, AI Co-pilot, Denah 2D SVG, & bridge 2 arah. Skor ditahan `74` hingga deploy produksi selesai.
- **2026-12-02 — Release & Readiness Sync (`86/100`):** Merge ke `main` (`ef65a6c`) & deploy live ke `3d.intero.id` terverifikasi (`Vercel: success`, `HTTP 200`). Status naik ke `SIAP_PAKAI`.
- **2026-12-02 — Rekonsiliasi & Uji E2E 2-Arah `apps/studio-3d` (`86/100` tetap):** Memindahkan mesin utama ke `apps/studio-3d/`, menghapus redirect `308`, memutus login ganda `kitchen_users`, memperbaiki bug `?bridge=1` (`ArchInspectorPanel` & `StartChat`), dan membuktikan E2E 2-arah `check-studio-bridge-e2e.mjs` (`ok: true`). Skor ditahan `86` hingga deploy `--prod` `3d.froyek.com` terverifikasi live.
- **2026-12-02 — Rilis Produksi `https://3d.froyek.com` (`86/100` tetap):** Merge ke `main` (`218fc85f`) dan deploy `--prod` `apps/studio-3d` (`estimator-ddailbhk6-interoproject.vercel.app`) ke `https://3d.froyek.com` terverifikasi (`HTTP/2 200`, Playwright smoke `pageErrors: []`, `authRequests: []`). Item `02-R3` ditutup menjadi `02-D5`; skor jujur tetap `86/100` dengan `02-R2` tersisa.
- **2026-12-02 — Perbaikan Export `.glb`, E2E WebGL `check-3d-canvas-e2e.mjs`, & CI (`90/100`):** Menambahkan `02-D6` (commit `38a06adb`, `check-3d-canvas-e2e.mjs` lokal `ok: true` incl. `532.796 B` `.glb` magic `glTF` & `.github/workflows/studio-3d-e2e.yml`). Skor dinaikkan jujur ke `90/100` (ditahan di bawah target `92/100`) dengan `02-R2` terbuka menunggu deploy ulang pasca-reset kuota Vercel.
- **2026-12-03 — Rilis Proyek Khusus `froyek-studio-3d` & Lulus E2E WebGL Live (`92/100`):** Deploy `studio-3d-deploy.yml` (`#46979973287`), memindahkan `3d.froyek.com` secara atomik ke `froyek-studio-3d`, dan meluluskan `check-3d-canvas-e2e.mjs` langsung pada `https://3d.froyek.com` (`ok: true`, `.glb` `532.796 B`, `0` error/auth). Item `02-R2` ditutup menjadi `02-D7`; skor mencapai target `92/100`.
