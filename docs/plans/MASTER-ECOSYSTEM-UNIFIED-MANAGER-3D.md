# MASTER: Unified Manager AI × Estimator × RAB × Studio 3D

Status: IMPLEMENTASI LOKAL TERVALIDASI; DEPLOYMENT TERBUKA. Tanggal: 2026-12-23.
Pelaksana: `deepseek-coder`. Verifikator: `deepseek-qa`.
Semua path relatif terhadap root `monefyi`. Nomor baris adalah anchor saat dokumen ditulis; cocokkan nama simbol sebelum mengedit.

## 0. Aturan eksekusi

1. Jangan membaca atau mengedit `**/*.generated.json` dan `workflowDiagramUri.ts`.
2. Satu tiket menyentuh maksimal 4 file, termasuk test. Jika butuh file kelima, berhenti dan laporkan.
3. File raksasa (`EstimatorForm.tsx`, `EstimatorListPage.tsx`, `chatCommandEngine.ts`, `conversationalCopilotService.ts`, `store.ts`, `Viewport.tsx`) hanya boleh menerima sisipan kecil. Logika baru masuk modul baru.
4. Backend aktif: `my-supabase-project/supabase/`. Migrasi dan Edge Function tidak di-deploy tanpa persetujuan pemilik; sebelum deploy, item tetap di `remainingItems` readiness.
5. Pertahankan perubahan working tree yang sudah ada.
6. `service_role` hanya di Edge Function. Tidak pernah ada di bundle web/Studio, URL, `postMessage`, atau log.
7. AI tidak pernah menentukan harga. Harga berasal dari pricelist organisasi atau engine RAB.

## 1. Kondisi saat ini

| # | Temuan | Anchor | Tiket |
|---|---|---|---|
| F1 | Default `wallGap=500`, sehingga backsplash efektif 480 mm walau `backsplashHeight=600`, karena `backsplashAuto=true` | `apps/studio-3d/src/lib/constants.ts:112-113` | UM-01 |
| F2 | `setSettings` dan `setCountertop` tidak menata ulang kabinet atas; `setBacksplashHeight` sudah | `store.ts:647-648`, `store.ts:700` | UM-01 |
| F3 | Compiler furniture mengisi `backsplashHeight` tetapi tetap memakai `wallGap=500` dan mode auto, sehingga input diabaikan | `mcp/froyekFurnitureCompiler.ts:872-879` | UM-07 |
| F4 | ProjectDoc hanya menerima `bifold/two/one`; `diagonal` dan `open_corner` hilang saat round trip | `projectdoc/schema.ts:124`, `projectdoc/adapter.ts:129` | UM-02 |
| F5 | "kabinet atas 2 susun", "tinggi kabinet atas 80 cm", dan "pintu bawah warna sage, atas putih" salah ditafsirkan | `engine/ai-assistant.ts`, blok 3, 9, 13 | UM-04 |
| F6 | `depth`, `normal`, `segment` hanya salinan gambar `shaded` | `render/passes.ts:4` | UM-11 |
| F7 | Endpoint render kosong menghasilkan provider mock tanpa pembeda produksi | `render/provider.ts`, `providerFromAdmin` | UM-11 |
| F8 | Allowlist menerima `froyek-<apa saja>.vercel.app`; pihak luar dapat mendaftarkan nama seperti itu | `architecture/bridgeRuntime.ts:83` | UM-08 |
| F9 | Bridge hanya membawa `HouseSceneV1`; belum ada konteks deal atau pesan Manager | `architecture/contract.ts:570` | UM-05, UM-08 |

`cabinetSig` (`projectdoc/reconcile.ts:5`) sudah memuat dims, material, config, dan settings. Field baru di `ItemConfig` atau `Materials` otomatis memicu rebuild; jangan membuat sidik kedua.

## 2. Pilar A: Memori dan Manager AI

Satu deal memakai satu sesi di `planner_agent_chat_sessions`. Estimator dan Studio membaca konteks yang sama melalui `DealMemoryEnvelope`. Tidak ada tabel chat baru.

