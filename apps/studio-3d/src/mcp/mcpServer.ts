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
import { getStudioCapabilities } from './capabilities';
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

/**
 * Membangun instance `McpServer` Froyek 3D Studio yang diikat ke pengguna terautentikasi OAuth 2.1 (`user`).
 * Mendukung 6 tools resmi:
 * 1. `get_design_schema`
 * 2. `validate_design`
 * 3. `create_design`
 * 4. `get_design`
 * 5. `update_design`
 * 6. `list_designs`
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
      return jsonToolResponse({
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
      return jsonToolResponse({
        valid: res.valid,
        errors: res.errors,
        warnings: res.warnings,
        ...(userNotice ? { userNotice } : {}),
        scores: res.scores,
        summary: res.summary,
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

