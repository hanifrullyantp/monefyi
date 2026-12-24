import type { IncomingMessage, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { getDesignSchemaPayload, MAX_DESIGN_PAYLOAD_BYTES, MCP_EXAMPLE_DESIGNS } from './designSchema';
import {
  buildDirectViewerUrl,
  getDefaultDesignStore,
  type DesignStore,
  type McpAuthUser,
} from './designStore';
import { validateDesignPayload } from './designValidator';
import { buildWorkingDrawing, compileSceneV2, diagnoseSceneV2, FroyekSceneV2Schema, migrateHouseSceneV1ToV2, parseFroyekDsl, parseSceneV2, workingDrawingToDxf, type CompiledSceneV2, type FroyekSceneV2 } from '../kernel';
import { detectFurnitureCollisions } from '../architecture/geometry';
import { parseHouseSceneV1, type HouseSceneV1 } from '../architecture/contract';
import { workingDrawingToSvg } from '../kernel/workingDrawing';
import { getStudioCapabilities } from './capabilities';
import { buildStudioLink } from './studioLink';
import { getFurnitureSchemaPayload } from './furnitureSchema';
import { buildAutoImportUrl } from '../lib/autoImport';
import {
  authenticateBearerRequest,
  buildWwwAuthenticateHeader,
  defaultMcpRateLimiter,
  resolveBaseUrl,
  type SlidingWindowRateLimiter,
} from './oauth21';

export interface CreateFroyekMcpServerOptions {
  user: McpAuthUser;
  baseUrl: string;
  store?: DesignStore;
}

function jsonToolResponse(payload: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function requireScope(user: McpAuthUser, scope: 'design:read' | 'design:write'): boolean {
  return user.scopes.includes(scope);
}

const MAX_MCP_OUTPUT_BYTES = MAX_DESIGN_PAYLOAD_BYTES;

function parseHouseInput(input: unknown): HouseSceneV1 | null {
  return parseHouseSceneV1(input);
}

function houseSceneDrawing(
  scene: HouseSceneV1,
  opts: { view: 'denah' | 'tampak' | 'potongan'; cutHeight?: number; direction?: 'depan' | 'samping'; axis?: 'x' | 'y' | 'z'; position?: number },
) {
  const migrated = migrateHouseSceneV1ToV2(scene);
  if (!migrated) return null;
  const compiled = compileSceneV2(migrated);
  const drawing = buildWorkingDrawing(compiled, {
    view: opts.view,
    ...(opts.cutHeight !== undefined ? { cutHeight: opts.cutHeight } : {}),
    ...(opts.direction ? { direction: opts.direction } : {}),
    ...(opts.axis ? { axis: opts.axis } : {}),
    ...(opts.position !== undefined ? { position: opts.position } : {}),
  });
  return { compiled, drawing };
}

function boundedJsonToolResponse(payload: unknown, isError = false) {
  const result = jsonToolResponse(payload, isError);
  if (Buffer.byteLength(result.content[0].text, 'utf8') > MAX_MCP_OUTPUT_BYTES) {
    return jsonToolResponse({ ok: false, errors: ['OUTPUT_TOO_LARGE: hasil MCP melebihi batas 256 KB'] }, true);
  }
  return result;
}

/**
 * Membangun instance `McpServer` Froyek 3D Studio yang diikat ke pengguna terautentikasi OAuth 2.1 (`user`).
 * Tools resmi: `get_design_schema`, `validate_design`, `create_design`, `get_design`, `update_design`,
 * `list_designs`, `get_capabilities`, `parse_froyek_dsl`, `compile_froyek_scene_v2`,
 * `inspect_scene_diagnostics`, `generate_working_drawing`, `get_furniture_schema`,
 * `validate_froyek_furniture`, `build_studio_link`.
 */
export function createFroyek3dMcpServer(opts: CreateFroyekMcpServerOptions): McpServer {
  const store = opts.store ?? getDefaultDesignStore();
  const server = new McpServer(
    {
      name: 'froyek-3d-studio-mcp',
      version: '1.0.0',
    },
    {
      maxToolInputElements: 20_000,
    },
  );

  // 1. get_design_schema
  server.registerTool(
    'get_design_schema',
    {
      title: 'Ambil Skema & Aturan Desain Rumah Froyek 3D',
      description:
        'Mengembalikan skema JSON HouseSceneV1, enum valid (fungsi ruang, jenis atap, gaya fasad, palet, material), aturan KDB/GSB/luas minimum/sirkulasi, serta contoh JSON valid. Panggil tool ini PERTAMA KALI sebelum menyusun desain.',
      inputSchema: {
        includeAllExamples: z
          .boolean()
          .optional()
          .describe('Setel true bila ingin menerima ketiga contoh JSON arsitektur lengkap.'),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ includeAllExamples }) => {
      const base = getDesignSchemaPayload();
      return boundedJsonToolResponse({
        ...base,
        workflow: [
          '1. Panggil get_design_schema untuk membaca enum & aturan geometri.',
          '2. Susun data JSON deklaratif HouseSceneV1 (JANGAN pernah mengirim kode Three.js/JS).',
          '3. Panggil validate_design; jika valid=false, baca pesan error spesifik (koordinat overlap, KDB, sirkulasi) lalu perbaiki JSON.',
          '4. Setelah valid=true, panggil create_design (atau update_design) dan berikan viewerUrl kepada pengguna.',
        ],
        ...(includeAllExamples ? { examples: MCP_EXAMPLE_DESIGNS } : {}),
      });
    },
  );

  // 2. validate_design
  server.registerTool(
    'validate_design',
    {
      title: 'Validasi Geometri & Arsitektur Desain Rumah',
      description:
        'Memvalidasi JSON desain rumah secara deterministik (tanpa menyimpan): memeriksa tumpang tindih ruang (m² & koordinat X/Z), KDB, sempadan GSB, luas/lebar minimum tiap ruang, sirkulasi tanpa melewati kamar tidur, ventilasi & cahaya alami, serta tangga.',
      inputSchema: {
        design: z
          .union([z.record(z.string(), z.unknown()), z.string()])
          .describe('Objek JSON atau string JSON dengan format HouseSceneV1.'),
        kdbLimit: z.number().min(0.2).max(0.95).optional().describe('Opsional override batas KDB (misal 0.6).'),
        gsbFrontM: z.number().min(0).max(20).optional().describe('Opsional override GSB depan dalam meter.'),
        gsbBackM: z.number().min(0).max(15).optional().describe('Opsional override sempadan belakang dalam meter.'),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ design, kdbLimit, gsbFrontM, gsbBackM }) => {
      const res = validateDesignPayload(design, { kdbLimit, gsbFrontM, gsbBackM });
      const userNotice =
        res.warnings.length > 0
          ? `PERINGATAN UNTUK PENGGUNA: ${res.warnings.map((w) => w.message).join(' ')}`
          : undefined;
      return boundedJsonToolResponse({
        valid: res.valid,
        errors: res.errors,
        warnings: res.warnings,
        ...(userNotice ? { userNotice } : {}),
        scores: res.scores,
        summary: res.summary,
        ...(res.valid && res.compiledScene
          ? {
              openUrl: buildAutoImportUrl(opts.baseUrl, JSON.stringify(res.compiledScene)),
              openUrlHint: 'Tautan satu-klik: buka di 3d.froyek.com dan JSON langsung tampil di kanvas.',
            }
          : {}),
        hint: res.valid
          ? res.warnings.length > 0
            ? 'Desain lulus validasi dengan peringatan. Sampaikan seluruh warnings[] kepada pengguna saat memberikan hasil.'
            : 'Desain lulus seluruh aturan arsitektur. Lanjutkan memanggil create_design atau update_design.'
          : 'Desain belum valid. Perbaiki setiap item pada errors[] sesuai koordinat/ukuran yang disebutkan lalu panggil validate_design kembali.',
      });
    },
  );

  // 3. create_design
  server.registerTool(
    'create_design',
    {
      title: 'Buat Desain Rumah 3D Baru',
      description:
        'Memvalidasi dan menyimpan desain rumah baru milik pengguna, membangun geometri 3D lengkap, lalu mengembalikan viewerUrl yang langsung membuka hasilnya di Froyek 3D Studio.',
      inputSchema: {
        design: z
          .union([z.record(z.string(), z.unknown()), z.string()])
          .describe('Objek JSON atau string JSON HouseSceneV1 yang sudah lulus validate_design.'),
      },
    },
    async ({ design }) => {
      if (!requireScope(opts.user, 'design:write')) {
        return jsonToolResponse(
          {
            ok: false,
            error: 'INSUFFICIENT_SCOPE',
            message: 'Token tidak memiliki izin design:write untuk membuat desain.',
          },
          true,
        );
      }

      const check = validateDesignPayload(design);
      if (!check.valid || !check.compiledScene || !check.scores || !check.summary) {
        return jsonToolResponse(
          {
            ok: false,
            error: 'DESIGN_VALIDATION_FAILED',
            message: 'Desain ditolak karena belum lulus validasi arsitektur. Perbaiki seluruh errors[] berikut lalu coba lagi.',
            errors: check.errors,
            warnings: check.warnings,
          },
          true,
        );
      }

      const saved = await store.createDesign(opts.user, {
        scene: check.compiledScene,
        scoresTotal: check.scores.total,
        buildingAreaM2: check.summary.buildingAreaM2,
      });
      const viewerUrl = buildDirectViewerUrl(opts.baseUrl, saved.id, saved.scene);
      const userNotice =
        check.warnings.length > 0
          ? `PERINGATAN UNTUK PENGGUNA: ${check.warnings.map((w) => w.message).join(' ')}`
          : undefined;

      return jsonToolResponse({
        ok: true,
        designId: saved.id,
        projectName: saved.projectName,
        revision: saved.revision,
        viewerUrl,
        scores: check.scores,
        summary: check.summary,
        warnings: check.warnings,
        ...(userNotice ? { userNotice } : {}),
      });
    },
  );

  // 4. get_design
  server.registerTool(
    'get_design',
    {
      title: 'Ambil Detail Desain Rumah Milik Pengguna',
      description: 'Mengambil JSON HouseSceneV1 lengkap dan viewerUrl dari desain milik pengguna yang sedang login.',
      inputSchema: {
        designId: z.string().min(1).max(96).describe('ID desain (misal dsn_...).'),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ designId }) => {
      if (!requireScope(opts.user, 'design:read')) {
        return jsonToolResponse(
          { ok: false, error: 'INSUFFICIENT_SCOPE', message: 'Token memerlukan izin design:read.' },
          true,
        );
      }
      const found = await store.getDesign(opts.user, designId);
      if (found.status === 'forbidden') {
        return jsonToolResponse(
          {
            ok: false,
            error: 'FORBIDDEN',
            message: `Akses ditolak: desain "${designId}" bukan milik akun Anda.`,
          },
          true,
        );
      }
      if (found.status === 'not_found') {
        return jsonToolResponse(
          {
            ok: false,
            error: 'NOT_FOUND',
            message: `Desain dengan ID "${designId}" tidak ditemukan di akun Anda.`,
          },
          true,
        );
      }
      const rec = found.record;
      return jsonToolResponse({
        ok: true,
        designId: rec.id,
        projectName: rec.projectName,
        location: rec.location,
        revision: rec.revision,
        scoresTotal: rec.scoresTotal,
        buildingAreaM2: rec.buildingAreaM2,
        floors: rec.floors,
        roomCount: rec.roomCount,
        updatedAt: rec.updatedAt,
        viewerUrl: buildDirectViewerUrl(opts.baseUrl, rec.id, rec.scene),
        design: rec.scene,
      });
    },
  );

  // 5. update_design
  server.registerTool(
    'update_design',
    {
      title: 'Perbarui Desain Rumah 3D',
      description:
        'Memvalidasi revisi JSON HouseSceneV1, memperbarui desain milik pengguna (menaikkan nomor revisi), dan mengembalikan viewerUrl terbaru yang langsung membuka hasilnya di Froyek 3D Studio.',
      inputSchema: {
        designId: z.string().min(1).max(96).describe('ID desain yang ingin diperbarui.'),
        design: z
          .union([z.record(z.string(), z.unknown()), z.string()])
          .describe('JSON HouseSceneV1 baru yang sudah diperbaiki/dimodifikasi.'),
      },
    },
    async ({ designId, design }) => {
      if (!requireScope(opts.user, 'design:write')) {
        return jsonToolResponse(
          { ok: false, error: 'INSUFFICIENT_SCOPE', message: 'Token memerlukan izin design:write.' },
          true,
        );
      }

      const existing = await store.getDesign(opts.user, designId);
      if (existing.status === 'forbidden') {
        return jsonToolResponse(
          {
            ok: false,
            error: 'FORBIDDEN',
            message: `Akses ditolak: Anda tidak dapat mengubah desain "${designId}" milik pengguna lain.`,
          },
          true,
        );
      }
      if (existing.status === 'not_found') {
        return jsonToolResponse(
          {
            ok: false,
            error: 'NOT_FOUND',
            message: `Desain "${designId}" tidak ditemukan di akun Anda.`,
          },
          true,
        );
      }

      const check = validateDesignPayload(design);
      if (!check.valid || !check.compiledScene || !check.scores || !check.summary) {
        return jsonToolResponse(
          {
            ok: false,
            error: 'DESIGN_VALIDATION_FAILED',
            message: 'Pembaruan ditolak karena JSON baru belum lulus validasi arsitektur. Perbaiki seluruh errors[] berikut.',
            errors: check.errors,
            warnings: check.warnings,
          },
          true,
        );
      }

      const updated = await store.updateDesign(opts.user, designId, {
        scene: check.compiledScene,
        scoresTotal: check.scores.total,
        buildingAreaM2: check.summary.buildingAreaM2,
      });
      if (updated.status !== 'ok') {
        return jsonToolResponse({ ok: false, error: 'UPDATE_FAILED', message: 'Gagal memperbarui desain.' }, true);
      }

      const viewerUrl = buildDirectViewerUrl(opts.baseUrl, updated.record.id, updated.record.scene);
      const userNotice =
        check.warnings.length > 0
          ? `PERINGATAN UNTUK PENGGUNA: ${check.warnings.map((w) => w.message).join(' ')}`
          : undefined;
      return jsonToolResponse({
        ok: true,
        designId: updated.record.id,
        projectName: updated.record.projectName,
        revision: updated.record.revision,
        viewerUrl,
        scores: check.scores,
        summary: check.summary,
        warnings: check.warnings,
        ...(userNotice ? { userNotice } : {}),
      });
    },
  );

  // 6. list_designs
  server.registerTool(
    'list_designs',
    {
      title: 'Daftar Desain Rumah Milik Pengguna',
      description: 'Menampilkan daftar desain rumah 3D milik pengguna yang sedang login beserta ringkasan luas, skor, dan viewerUrl.',
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional().describe('Jumlah maksimum desain yang ditampilkan (default 20).'),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ limit }) => {
      if (!requireScope(opts.user, 'design:read')) {
        return jsonToolResponse(
          { ok: false, error: 'INSUFFICIENT_SCOPE', message: 'Token memerlukan izin design:read.' },
          true,
        );
      }
      const list = await store.listDesigns(opts.user, limit ?? 20);
      return jsonToolResponse({
        ok: true,
        count: list.length,
        designs: list.map((rec) => ({
          designId: rec.id,
          projectName: rec.projectName,
          location: rec.location,
          revision: rec.revision,
          floors: rec.floors,
          roomCount: rec.roomCount,
          buildingAreaM2: rec.buildingAreaM2,
          scoresTotal: rec.scoresTotal,
          updatedAt: rec.updatedAt,
          viewerUrl: buildDirectViewerUrl(opts.baseUrl, rec.id, rec.scene),
        })),
      });
    },
  );

  // 7. get_capabilities
  server.registerTool(
    'get_capabilities',
    {
      title: 'Registry Kapabilitas Studio 3D',
      description: 'Mengembalikan registry kapabilitas resmi Studio 3D (ID, status supported/partial/missing, deskripsi) secara deterministik.',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => jsonToolResponse({ ok: true, ...getStudioCapabilities() }),
  );

  server.registerTool(
    'parse_froyek_dsl',
    {
      title: 'Kompilasi FroyekDSL (.f3d) ke FroyekSceneV2',
      description:
        'Mengurai bahasa deklaratif FroyekDSL (.f3d) — scene, material, box, cyl, prism, sweep, lathe, array, mirror, bool, light, section, camera — menjadi FroyekSceneV2 kanonik. Dengan compile=true, menjalankan modifier stack + CSG Boolean dan mengembalikan statistik geometri (jumlah node, segitiga, volume m³, bounding box).',
      inputSchema: {
        dsl: z.string().min(1).describe('Teks FroyekDSL, satu perintah per baris.'),
        compile: z.boolean().optional().describe('Jika true, kompilasi mesh & kembalikan statistik.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ dsl, compile }) => {
      const { scene, errors } = parseFroyekDsl(dsl);
      if (!scene) return jsonToolResponse({ ok: false, errors }, true);
      const openUrl = buildAutoImportUrl(opts.baseUrl, JSON.stringify(scene));
      if (!compile) return jsonToolResponse({ ok: errors.length === 0, errors, scene, ...(errors.length === 0 ? { openUrl } : {}) });
      const compiled = compileSceneV2(scene);
      const allErrors = errors.concat(compiled.errors);
      return jsonToolResponse({
        ok: allErrors.length === 0,
        errors: allErrors,
        scene,
        ...(allErrors.length === 0 ? { openUrl } : {}),
        stats: compiled.stats,
        nodes: Object.keys(compiled.nodes),
      });
    },
  );

  server.registerTool(
    'compile_froyek_scene_v2',
    {
      title: 'Kompilasi FroyekSceneV2 + CSG Boolean',
      description:
        'Memvalidasi dan mengompilasi JSON kanonik FroyekSceneV2 (versi "2.0") menjadi mesh per node: primitif box/cylinder/prism/sweep/lathe, modifier array/mirror, CSG boolean union/subtract/intersect, serta mengembalikan statistik volume, segitiga, dan bounding box. Jika ok=true, sertakan openUrl satu-klik ke 3d.froyek.com.',
      inputSchema: {
        scene: FroyekSceneV2Schema.describe('Objek FroyekSceneV2 lengkap.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ scene }) => {
      const parsed = parseSceneV2(scene);
      if (!parsed.scene) return jsonToolResponse({ ok: false, errors: parsed.errors }, true);
      const compiled = compileSceneV2(parsed.scene);
      return jsonToolResponse({
        ok: compiled.errors.length === 0,
        errors: compiled.errors,
        stats: compiled.stats,
        nodes: Object.keys(compiled.nodes),
        ...(compiled.errors.length === 0
          ? {
              openUrl: buildAutoImportUrl(opts.baseUrl, JSON.stringify(parsed.scene)),
              openUrlHint: 'Tautan satu-klik: buka di 3d.froyek.com dan adegan langsung tampil di kanvas.',
            }
          : {}),
      });
    },
  );

  server.registerTool(
    'get_furniture_schema',
    {
      title: 'Ambil Skema FroyekFurniture (Kitchen Set, Lemari, Kabinet)',
      description:
        'Mengembalikan panduan FroyekFurnitureV1/V2 (daftar kind unit, koordinat meter, atribut tampilan), contoh kitchen set lengkap, dan alur kerja: validate_froyek_furniture → build_studio_link → pratinjau skill froyek-3d-design. Panggil tool ini sebelum menyusun furnitur.',
      inputSchema: {
        includeExample: z.boolean().optional().describe('Default true; kirim false untuk panduan tanpa contoh kitchen set.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ includeExample }) => {
      const payload = getFurnitureSchemaPayload();
      return jsonToolResponse(includeExample === false ? { ...payload, example: null } : payload);
    },
  );

  server.registerTool(
    'validate_froyek_furniture',
    {
      title: 'Validasi FroyekFurnitureV1/V2 (Kitchen Set & Kabinet)',
      description:
        'Memvalidasi JSON FroyekFurnitureV1/V2 lalu mengompilasinya menjadi proyek 3D. Jika valid: mengembalikan jumlah unit dan openUrl satu-klik ke 3d.froyek.com. Jika tidak: daftar errors[] untuk diperbaiki lalu validasi ulang.',
      inputSchema: {
        furniture: z
          .union([z.record(z.string(), z.unknown()), z.string()])
          .describe('Objek JSON atau string JSON FroyekFurnitureV1/V2.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ furniture }) => {
      const link = buildStudioLink(opts.baseUrl, { furniture });
      if (!link.ok) {
        return jsonToolResponse({
          ok: false,
          errors: link.errors,
          hint: 'Perbaiki semua errors[] lalu panggil validate_froyek_furniture kembali.',
        });
      }
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(link.jsonText || '{}') as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      const units = Array.isArray(parsed.units) ? parsed.units : [];
      return jsonToolResponse({
        ok: true,
        errors: [],
        projectName: typeof parsed.projectName === 'string' ? parsed.projectName : undefined,
        unitCount: units.length,
        openUrl: link.openUrl,
        openUrlHint: 'Tautan satu-klik: buka di 3d.froyek.com dan hasil generate langsung tampil di kanvas.',
      });
    },
  );

  server.registerTool(
    'build_studio_link',
    {
      title: 'Tautan Satu-Klik ke 3d.froyek.com',
      description:
        'Membangun openUrl (?import=auto#froyek_lz=...) yang membuka hasil generate langsung di 3d.froyek.com. Sertakan salah satu: design (HouseSceneV1), scene (FroyekSceneV2), furniture (FroyekFurnitureV1/V2), atau dsl (FroyekDSL .f3d).',
      inputSchema: {
        design: z.union([z.record(z.string(), z.unknown()), z.string()]).optional().describe('HouseSceneV1 (objek atau string JSON).'),
        scene: z.union([z.record(z.string(), z.unknown()), z.string()]).optional().describe('FroyekSceneV2 (objek atau string JSON).'),
        furniture: z.union([z.record(z.string(), z.unknown()), z.string()]).optional().describe('FroyekFurnitureV1/V2 (objek atau string JSON).'),
        dsl: z.string().min(1).optional().describe('Teks FroyekDSL (.f3d).'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ design, scene, furniture, dsl }) => {
      const result = buildStudioLink(opts.baseUrl, {
        ...(design !== undefined ? { design } : {}),
        ...(scene !== undefined ? { scene } : {}),
        ...(furniture !== undefined ? { furniture } : {}),
        ...(dsl !== undefined ? { dsl } : {}),
      });
      return jsonToolResponse(
        {
          ok: result.ok,
          kind: result.kind,
          errors: result.errors,
          jsonBytes: result.jsonBytes,
          openUrl: result.openUrl,
        },
        !result.ok,
      );
    },
  );

  server.registerTool(
    'inspect_scene_diagnostics',
    {
      title: 'Diagnosa Spasial FroyekSceneV2 / FroyekDSL',
      description:
        'Menganalisis adegan (FroyekDSL .f3d atau JSON FroyekSceneV2) dan mengembalikan diagnostik terstruktur: error kompilasi, ID node duplikat, node tersembunyi, material tidak dikenal/tak terpakai, boolean tak terselesaikan, node di bawah tanah, tabrakan bounding box antar node, lampu di luar adegan/bawah tanah, section di luar adegan, kamera di bawah tanah — plus statistik geometri dan footprint tiap node (volume m³ + bbox).',
      inputSchema: {
        dsl: z.string().min(1).optional().describe('Teks FroyekDSL (.f3d).'),
        scene: z.union([FroyekSceneV2Schema, z.record(z.string(), z.unknown())]).optional().describe('Objek FroyekSceneV2 atau HouseSceneV1.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ dsl, scene }) => {
      let parsedScene: FroyekSceneV2 | null = null;
      const parseErrors: string[] = [];
      if (dsl) {
        const parsed = parseFroyekDsl(dsl);
        parseErrors.push(...parsed.errors);
        parsedScene = parsed.scene;
      } else if (scene) {
        const house = parseHouseInput(scene);
        if (!house) {
          const parsed = parseSceneV2(scene);
          parseErrors.push(...parsed.errors);
          parsedScene = parsed.scene;
        } else {
          parsedScene = migrateHouseSceneV1ToV2(house);
        }
      } else {
        return jsonToolResponse({ ok: false, errors: ['butuh "dsl" atau "scene"'] }, true);
      }
      if (!parsedScene) return jsonToolResponse({ ok: false, errors: parseErrors }, true);
      const house = parseHouseInput(scene);
      const report = diagnoseSceneV2(parsedScene);
      const furnitureCollisions = house ? detectFurnitureCollisions(house) : undefined;
      const openingCollisions = house
        ? house.openings.filter((opening, index, list) => list.slice(index + 1).some((other) => opening.wallId === other.wallId && Math.abs(opening.t - other.t) < (opening.widthM + other.widthM) / 4))
        : undefined;
      return boundedJsonToolResponse({
        ok: parseErrors.length === 0,
        errors: parseErrors,
        counts: report.counts,
        diagnostics: report.diagnostics,
        stats: report.stats,
        nodes: report.nodes,
        ...(furnitureCollisions ? { furnitureCollisions } : {}),
        ...(openingCollisions ? { openingCollisions } : {}),
      });
    },
  );

  server.registerTool(
    'generate_working_drawing',
    {
      title: 'Gambar Kerja 2D (Denah / Tampak / Potongan)',
      description:
        'Mengompilasi adegan (FroyekDSL .f3d atau JSON FroyekSceneV2) lalu menghasilkan gambar kerja 2D SVG: denah (potongan horizontal), tampak depan/samping, atau potongan bidang x/y/z. Garis potong digambar tebal, garis tampak tipis.',
      inputSchema: {
        view: z.enum(['denah', 'tampak', 'potongan']),
        dsl: z.string().min(1).optional().describe('Teks FroyekDSL (.f3d).'),
        scene: z.union([FroyekSceneV2Schema, z.record(z.string(), z.unknown())]).optional().describe('Objek FroyekSceneV2 atau HouseSceneV1.'),
        cutHeight: z.number().optional().describe('denah: tinggi bidang potong (m), default 1.2.'),
        direction: z.enum(['depan', 'samping']).optional().describe('tampak: arah pandang.'),
        axis: z.enum(['x', 'y', 'z']).optional().describe('potongan: sumbu bidang potong.'),
        position: z.number().optional().describe('potongan: posisi bidang (m).'),
        format: z.enum(['svg', 'dxf']).optional().describe('Format hasil: svg (default) atau dxf ASCII R12.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ view, dsl, scene, cutHeight, direction, axis, position, format }) => {
      let compiled: CompiledSceneV2;
      const errors: string[] = [];
      const house = parseHouseInput(scene);
      if (house) {
        const result = houseSceneDrawing(house, { view, cutHeight, direction, axis, position });
        if (!result) return boundedJsonToolResponse({ ok: false, errors: ['HOUSE_SCENE_INVALID'] }, true);
        const outputFormat = format ?? 'svg';
        return boundedJsonToolResponse({
          ok: result.compiled.errors.length === 0,
          errors: result.compiled.errors,
          view: result.drawing.view,
          title: result.drawing.title,
          widthM: result.drawing.widthM,
          heightM: result.drawing.heightM,
          lineCount: result.drawing.lines.length,
          format: outputFormat,
          ...(outputFormat === 'dxf' ? { dxf: workingDrawingToDxf(result.drawing) } : { svg: workingDrawingToSvg(result.drawing) }),
        });
      }
      if (dsl) {
        const parsed = parseFroyekDsl(dsl);
        if (!parsed.scene) return jsonToolResponse({ ok: false, errors: parsed.errors }, true);
        errors.push(...parsed.errors);
        compiled = compileSceneV2(parsed.scene);
      } else if (scene) {
        const parsed = parseSceneV2(scene);
        if (!parsed.scene) return jsonToolResponse({ ok: false, errors: parsed.errors }, true);
        compiled = compileSceneV2(parsed.scene);
      } else {
        return jsonToolResponse({ ok: false, errors: ['butuh "dsl" atau "scene"'] }, true);
      }
      errors.push(...compiled.errors);
      const drawing = buildWorkingDrawing(compiled, {
        view,
        ...(cutHeight !== undefined ? { cutHeight } : {}),
        ...(direction ? { direction } : {}),
        ...(axis ? { axis } : {}),
        ...(position !== undefined ? { position } : {}),
      });
      const outputFormat = format ?? 'svg';
      return boundedJsonToolResponse({
        ok: errors.length === 0,
        errors,
        view: drawing.view,
        title: drawing.title,
        widthM: drawing.widthM,
        heightM: drawing.heightM,
        lineCount: drawing.lines.length,
        format: outputFormat,
        ...(outputFormat === 'dxf' ? { dxf: workingDrawingToDxf(drawing) } : { svg: drawing.svg }),
      });
    },
  );

  return server;
}

export interface HandleMcpHttpOptions {
  store?: DesignStore;
  rateLimiter?: SlidingWindowRateLimiter;
  baseUrl?: string;
}

/**
 * HTTP Handler utama untuk endpoint `/mcp` (Streamable HTTP + OAuth 2.1 + Rate Limit + Payload Size Guard).
 */
export async function handleMcpHttpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: HandleMcpHttpOptions = {},
): Promise<void> {
  const baseUrl = options.baseUrl ?? resolveBaseUrl(req);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate, Retry-After');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Batas ukuran payload (cegah DoS sebelum body dibaca)
  const declaredLen = Number(req.headers['content-length'] ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_DESIGN_PAYLOAD_BYTES) {
    res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32013,
          message: `Ukuran request (${Math.round(declaredLen / 1024)} KB) melebihi batas maksimum ${Math.round(MAX_DESIGN_PAYLOAD_BYTES / 1024)} KB.`,
        },
        id: null,
      }),
    );
    return;
  }

  // Autentikasi OAuth 2.1 Bearer Token wajib
  const auth = await authenticateBearerRequest(req, baseUrl);
  if (!auth.ok) {
    res.writeHead(auth.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'WWW-Authenticate': auth.wwwAuthenticate || buildWwwAuthenticateHeader(baseUrl),
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({
        error: 'unauthorized',
        error_description: auth.message,
      }),
    );
    return;
  }

  // Rate limit per userId
  const limiter = options.rateLimiter ?? defaultMcpRateLimiter;
  const rl = limiter.check(`mcp:${auth.user.userId}`);
  if (!rl.allowed) {
    res.writeHead(429, {
      'Content-Type': 'application/json; charset=utf-8',
      'Retry-After': String(rl.retryAfterSec),
    });
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32029,
          message: `Batas laju permintaan (rate limit) terlampaui. Silakan ulangi dalam ${rl.retryAfterSec} detik.`,
        },
        id: null,
      }),
    );
    return;
  }

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_DESIGN_PAYLOAD_BYTES,
  });

  const server = createFroyek3dMcpServer({
    user: auth.user,
    baseUrl,
    store: options.store,
  });

  res.on('close', () => {
    void transport.close();
    void server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res);
}