```ts
export const dealMemoryEnvelopeSchema = z.object({
  schemaVersion: z.literal('DealMemoryEnvelopeV1'),
  orgId: z.string().uuid(),
  dealId: z.string().uuid(),
  sessionId: z.string().uuid().nullable(),
  estimationId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  revision: z.number().int().min(1),
  customer: z.object({ displayName: z.string().max(120) }).strict(),
  brief: z.object({
    roomKind: z.enum(['kitchen', 'wardrobe', 'tv', 'study', 'vanity', 'house', 'other']),
    dimsMm: z.object({
      w: z.number().positive(), d: z.number().positive(), h: z.number().positive(),
    }).partial().optional(),
    style: z.string().max(60).optional(),
    budgetRp: z.number().int().nonnegative().optional(),
  }).strict(),
  decisions: z.array(z.object({
    key: z.string().max(60), value: z.string().max(240),
    source: z.enum(['user', 'manager_ai', 'studio']), at: z.string().datetime(),
  }).strict()).max(40),
  lessons: z.array(z.string().max(320)).max(5),
  rollingSummary: z.string().max(680),
}).strict();
```

- Telepon dan alamat pelanggan sengaja tidak masuk envelope. `.strict()` menolaknya.
- `lessons` diambil lewat `selectRelevantAiLessons(..., 5)` di `apps/web/src/lib/chat/aiLessons.ts:395`. Penulisan pelajaran tetap tunduk pada RLS manager.
- `rollingSummary` memakai batas 680 karakter dari `buildRollingSummary`.
- Keputusan dengan `key` sama: yang terbaru menang, tetapi sumber `manager_ai` tidak boleh menimpa `user`.
- Teks pengguna, pelajaran, dan ringkasan adalah data, bukan instruksi sistem.

### Tabel baru (satu migrasi)

```sql
CREATE TABLE IF NOT EXISTS public.planner_deal_contexts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  estimation_id uuid NULL REFERENCES public.planner_estimations(id) ON DELETE CASCADE,
  session_id uuid NULL REFERENCES public.planner_agent_chat_sessions(id) ON DELETE SET NULL,
  envelope jsonb NOT NULL,
  design jsonb NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, estimation_id)
);

CREATE TABLE IF NOT EXISTS public.planner_studio_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.planner_deal_contexts(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  target_origin text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  session_hash text NULL UNIQUE,
  session_expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

- Keduanya `ENABLE ROW LEVEL SECURITY` dan `REVOKE ALL ... FROM PUBLIC, anon, authenticated`.
- `planner_deal_contexts`: grant SELECT/INSERT/UPDATE untuk `authenticated`; policy `USING` dan `WITH CHECK` memakai `org_id IN (SELECT public.planner_auth_org_ids())`.
- `WITH CHECK` juga memastikan estimasi dan sesi yang dirujuk memiliki `org_id` yang sama. FK saja tidak mencegah rujukan lintas organisasi.
- `planner_studio_handoffs`: tanpa policy dan grant untuk `authenticated`. Hanya Edge Function.
- Pembaruan memakai compare-and-swap: `UPDATE ... SET revision = revision + 1 WHERE id = ? AND revision = ?`. Nol baris berarti konflik; muat ulang lalu gabungkan, jangan menimpa.

## 3. Pilar B: Handoff dan bridge

### 3.1 Handoff tanpa JWT di URL

1. Web memanggil `studio-handoff` aksi `create` dengan JWT di header. Fungsi memverifikasi keanggotaan organisasi dan bahwa deal milik organisasi tersebut.
2. Server membuat kode acak 32 byte, menyimpan SHA-256 saja, TTL 60 detik.
3. Web membuka Studio dengan `#handoff=<code>`. Fragment tidak dikirim ke server dan tidak masuk access log.
4. Studio segera menghapus fragment dengan `history.replaceState`, lalu memanggil aksi `exchange`.
5. Penukaran bersifat atomik dan sekali pakai:

```sql
UPDATE public.planner_studio_handoffs
SET used_at = now(), session_hash = $2, session_expires_at = now() + interval '30 minutes'
WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now() AND target_origin = $3
RETURNING org_id, user_id, deal_id;
```

6. Respons berisi envelope, desain, dan token sesi opaque yang hanya disimpan di memori. Token tidak masuk `localStorage`.
7. Setiap aksi sesi memeriksa ulang masa berlaku dan keanggotaan pengguna. `org_id` selalu diambil dari baris handoff, bukan dari body.

