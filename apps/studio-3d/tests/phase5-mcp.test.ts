import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { parseArchFromHash } from '../src/architecture/bridgeRuntime';
import {
  aiDesignInputSchema,
  buildAiPromptInstructionText,
  MAX_DESIGN_PAYLOAD_BYTES,
  MCP_EXAMPLE_DESIGNS,
} from '../src/mcp/designSchema';
import { InMemoryDesignStore } from '../src/mcp/designStore';
import { collectSiteRegulationWarnings, validateDesignPayload } from '../src/mcp/designValidator';
import { handleMcpHttpRequest } from '../src/mcp/mcpServer';
import { FroyekSceneV2Schema } from '../src/kernel/scene';
import {
  computePkceS256Challenge,
  handleOAuthHttpRequest,
  issueTestAccessToken,
  SlidingWindowRateLimiter,
} from '../src/mcp/oauth21';

describe('Phase 5 — Remote MCP Server, OAuth 2.1, Validator & Docs', () => {
  const serversToClose: http.Server[] = [];

  afterEach(async () => {
    while (serversToClose.length) {
      const srv = serversToClose.pop();
      if (srv) {
        srv.closeAllConnections?.();
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
    delete process.env.MCP_ALLOW_DEV_LOGIN;
  });

  it('memvalidasi ke-3 contoh JSON di MCP_EXAMPLE_DESIGNS dan ke-3 contoh JSON di docs/MCP.md tanpa error', () => {
    for (const ex of MCP_EXAMPLE_DESIGNS) {
      const res = validateDesignPayload(ex.json);
      expect(res.errors, `Contoh ${ex.id} gagal: ${JSON.stringify(res.errors)}`).toEqual([]);
      expect(res.valid).toBe(true);
      expect((res.scores?.total ?? 0)).toBeGreaterThanOrEqual(80);
    }

    const docsPath = path.resolve(__dirname, '../../../docs/MCP.md');
    const md = fs.readFileSync(docsPath, 'utf8');
    const codeBlocks = [...md.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1].trim());
    // Blok 1 di bagian konfigurasi Gemini CLI adalah mcpServers; 3 blok berikutnya adalah contoh HouseSceneV1
    const designBlocks = codeBlocks.filter((b) => b.includes('"HouseSceneV1"'));
    expect(designBlocks.length).toBe(3);

    for (const [idx, block] of designBlocks.entries()) {
      const res = validateDesignPayload(block);
      expect(res.errors, `docs/MCP.md contoh #${idx + 1} gagal: ${JSON.stringify(res.errors)}`).toEqual([]);
      expect(res.valid).toBe(true);
    }
  });

  it('menghasilkan pesan error spesifik bahasa Indonesia untuk overlap m², KDB berlebih, kode terlarang, dan payload > 256 KB', () => {
    const base = structuredClone(MCP_EXAMPLE_DESIGNS[0].json);
    // Buat Dapur (rooms[3], x=[0..2.2], z=[7.0..8.8]) tumpang tindih 0,50 m² dengan Kamar Mandi (rooms[4])
    base.rooms[4].polygon = [
      { x: 1.7, z: 7.0 },
      { x: 3.6, z: 7.0 },
      { x: 3.6, z: 8.0 },
      { x: 1.7, z: 8.0 },
    ];
    const overlapRes = validateDesignPayload(base);
    expect(overlapRes.valid).toBe(false);
    const ovErr = overlapRes.errors.find((e) => e.code === 'ROOM_OVERLAP');
    expect(ovErr).toBeDefined();
    expect(ovErr?.message).toContain('rooms[3]');
    expect(ovErr?.message).toContain('rooms[4]');
    expect(ovErr?.message).toContain('0,50 m²');

    // Tolak injeksi skrip / kode Three.js
    const codeRes = validateDesignPayload('{"schemaVersion":"HouseSceneV1","note":"<script>alert(1)</script>"}');
    expect(codeRes.valid).toBe(false);
    expect(codeRes.errors[0]?.code).toBe('CODE_NOT_ALLOWED');

    // Tolak payload > 256 KB
    const huge = '{"a":"' + 'x'.repeat(MAX_DESIGN_PAYLOAD_BYTES + 128) + '"}';
    const hugeRes = validateDesignPayload(huge);
    expect(hugeRes.valid).toBe(false);
    expect(hugeRes.errors[0]?.code).toBe('PAYLOAD_TOO_LARGE');

    // Pastikan teks "Salin instruksi untuk AI" lengkap
    const promptText = buildAiPromptInstructionText();
    expect(promptText).toContain('HouseSceneV1');
    expect(promptText).toContain('sandar');
    expect(promptText).toContain('ATURAN WAJIB GEOMETRI');
  });

  it('menjalankan alur OAuth 2.1 PKCE S256 + Streamable HTTP MCP 6 tools + isolasi antar-user + rate limit 429', async () => {
    process.env.MCP_ALLOW_DEV_LOGIN = '1';
    const store = new InMemoryDesignStore();
    const limiter = new SlidingWindowRateLimiter(12, 60_000);

    const server = http.createServer((req, res) => {
      const u = req.url || '/';
      if (u.startsWith('/mcp')) {
        void handleMcpHttpRequest(req, res, { store, rateLimiter: limiter });
        return;
      }
      if (u.startsWith('/.well-known/') || u.startsWith('/api/oauth')) {
        void handleOAuthHttpRequest(req, res);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    serversToClose.push(server);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Gagal mendapatkan port server tes');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Tanpa Bearer token -> 401 dengan header WWW-Authenticate RFC 9728
    const unauthRes = await fetch(`${baseUrl}/mcp`, { method: 'POST', body: '{}' });
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get('www-authenticate')).toContain('/.well-known/oauth-protected-resource');

    // 2. Discovery RFC 9728 & RFC 8414
    const prm = await (await fetch(`${baseUrl}/.well-known/oauth-protected-resource`)).json();
    expect(prm.resource).toBe(`${baseUrl}/mcp`);
    const asm = await (await fetch(`${baseUrl}/.well-known/oauth-authorization-server`)).json();
    expect(asm.code_challenge_methods_supported).toEqual(['S256']);

    // 3. Dynamic Client Registration
    const redirectUri = 'http://127.0.0.1:55123/callback';
    const regRes = await fetch(asm.registration_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude Test Connector', redirect_uris: [redirectUri] }),
    });
    expect(regRes.status).toBe(201);
    const { client_id: clientId } = (await regRes.json()) as { client_id: string };

    // Tolak code_challenge_method=plain (OAuth 2.1 wajib S256)
    const plainRes = await fetch(
      `${asm.authorization_endpoint}&response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=abc&code_challenge_method=plain`,
    );
    expect(plainRes.status).toBe(400);

    // 4. OAuth 2.1 Authorization Code + PKCE S256 untuk User A
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = computePkceS256Challenge(codeVerifier);
    const authzRes = await fetch(
      `${asm.authorization_endpoint}&response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&state=xyz123&dev_user_id=user_alpha`,
      { redirect: 'manual' },
    );
    expect(authzRes.status).toBe(302);
    const loc = new URL(authzRes.headers.get('location') || '');
    expect(loc.searchParams.get('state')).toBe('xyz123');
    const authCode = loc.searchParams.get('code') || '';
    expect(authCode.length).toBeGreaterThan(20);

    // Verifier salah harus ditolak
    const badTokenRes = await fetch(asm.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: authCode,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: 'wrong_verifier_that_has_at_least_43_characters_long_00000',
      }),
    });
    expect(badTokenRes.status).toBe(400);

    // Tukar dengan verifier benar -> dapat Bearer access_token
    const tokenRes = await fetch(asm.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: authCode,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: codeVerifier,
      }),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token: userAToken } = (await tokenRes.json()) as { access_token: string };

    // 5. Hubungkan MCP SDK Client resmi lewat StreamableHTTPClientTransport
    const transportA = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${userAToken}`,
        },
      },
    });
    const clientA = new Client({ name: 'test-ai-client', version: '1.0.0' });
    await clientA.connect(transportA);

    const toolsList = await clientA.listTools();
    const toolNames = toolsList.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'build_studio_link',
      'compile_froyek_scene_v2',
      'create_design',
      'generate_working_drawing',
      'get_capabilities',
      'get_design',
      'get_design_schema',
      'get_furniture_schema',
      'inspect_scene_diagnostics',
      'list_designs',
      'parse_froyek_dsl',
      'update_design',
      'validate_design',
      'validate_froyek_furniture',
    ]);

    const diagCall = await clientA.callTool({
      name: 'inspect_scene_diagnostics',
      arguments: {
        dsl: 'scene Uji\nbox a at=0,0.5,0 size=2,1,1\nlight l1 type=point at=0,-1,0 intensity=300\n',
      },
    });
    const diagJson = JSON.parse((diagCall.content as { type: string; text: string }[])[0].text);
    expect(diagJson.ok).toBe(true);
    expect(diagJson.diagnostics.some((d: { code: string }) => d.code === 'LIGHT_BELOW_GROUND')).toBe(true);
    expect(diagJson.nodes[0].id).toBe('a');

    // Step AI 1: get_design_schema
    const schemaCall = await clientA.callTool({ name: 'get_design_schema', arguments: {} });
    const schemaJson = JSON.parse((schemaCall.content as { type: string; text: string }[])[0].text);
    expect(schemaJson.schemaVersion).toBe('HouseSceneV1');

    // Step AI 2: validate_design (gagal dulu karena overlap -> AI memperbaiki -> valid)
    const draftBad = structuredClone(MCP_EXAMPLE_DESIGNS[0].json);
    draftBad.rooms[4].polygon = [
      { x: 1.7, z: 7.0 },
      { x: 3.6, z: 7.0 },
      { x: 3.6, z: 8.0 },
      { x: 1.7, z: 8.0 },
    ];
    const valFail = await clientA.callTool({ name: 'validate_design', arguments: { design: draftBad } });
    const valFailJson = JSON.parse((valFail.content as { type: string; text: string }[])[0].text);
    expect(valFailJson.valid).toBe(false);
    expect(valFailJson.errors[0].message).toContain('0,50 m²');

    // AI memperbaiki koordinat berdasarkan pesan error, lalu create_design
    const validDesign = structuredClone(MCP_EXAMPLE_DESIGNS[1].json);
    const createRes = await clientA.callTool({ name: 'create_design', arguments: { design: validDesign } });
    expect(createRes.isError).toBeFalsy();
    const createdJson = JSON.parse((createRes.content as { type: string; text: string }[])[0].text);
    expect(createdJson.ok).toBe(true);
    expect(createdJson.designId).toMatch(/^dsn_/);
    expect(createdJson.viewerUrl).toContain('#arch=');

    // Pastikan viewerUrl benar-benar mendekode kembali ke HouseSceneV1 yang utuh
    const viewerHash = new URL(createdJson.viewerUrl).hash;
    const decodedScene = parseArchFromHash(viewerHash);
    expect(decodedScene?.meta.projectName).toBe('Rumah Tropis Courtyard 2 Lantai');
    expect(decodedScene?.rooms.length).toBe(10);

    // Step AI 3: update_design & get_design & list_designs
    const updatedInput = structuredClone(MCP_EXAMPLE_DESIGNS[2].json);
    updatedInput.meta.projectName = 'Rumah Hook Sandar Revisi AI';
    const updRes = await clientA.callTool({
      name: 'update_design',
      arguments: { designId: createdJson.designId, design: updatedInput },
    });
    const updJson = JSON.parse((updRes.content as { type: string; text: string }[])[0].text);
    expect(updJson.ok).toBe(true);
    expect(updJson.revision).toBe(2);
    expect(parseArchFromHash(new URL(updJson.viewerUrl).hash)?.roof.type).toBe('sandar');

    const listA = await clientA.callTool({ name: 'list_designs', arguments: {} });
    const listAJson = JSON.parse((listA.content as { type: string; text: string }[])[0].text);
    expect(listAJson.count).toBe(1);

    await clientA.close();

    // 6. Isolasi Antar-Pengguna: User B TIDAK BISA melihat, membaca, atau mengubah desain User A
    const userBToken = issueTestAccessToken({ userId: 'user_bravo', email: 'bravo@test.id' }, baseUrl);
    const transportB = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${userBToken}` } },
    });
    const clientB = new Client({ name: 'user-b-client', version: '1.0.0' });
    await clientB.connect(transportB);

    const getByB = await clientB.callTool({
      name: 'get_design',
      arguments: { designId: createdJson.designId },
    });
    expect(getByB.isError).toBe(true);
    expect((getByB.content as { text: string }[])[0].text).toContain('FORBIDDEN');

    const updByB = await clientB.callTool({
      name: 'update_design',
      arguments: { designId: createdJson.designId, design: MCP_EXAMPLE_DESIGNS[0].json },
    });
    expect(updByB.isError).toBe(true);
    expect((updByB.content as { text: string }[])[0].text).toContain('FORBIDDEN');

    const listB = await clientB.callTool({ name: 'list_designs', arguments: {} });
    const listBJson = JSON.parse((listB.content as { text: string }[])[0].text);
    expect(listBJson.count).toBe(0);

    await clientB.close();

    // 7. Rate Limit 429 Too Many Requests ketika melebihi kuota per menit
    const rlToken = issueTestAccessToken({ userId: 'user_spammer' }, baseUrl);
    let lastStatus = 200;
    for (let i = 0; i < 14; i++) {
      const r = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${rlToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'ping' }),
      });
      lastStatus = r.status;
      if (lastStatus === 429) {
        expect(Number(r.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
        break;
      }
    }
    expect(lastStatus).toBe(429);
  }, 20000);

  it('Poin 1 — menolak objek liar/tidak valid pada levels, archWalls, openings, columns, dan furniture (tanpa z.any) sekaligus menerima HouseSceneV1 lengkap yang valid', () => {
    const schemaSource = fs.readFileSync(path.resolve(__dirname, '../src/mcp/designSchema.ts'), 'utf8');
    expect(schemaSource).not.toContain('z.any(');

    expect(FroyekSceneV2Schema.safeParse({
      version: '2.0',
      nodes: [{ id: 'a', type: 'box', size: [1, 1, 1], surprise: true }],
    }).success).toBe(false);
    expect(FroyekSceneV2Schema.safeParse({
      version: '2.0',
      lights: [{ id: 'l', type: 'point', at: [0, Number.NaN, 0] }],
    }).success).toBe(false);

    const validBase = structuredClone(MCP_EXAMPLE_DESIGNS[1].json);

    // 1a. levels tidak valid -> ditolak ketat
    const badLevels = { ...structuredClone(validBase), levels: [{ foo: 'bar' }] };
    const resLevels = validateDesignPayload(badLevels);
    expect(resLevels.valid).toBe(false);
    expect(resLevels.errors.some((e) => e.code === 'SCHEMA_INVALID' && e.path.startsWith('levels[0]'))).toBe(true);

    // 1b. archWalls tidak valid / properti asing / panjang 0 -> ditolak ketat
    const badWalls = {
      ...structuredClone(validBase),
      archWalls: [
        {
          id: 'w-zero',
          level: 0,
          start: { x: 1, z: 1 },
          end: { x: 1, z: 1 },
          thicknessM: 0.15,
          heightM: 3.2,
          interior: false,
        },
      ],
    };
    const resWalls = validateDesignPayload(badWalls);
    expect(resWalls.valid).toBe(false);
    expect(resWalls.errors.some((e) => e.code === 'SCHEMA_INVALID' && e.path.startsWith('archWalls[0]'))).toBe(true);

    // 1c. openings tanpa archWalls induk atau kind tidak valid -> ditolak ketat
    const orphanOpenings = {
      ...structuredClone(validBase),
      openings: [
        {
          id: 'op-1',
          level: 0,
          wallId: 'wall-tidak-ada',
          kind: 'pintu',
          t: 0.5,
          widthM: 0.9,
          heightM: 2.1,
          sillM: 0,
        },
      ],
    };
    const resOpenings = validateDesignPayload(orphanOpenings);
    expect(resOpenings.valid).toBe(false);
    expect(resOpenings.errors.some((e) => e.code === 'SCHEMA_INVALID' && e.path.startsWith('openings'))).toBe(true);

    // 1d. columns tidak valid -> ditolak ketat
    const badColumns = {
      ...structuredClone(validBase),
      columns: [{ id: 'col-1', level: 0, xM: 'bukan-angka', zM: 0 }],
    };
    const resColumns = validateDesignPayload(badColumns);
    expect(resColumns.valid).toBe(false);
    expect(resColumns.errors.some((e) => e.code === 'SCHEMA_INVALID' && e.path.startsWith('columns[0]'))).toBe(true);

    // 1e. furniture dengan kind asing / properti ekstra -> ditolak ketat
    const badFurniture = {
      ...structuredClone(validBase),
      furniture: [
        {
          id: 'f-1',
          level: 0,
          roomId: 'r0-keluarga',
          kind: 'helikopter_pribadi',
          label: 'Invalid',
          xM: 2,
          zM: 2,
          wM: 1,
          hM: 1,
          dM: 1,
        },
      ],
    };
    const resFurniture = validateDesignPayload(badFurniture);
    expect(resFurniture.valid).toBe(false);
    expect(resFurniture.errors.some((e) => e.code === 'SCHEMA_INVALID' && e.path.startsWith('furniture[0]'))).toBe(true);

    // 1f. Round-trip penuh: hasil kompilasi HouseSceneV1 (berisi levels, archWalls, openings, columns, furniture valid) tetap diterima
    const compiled = validateDesignPayload(validBase).compiledScene;
    expect(compiled).toBeDefined();
    const roundTrip = validateDesignPayload(compiled);
    expect(roundTrip.errors).toEqual([]);
    expect(roundTrip.valid).toBe(true);
  });

  it('Poin 2 — memunculkan peringatan eksplisit yang terlihat user saat kdbLimit atau setbackFrontM diubah di luar default (60% / 3,00 m)', async () => {
    // Nilai default (kdbLimit=0.6, setbackFrontM=3) tidak memunculkan peringatan non-default
    const defaultDesign = structuredClone(MCP_EXAMPLE_DESIGNS[1].json);
    expect(defaultDesign.site.kdbLimit).toBe(0.6);
    expect(defaultDesign.site.setbackFrontM).toBe(3);
    const defaultRes = validateDesignPayload(defaultDesign);
    expect(defaultRes.valid).toBe(true);
    expect(defaultRes.warnings.some((w) => w.code === 'NON_DEFAULT_KDB_LIMIT')).toBe(false);
    expect(defaultRes.warnings.some((w) => w.code === 'NON_DEFAULT_SETBACK_FRONT')).toBe(false);

    // Ubah site.kdbLimit (0.75) dan site.setbackFrontM (1.5) di JSON -> wajib muncul di warnings[] & collectSiteRegulationWarnings
    const customSiteDesign = structuredClone(MCP_EXAMPLE_DESIGNS[1].json);
    customSiteDesign.site.kdbLimit = 0.75;
    customSiteDesign.site.setbackFrontM = 1.5;
    const customRes = validateDesignPayload(customSiteDesign);
    expect(customRes.valid).toBe(true);
    const kdbWarn = customRes.warnings.find((w) => w.code === 'NON_DEFAULT_KDB_LIMIT');
    const gsbWarn = customRes.warnings.find((w) => w.code === 'NON_DEFAULT_SETBACK_FRONT');
    expect(kdbWarn?.path).toBe('site.kdbLimit');
    expect(kdbWarn?.message).toContain('75%');
    expect(kdbWarn?.message).toContain('60%');
    expect(gsbWarn?.path).toBe('site.setbackFrontM');
    expect(gsbWarn?.message).toContain('1,50 m');
    expect(gsbWarn?.message).toContain('3,00 m');

    // Dipakai langsung oleh ArchInspectorPanel & App.tsx saat merender peringatan di layar
    const uiWarnings = collectSiteRegulationWarnings(customRes.compiledScene!.site);
    expect(uiWarnings.map((w) => w.code)).toEqual(['NON_DEFAULT_KDB_LIMIT', 'NON_DEFAULT_SETBACK_FRONT']);

    // Override lewat argumen ruleOverrides (misal di MCP validate_design) juga memunculkan peringatan & userNotice
    const overrideRes = validateDesignPayload(defaultDesign, { kdbLimit: 0.7, gsbFrontM: 2.0 });
    expect(overrideRes.warnings.some((w) => w.code === 'NON_DEFAULT_KDB_LIMIT' && w.path === 'kdbLimit')).toBe(true);
    expect(overrideRes.warnings.some((w) => w.code === 'NON_DEFAULT_SETBACK_FRONT' && w.path === 'gsbFrontM')).toBe(true);

    // Verifikasi respons MCP create_design menyertakan userNotice untuk ditampilkan ke pengguna
    const store = new InMemoryDesignStore();
    const server = http.createServer((req, res) => {
      void handleMcpHttpRequest(req, res, { store });
    });
    serversToClose.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Port gagal');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const token = issueTestAccessToken({ userId: 'user_warn_test' }, baseUrl);
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: 'warn-check-client', version: '1.0.0' });
    await client.connect(transport);
    const mcpCreated = await client.callTool({ name: 'create_design', arguments: { design: customSiteDesign } });
    const mcpJson = JSON.parse((mcpCreated.content as { text: string }[])[0].text);
    expect(mcpJson.ok).toBe(true);
    expect(mcpJson.warnings.some((w: { code: string }) => w.code === 'NON_DEFAULT_KDB_LIMIT')).toBe(true);
    expect(mcpJson.warnings.some((w: { code: string }) => w.code === 'NON_DEFAULT_SETBACK_FRONT')).toBe(true);
    expect(mcpJson.userNotice).toContain('PERINGATAN UNTUK PENGGUNA:');
    await client.close();
  });

  it('Poin 3 — tidak memiliki default lokasi "Yogyakarta" ketika meta atau meta.location dikosongkan', () => {
    const schemaSource = fs.readFileSync(path.resolve(__dirname, '../src/mcp/designSchema.ts'), 'utf8');
    expect(schemaSource).not.toContain('Yogyakarta');

    // Tanpa field meta sama sekali
    const withoutMeta: Record<string, unknown> = {
      rooms: structuredClone(MCP_EXAMPLE_DESIGNS[1].json.rooms),
      stairs: structuredClone(MCP_EXAMPLE_DESIGNS[1].json.stairs),
      site: { landWidthM: 8, landDepthM: 15 },
    };
    const parsedNoMeta = aiDesignInputSchema.parse(withoutMeta);
    expect(parsedNoMeta.meta.location).toBeUndefined();

    const validatedNoLoc = validateDesignPayload(withoutMeta);
    expect(validatedNoLoc.valid).toBe(true);
    expect(validatedNoLoc.compiledScene?.meta.location).toBe('');
    expect(validatedNoLoc.summary?.location).toBe('');

    // Dengan lokasi eksplisit tetap dipertahankan
    const withExplicitLoc = {
      ...withoutMeta,
      meta: { projectName: 'Rumah Makassar', location: 'Makassar' },
    };
    const validatedExplicit = validateDesignPayload(withExplicitLoc);
    expect(validatedExplicit.valid).toBe(true);
    expect(validatedExplicit.compiledScene?.meta.location).toBe('Makassar');
    expect(validatedExplicit.summary?.location).toBe('Makassar');
  });
});