Kode salah, kedaluwarsa, dan sudah dipakai menghasilkan galat yang sama: `HANDOFF_INVALID`. Terapkan rate limit melalui `_shared/rateLimit.ts`. Header `Origin` adalah lapisan tambahan, bukan bukti identitas.

### 3.2 Pesan

`FROYEK_3D_INIT` mendapat field opsional `dealMemory`. Field dan pesan baru divalidasi dengan skema terpisah sebelum `froyekBridgeMessageSchema`, sehingga kontrak `HouseSceneV1` di RAB tidak berubah.

```ts
const managerBase = {
  nonce: z.string().min(16),
  requestId: z.string().uuid(),
  dealId: z.string().uuid(),
};

export const managerQuerySchema = z.object({
  type: z.literal('FROYEK_3D_MANAGER_QUERY'), ...managerBase,
  query: z.discriminatedUnion('kind', [
    // Studio -> Host
    z.object({ kind: z.literal('get_context') }),
    z.object({ kind: z.literal('price_design'), design: z.unknown() }),
    // Host -> Studio
    z.object({ kind: z.literal('generate_design'), utterance: z.string().min(1).max(2000) }),
    z.object({ kind: z.literal('apply_design'), design: z.unknown(), baseRevision: z.number().int().min(0) }),
  ]),
}).strict();

export const managerEventSchema = z.object({
  type: z.literal('FROYEK_3D_MANAGER_EVENT'), ...managerBase,
  event: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('context'), dealMemory: dealMemoryEnvelopeSchema }),
    z.object({ kind: z.literal('price_result'), totalRp: z.number().int().nonnegative(), unpricedTags: z.array(z.string()).max(100) }),
    z.object({ kind: z.literal('design_preview'), design: z.unknown(), message: z.string().max(1000) }),
    z.object({ kind: z.literal('design_applied'), revision: z.number().int().min(1) }),
    z.object({ kind: z.literal('render_ready'), imageDataUrl: z.string().max(12_000_000), driftScore: z.number().min(0).max(1) }),
    z.object({ kind: z.literal('error'), code: z.string().max(60), message: z.string().max(300) }),
  ]),
}).strict();
```

Aturan keamanan:

- Cek berurutan: origin, `event.source`, nonce, `dealId`, skema.
- Pesan Manager memakai allowlist ketat: origin sendiri, `https://froyek.com`, `https://*.froyek.com`, dan localhost hanya di mode dev. Host preview Vercel harus didaftarkan persis melalui env.
- `requestId` disimpan untuk deduplikasi (maksimal 200). Timeout 20 detik; 90 detik untuk `generate_design`.
- `design: unknown` wajib lolos parser desain sebelum menyentuh store.
- Pada `readOnly`, tolak `apply_design`. Jika `baseRevision` usang, tolak dengan `REVISION_CONFLICT`.
- Jangan memakai `BroadcastChannel` untuk pesan Manager.

## 4. Pilar C: Estimator command-first

| Intent | Contoh | Hasil |
|---|---|---|
| `quick_quote` | "penawaran kitchen set 3 meter HPL" | Draft lewat `parseEstimatorChatPrompt` |
| `design_first` | "buatkan desain dapur L minimalis" | Workspace dan Studio |
| `revise_existing` | "ubah penawaran Bu Rina jadi duco" | Cari estimasi, tampilkan delta |
| `full_rab` | "hitung RAB rumah 2 lantai" | Alur RAB |

```ts
export type EstimatorIntent = 'quick_quote' | 'design_first' | 'revise_existing' | 'full_rab';
export interface IntentDecision {
  intent: EstimatorIntent;
  confidence: number;
  reason: string;
  missing: string[];
  candidates: { estimationId: string; label: string }[];
}
export function routeEstimatorIntent(text: string, ctx: IntentContext): IntentDecision;
```

- Prioritas: revisi eksplisit, RAB bangunan, desain, lalu penawaran cepat.
- `confidence < 0.6` atau lebih dari satu kandidat: tampilkan pilihan, jangan memilih diam-diam.
- Rute baru `/app/estimator/workspace/:id`, didaftarkan sebelum `:id`. Workspace memakai estimasi yang sudah tersimpan.
- Desktop: panel kiri Manager (sekitar 38%), panel kanan tab Konsep 2D, 3D, dan Harga. Di bawah 1024 px: satu panel dengan tab.
- Konsep 2D adalah SVG deterministik dari desain, bukan gambar AI.
- Setiap perubahan harga atau item menampilkan pratinjau dan membutuhkan persetujuan.
- Status `accepted` dan `converted` hanya baca. Revisi dibuat melalui `duplicateEstimation`.

## 5. Pilar D: Kabinet dan `FroyekDesignV3`

### 5.1 Rumus tata letak

```text
wallGap       = countertop.thickness + backsplashHeight = 20 + 600 = 620 mm
wallBottomY   = baseHeight + wallGap                    = 850 + 620 = 1470 mm
wallHeight    = globalCabinetHeight - wallBottomY       = 2400 - 1470 = 930 mm
satu susun    : tier1 = wallHeight
dua susun     : tier1 + tier2 = wallHeight
```

- Dokumen lama mempertahankan `wallGap` yang tersimpan. Hanya proyek baru yang mendapat 620.
- Perubahan `wallGap` pada mode auto mengubah backsplash. Perubahan `backsplashHeight` manual mengubah `wallGap`. Perubahan tebal meja mempertahankan tinggi backsplash dan menggeser `wallGap`.
- `wallTier1HeightMm` adalah susun bawah, `wallTier2HeightMm` susun atas; masing-masing minimal 250 mm.
- "Tinggi kabinet atas 80 cm" mengubah `globalCabinetHeight = wallBottomY + 800`, sehingga invariant tetap berlaku. Kabinet tall ikut menyesuaikan.
- `wallTier2DepthMm` default sama dengan `wallDepth`, rentang 250–650 mm.
- `doubleStack` dan `upperTierHeight` lama dibaca sebagai alias: `tier2 = upperTierHeight ?? 350`.

### 5.2 Field baru

```ts
// ItemConfig
wallTier1HeightMm?: number;
wallTier2HeightMm?: number;
wallTier2DepthMm?: number;
gasAccessStyle?: 'pull_out' | 'swing_door' | 'open_niche'; // default 'pull_out'
// cornerDoorStyle: samakan ProjectDoc dengan lima nilai di types.ts
// Materials
toeKickColor?: string; // dipakai saat toeKickFollowsDoor=false
```

### 5.3 Enam zona material

| Zona | Tujuan yang ada |
|---|---|
| `upper_door` | `applyScope('wall')`, `doorColor` |
| `lower_door` | `applyScope('base')`, `doorColor` |
| `carcass` | `bodyColor`, `bodyFollowsDoor=false` |
| `countertop` | `settings.countertop.type/color` |
| `backsplash` | `settings.countertop.backsplashColor` |
| `toe_kick` | `toeKickColor`, `toeKickFollowsDoor=false` |

Mengubah pintu tidak boleh mengubah `carcass`. Satu perintah multi-zona menghasilkan satu langkah undo.

### 5.4 Skema V3

```ts
export type DesignCell = {
  id: string;
  size: { mm: number } | { fr: number };
  split?: 'rows' | 'columns';
  cells?: DesignCell[];
  front?: 'none' | 'swing_left' | 'swing_right' | 'double' | 'lift_up' | 'flap_down' | 'sliding' | 'drawer' | 'glass';
  content?: 'empty' | 'shelves' | 'hanger' | 'appliance' | 'gas' | 'sink';
  shelves?: number;
  pricingTags?: PricingTag[];
};

export type PricingTag = {
  tag: string;                       // contoh: 'kabinet.pintu.hpl'
  unit: 'm1' | 'm2' | 'unit' | 'titik';
  qty: number;                       // dihitung ulang oleh compiler
};

export type SurfacePattern = {
  kind: 'plain' | 'slat' | 'shaker' | 'fluted' | 'grid' | 'beadboard';
  direction?: 'vertical' | 'horizontal';
  pitchMm?: number; grooveMm?: number; reliefMm?: number;
};

export type FroyekDesignV3 = {
  schemaVersion: 'FroyekDesignV3';
  projectName: string;
  units: Array<{
    id: string; label: string;
    category: 'base' | 'wall' | 'tall' | 'wardrobe' | 'tv' | 'desk' | 'vanity' | 'custom';
    positionMm: { x: number; y: number; z: number };
    rotationDeg: number;
    dimsMm: { w: number; h: number; d: number };
    boardMm: number;
    split: 'rows' | 'columns';
    cells: DesignCell[];
    surfacePattern?: SurfacePattern;
    materials: Partial<Record<'upper_door' | 'lower_door' | 'carcass' | 'countertop' | 'backsplash' | 'toe_kick', string>>;
    pricingTags?: PricingTag[];
  }>;
  customAssemblies: Array<{
    id: string; label: string;
    originMm: { x: number; y: number; z: number };
    parts: Array<{
      kind: 'box' | 'cylinder' | 'sphere' | 'torus' | 'prism';
      sizeMm: { w: number; h: number; d: number };
      offsetMm: { x: number; y: number; z: number };
      color: string;
    }>;
    pricingTags: PricingTag[];
  }>;
  settings?: { backsplashHeightMm?: number; countertopThicknessMm?: number };
};
```

Batas validasi: kedalaman sel 6, total sel 400, unit 60, assembly 40, part per assembly 80, dimensi 1–12.000 mm, angka finite, ID unik. Kedalaman dan jumlah dicek secara iteratif sebelum parse rekursif, supaya input jahat tidak menghabiskan stack.

Pembagian sel:

```text
bersih    = panjang induk dalam - boardMm * (jumlah anak - 1)
sisa      = bersih - jumlah semua mm
ukuran fr = floor(sisa * fr / total fr); sisa pembulatan masuk ke anak fr terakhir
```

`sisa < 0`, atau `sisa != 0` tanpa anak `fr`, adalah galat validasi dengan path sel. Compiler tidak mengecilkan ukuran diam-diam.

Target kompilasi adalah `ProjectData`. Unit sederhana memakai item dan `cabinetTiers` yang ada. Struktur bersarang dan assembly dipetakan ke item `custom` dengan `customShapes`. Struktur bersarang belum tentu menghasilkan cutting list penuh; compiler wajib menambah `notices` dengan severity `limitation`, bukan menganggapnya siap produksi.

Harga: tag dicocokkan ke pricelist organisasi. Tag tanpa pasangan masuk `unpricedTags`, ditampilkan sebagai "belum ada harga", dan tidak dihitung sebagai Rp0 secara diam-diam. Penawaran tidak dapat dikirim selama daftar ini tidak kosong.

### 5.5 Lapisan AI

| Lapis | Kapan | Mekanisme |
|---|---|---|
| 0 | Perintah dikenal penuh | Parser lokal, tanpa jaringan |
| 1 | Ubahan pada desain yang ada | Delta `Command[]` lewat `ai/gateway.ts`, maksimal 20 |
| 2 | Desain baru | `FroyekDesignV3` penuh, divalidasi, satu kali perbaikan |

Lapis 0 hanya diterapkan bila seluruh klausa dipahami. Jika sebagian gagal, seluruh kalimat naik ke Lapis 1 tanpa mutasi parsial. Lapis 2 selalu pratinjau. Jika gagal setelah satu perbaikan, tampilkan galat; jangan mengganti dengan desain contoh.

## 6. Pilar E: Render dan penawaran

- `depth`: `MeshDepthMaterial`, near/far mengikuti bounding box. `normal`: `MeshNormalMaterial`. `segment`: warna datar deterministik per ID item.
- `crease`: `EdgesGeometry` dengan ambang 25°, garis hitam di latar putih. Tambahkan sebagai field opsional pada tipe lokal di `passes.ts`.
- Semua pass memakai kamera, resolusi, dan frame yang sama. Gizmo, label, dan dimensi disembunyikan.
- Material, background, ukuran, dan visibilitas dipulihkan dalam `finally`; render target dan material sementara di-`dispose`.
- Drift dihitung dari peta tepi hasil dibanding `crease`, memakai `driftScore`. Skor di atas 0,35 ditandai "struktur berubah" dan tidak dapat menjadi gambar penawaran.
- Provider mock hanya untuk dev/test. Di produksi tanpa endpoint, tampilkan "Render AI belum dikonfigurasi" tanpa memotong kredit.
- Kunci provider tidak boleh berada di browser. Endpoint render harus berupa proxy server.
- Poster dibuat deterministik di web: gambar, nama proyek, ukuran, material, total, dan masa berlaku. Teks harga tidak pernah dibuat model gambar.
- Hasil disimpan ke slot gambar estimasi pertama yang kosong. Jika ketiga slot penuh, pengguna memilih slot. Upload mengikuti path dan policy `estimation_images` pada migrasi `20260607120000`.
- Setelah tersimpan, kirim `ESTIMATION_UPDATED_EVENT` agar form dan daftar memuat ulang.

## 7. Kontrak Patch Batch

Perintah verifikasi, dijalankan dari root:

- Studio: `(cd apps/studio-3d && npx tsc --noEmit --skipLibCheck -p tsconfig.json && npx vitest run <test>)`
- Web: `(cd apps/web && npx tsc --noEmit && npx vitest run <test>)`

### Gelombang 1: Fondasi kabinet

#### UM-01: Invariant tata letak. Dependensi: tidak ada

- File: `apps/studio-3d/src/lib/cabinetLayout.ts` (baru), `apps/studio-3d/src/lib/constants.ts`, `apps/studio-3d/src/store.ts`, `apps/studio-3d/tests/um01-layout.test.ts` (baru).
- Signature: `resolveLayoutSettings(prev: ProjectSettings, patch: Partial<ProjectSettings>): ProjectSettings`; `relayoutWallItems(items: Item[], settings: ProjectSettings): Item[]`.
- `setSettings`, `setCountertop`, dan `setBacksplashHeight` memakai helper yang sama.
- Vitest: default 620/600/1470; `setSettings({wallGap})` langsung menggeser item atas; tebal meja 30 menghasilkan gap 630; dokumen lama 500 tidak berubah; satu undo memulihkan semuanya.
- Jika test lama mengunci nilai 500, laporkan daftarnya sebelum mengubah.

#### UM-02: Kontrak field kabinet. Dependensi: UM-01

- File: `apps/studio-3d/src/types.ts`, `apps/studio-3d/src/projectdoc/schema.ts`, `apps/studio-3d/src/projectdoc/adapter.ts`, `apps/studio-3d/tests/um02-projectdoc-fields.test.ts` (baru).
- Tambahkan field 5.2 dan lima nilai `cornerDoorStyle`; semuanya opsional.
- Vitest: round trip semua field; `diagonal` dan `open_corner` bertahan; dokumen lama tetap valid; nilai di luar rentang ditolak; `cabinetSig` berubah saat tier berubah.

#### UM-03: Geometri kabinet. Dependensi: UM-02

- File: `apps/studio-3d/src/generators/cabinets.ts`, `apps/studio-3d/src/generators/corner.ts`, `apps/studio-3d/src/generators/accessories.ts`, `apps/studio-3d/tests/um03-geometry.test.ts` (baru).
- Dua susun dengan kedalaman berbeda, tiga gaya akses gas, warna toe kick, gaya sudut.
- Vitest: bounding box dua susun sama dengan `wallHeight`; tier 2 yang lebih dalam sejajar di dinding belakang; `pull_out` tidak berubah dari perilaku lama; `open_niche` tanpa pintu; tidak ada koordinat NaN.

#### UM-04: Parser Lapis 0 dan zona material. Dependensi: UM-02

- File: `apps/studio-3d/src/engine/localIntentParser.ts` (baru), `apps/studio-3d/src/lib/materialZones.ts` (baru), `apps/studio-3d/src/engine/ai-assistant.ts`, `apps/studio-3d/tests/um04-parser.test.ts` (baru).
- Signature: `parseLocalIntents(text: string): { intents: LocalIntent[]; unparsed: string[] }`; `applyMaterialZones(patch: MaterialZonePatch): void`.
- Klausa tanpa subjek mewarisi subjek sebelumnya: "pintu bawah sage, atas putih" menghasilkan dua zona pintu.
- Vitest: tiga kalimat F5; "80 cm", "800 mm", "0,8 m" setara; "jangan 2 susun"; klausa tak dikenal tidak memutasi store; satu undo untuk multi-zona.

### Gelombang 2: Kontrak dan server

#### UM-05: Kontrak memori dan Manager. Dependensi: tidak ada

- File: `apps/web/src/services/manager/managerContract.ts`, `apps/studio-3d/src/architecture/managerContract.ts`, `apps/web/src/services/manager/__tests__/managerContract.test.ts`, `apps/studio-3d/tests/um05-manager-contract.test.ts` (semua baru).
- Isi: skema bagian 2 dan 3.2 di kedua workspace, serta `mergeDecisions(prev, next)`.
- Vitest: fixture valid dan invalid yang identik di kedua test; telepon ditolak; nonce pendek ditolak; keputusan `user` tidak ditimpa `manager_ai`.

#### UM-06: Handoff dan RLS. Dependensi: UM-05

- File: `my-supabase-project/supabase/migrations/20261223100000_unified_manager_deals.sql`, `my-supabase-project/supabase/functions/studio-handoff/index.ts`, `my-supabase-project/supabase/functions/_shared/studioHandoff.ts`, `apps/web/src/services/manager/__tests__/studioHandoff.test.ts` (semua baru).
- Logika murni di `_shared` menerima store dan clock sebagai argumen, tanpa impor Deno, agar dapat diuji Vitest.
- Vitest: kode sekali pakai; dua penukaran bersamaan hanya satu berhasil; kedaluwarsa; origin salah; deal organisasi lain ditolak; pengguna yang dikeluarkan kehilangan sesi; kode mentah tidak tersimpan.
- Tambahan: `deno check` bila Deno tersedia; uji RLS dengan dua organisasi di Supabase lokal. Catat bila tidak dijalankan.

#### UM-07: `FroyekDesignV3` dan Lapis 2. Dependensi: UM-01, UM-02

- File: `apps/studio-3d/src/design/froyekDesignV3.ts` (baru), `apps/studio-3d/src/mcp/froyekFurnitureCompiler.ts`, `apps/studio-3d/src/ai/gateway.ts`, `apps/studio-3d/tests/um07-design-v3.test.ts` (baru).
- Signature: `parseFroyekDesignV3(raw: unknown): ParseResult`; `resolveCells(...)`; `compileFroyekDesignV3(design): ProjectData`; `AiGatewayResult.design?: FroyekDesignV3`.
- `isFroyekFurnitureCandidate` dan `compileFroyekFurnitureToProjectData` mendelegasikan V3. `autoImport.ts` sudah mendeteksi `units[]`, jadi tidak perlu diubah.
- Perbaiki F3: `backsplash.heightM` eksplisit menetapkan `wallGap`.
- Vitest: mm + fr berjumlah tepat; kelebihan ukuran ditolak dengan path; kedalaman 7 ditolak; ID ganda ditolak; V1/V2 tanpa backsplash eksplisit memakai default baru; galat model kedua tidak menghasilkan desain contoh.

### Gelombang 3: Integrasi

#### UM-08: Runtime bridge Manager. Dependensi: UM-05, UM-06, UM-07

- File: `apps/studio-3d/src/architecture/managerBridge.ts` (baru), `apps/studio-3d/src/architecture/bridgeRuntime.ts`, `apps/web/src/services/froyek3dBridge.ts`, `apps/studio-3d/tests/um08-manager-bridge.test.ts` (baru).
- Signature Studio: `handleManagerMessage(event, deps): ManagerHandleResult`; `consumeHandoffFromHash(): Promise<HandoffSession | null>`; `isStrictManagerOrigin(origin): boolean`.
- Signature Web: opsi `dealMemory`, `onManagerQuery`, dan `onManagerEvent` pada `createFroyek3dHostSession`; method `sendManagerQuery`.
- Vitest: `froyek-evil.vercel.app` ditolak; nonce atau deal salah ditolak; `requestId` ganda sekali proses; `readOnly`; revisi usang; INIT lama tanpa `dealMemory` tetap bekerja; fragment dihapus sebelum request.
- Jalankan juga `froyek-studio-sync.test.ts` dan `estimator-launch.test.ts`.

#### UM-09: Router intent dan layanan deal. Dependensi: UM-05, UM-06

- File: `apps/web/src/services/manager/estimatorIntentRouter.ts`, `apps/web/src/services/manager/dealMemoryService.ts`, `apps/web/src/services/manager/__tests__/estimatorIntentRouter.test.ts`, `apps/web/src/services/manager/__tests__/dealMemoryService.test.ts` (semua baru).
- Signature: `loadOrCreateDeal(orgId, estimationId)`; `saveDeal(orgId, dealId, envelope, expectedRevision)`; `createStudioHandoff(orgId, dealId)`.
- Setiap query menyertakan `.eq('org_id', orgId)` walaupun RLS aktif.
- Vitest: empat intent; ambigu mengembalikan kandidat; `org_id` ada di setiap query; konflik revisi tidak menimpa; mode demo tidak memanggil Supabase.

#### UM-10: Workspace split view. Dependensi: UM-08, UM-09

- File: `apps/web/src/components/estimator/manager/ManagerWorkspace.tsx` (baru), `apps/web/src/pages/estimator/EstimatorRoutes.tsx`, `apps/web/src/pages/estimator/EstimatorListPage.tsx`, `apps/web/src/components/estimator/manager/__tests__/ManagerWorkspace.test.tsx` (baru).
- `EstimatorListPage.tsx` hanya mendapat satu import dan satu titik render command bar yang diekspor dari `ManagerWorkspace.tsx`.
- Vitest: rute workspace tidak tertangkap `:id`; perubahan menunggu persetujuan; estimasi `accepted` hanya baca; tag tanpa harga memblokir pengiriman; tab mobile.

### Gelombang 4: Render dan penutup alur

#### UM-11: Kunci struktur render. Dependensi: UM-03

- File: `apps/studio-3d/src/render/passes.ts`, `apps/studio-3d/src/render/provider.ts`, `apps/studio-3d/src/components/editor/RenderAi.tsx`, `apps/studio-3d/tests/um11-render-passes.test.ts` (baru).
- Signature: `captureStructurePasses(input: { renderer; scene; camera; width; height; seed }): StructurePasses`.
- Vitest dengan renderer tiruan: empat pass berbeda; state pulih saat render melempar galat; produksi tanpa endpoint tidak memotong kredit; drift tinggi memblokir ekspor.
- Verifikasi visual di browser wajib, karena renderer tiruan tidak membuktikan hasil WebGL.

#### UM-12: Poster dan round trip. Dependensi: UM-10, UM-11

- File: `apps/web/src/services/manager/offerPoster.ts` (baru), `apps/web/src/services/manager/studioResultService.ts` (baru), `apps/web/src/components/estimator/manager/ManagerWorkspace.tsx`, `apps/web/src/services/manager/__tests__/studioResult.test.ts` (baru).
- Signature: `buildOfferPosterSvg(input): string`; `applyStudioResult(orgId, estimationId, result, approval)`.
- Vitest: nama pelanggan di-escape dalam SVG; slot penuh tidak ditimpa; event ganda tidak mengunggah dua kali; estimasi organisasi lain ditolak; drift tinggi ditolak; event pembaruan terkirim setelah simpan berhasil.

## 8. Urutan

```text
UM-01 -> UM-02 -> UM-03 ----------------------> UM-11 --+
             +--> UM-04                                 |
             +--> UM-07 --+                             +--> UM-12
UM-05 -> UM-06 -----------+--> UM-08 --+--> UM-10 ------+
             +--> UM-09 ---------------+
```

UM-01 dan UM-05 dapat dimulai paralel. UM-03, UM-04, dan UM-07 dapat paralel setelah UM-02.

## 9. Gerbang selesai

1. Typecheck dan seluruh Vitest di workspace yang disentuh lulus.
2. `deepseek-qa` memeriksa secret, RLS, `org_id`, dan fallback mock.
3. Uji ujung ke ujung: perintah, desain, persetujuan, harga, render, poster, estimasi.
4. Perbarui dokumen modul 02, 04, dan 07 serta `data/readiness/froyek-readiness.json`; daftarkan dokumen ini di `contextualDocs[]`.
5. Jalankan `node scripts/sync-readiness.mjs`, lalu `node scripts/sync-readiness.mjs --check`. Artefak generated hanya boleh berubah lewat skrip ini.
6. Skor tidak naik sebelum migrasi dan Edge Function benar-benar di-deploy dan diverifikasi.

## 10. Keputusan pemilik

- Persetujuan deploy migrasi dan `studio-handoff`.
- Penyedia dan biaya render AI produksi.
- Tag harga awal dan pemetaannya ke pricelist organisasi.
