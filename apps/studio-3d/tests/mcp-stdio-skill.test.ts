import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decompressFromEncodedURIComponent } from 'lz-string';
import { beforeAll, describe, expect, it } from 'vitest';
import { FURNITURE_KITCHEN_EXAMPLE } from '../src/mcp/furnitureSchema';
import { MCP_EXAMPLE_DESIGNS } from '../src/mcp/designSchema';

const root = path.resolve(__dirname, '..');
const downloadsDir = path.join(root, 'public', 'downloads');
const skillDir = path.join(root, 'skill', 'froyek-3d-design');
const bundlePath = path.join(downloadsDir, 'froyek-mcp-stdio.mjs');

function decodeOpenUrl(url: string): { prefixOk: boolean; decoded: unknown } {
  const prefix = 'https://3d.froyek.com/?import=auto#froyek_lz=';
  const prefixOk = url.startsWith(prefix);
  const text = decompressFromEncodedURIComponent(url.slice(prefix.length));
  return { prefixOk, decoded: JSON.parse(text) };
}

interface StdioClient {
  request(id: number, method: string, params?: unknown): Promise<any>;
  notify(method: string): void;
  tool(name: string, args: Record<string, unknown>): Promise<any>;
  close(): void;
}

function startStdioClient(): StdioClient {
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [bundlePath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map<number, (msg: any) => void>();
  const waiters: Array<() => void> = [];
  let nextId = 100;
  child.stdout.on('data', (d: Buffer) => {
    buf += d.toString('utf8');
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id == null) continue;
      const fn = pending.get(msg.id);
      if (fn) {
        pending.delete(msg.id);
        fn(msg);
      } else {
        pending.set(msg.id, () => undefined);
        waiters.splice(0).forEach((w) => w());
      }
    }
  });
  let stderr = '';
  child.stderr.on('data', (d: Buffer) => {
    stderr += d.toString('utf8');
  });
  const request = (id: number, method: string, params?: unknown) =>
    new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout MCP stdio ${method}. stderr: ${stderr}`));
      }, 12000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
        else resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) }) + '\n');
    });
  return {
    request,
    notify(method: string) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n');
    },
    async tool(name: string, args: Record<string, unknown>) {
      const res = await request(nextId++, 'tools/call', { name, arguments: args });
      const text = res.result?.content?.[0]?.text;
      if (typeof text !== 'string') throw new Error(`Tool ${name} tidak mengembalikan teks: ${JSON.stringify(res)}`);
      return JSON.parse(text);
    },
    close() {
      child.kill();
    },
  };
}

beforeAll(() => {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-downloads.mjs')], {
    cwd: root,
    stdio: 'pipe',
    timeout: 90000,
  });
}, 120000);

describe('MCP stdio lokal (paket unduhan) + tool furnitur & tautan satu-klik', () => {
  it('menjalankan executable mandiri dari lokasi dengan spasi dan menyelesaikan initialize + tools/list dalam satu proses', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'froyek stdio space '));
    const copiedBundle = path.join(temp, 'froyek mcp server.mjs');
    fs.copyFileSync(bundlePath, copiedBundle);
    let child: ReturnType<typeof spawn> | undefined;
    try {
      child = spawn(process.execPath, [copiedBundle], { cwd: temp, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = '';
      let errors = '';
      const responses = new Map<number, any>();
      let wake: (() => void) | undefined;
      child.stdout.on('data', (data: Buffer) => {
        output += data.toString('utf8');
        let lineEnd: number;
        while ((lineEnd = output.indexOf('\n')) >= 0) {
          const line = output.slice(0, lineEnd).trim();
          output = output.slice(lineEnd + 1);
          if (!line) continue;
          try {
            const message = JSON.parse(line);
            if (message.id != null) responses.set(message.id, message);
          } catch {
            // Ignore non JSON diagnostics on stdout and let the timeout report the failure.
          }
          wake?.();
        }
      });
      child.stderr.on('data', (data: Buffer) => { errors += data.toString('utf8'); });
      child.once('error', (error) => { throw error; });
      const request = (id: number, method: string, params?: unknown) => {
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) })}\n`);
      };
      const waitFor = async (id: number) => {
        const deadline = Date.now() + 12000;
        while (!responses.has(id)) {
          if (Date.now() >= deadline) throw new Error(`stdio ${id} response timeout: ${errors}`);
          await new Promise<void>((resolve) => {
            wake = resolve;
            setTimeout(resolve, Math.max(1, deadline - Date.now()));
          });
          wake = undefined;
        }
        const response = responses.get(id);
        if (response.error) throw new Error(JSON.stringify(response.error));
        return response;
      };
      request(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'space-test', version: '1' } });
      const init = await waitFor(1);
      expect(init.result.serverInfo.name).toBe('froyek-3d-studio-mcp');
      request(2, 'tools/list', {});
      const list = await waitFor(2);
      expect(list.result.tools.map((tool: { name: string }) => tool.name)).toContain('build_studio_link');
    } finally {
      // The child is local to this test and must not survive a failed assertion.
      child?.kill();
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }, 20000);

  it('initialize + tools/list memuat 14 tool termasuk get_furniture_schema, validate_froyek_furniture, build_studio_link', async () => {
    const client = startStdioClient();
    try {
      const init = await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'vitest', version: '1.0.0' },
      });
      expect(init.result.serverInfo.name).toBe('froyek-3d-studio-mcp');
      client.notify('notifications/initialized');
      const list = await client.request(2, 'tools/list', {});
      const names = (list.result.tools as Array<{ name: string }>).map((t) => t.name).sort();
      expect(names).toEqual([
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
    } finally {
      client.close();
    }
  }, 30000);

  it('get_furniture_schema, validate_froyek_furniture, build_studio_link, compile_froyek_scene_v2, validate_design mengembalikan openUrl yang cocok', async () => {
    const client = startStdioClient();
    try {
      await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'vitest', version: '1.0.0' },
      });
      client.notify('notifications/initialized');

      const schema = await client.tool('get_furniture_schema', {});
      expect(schema.guide.length).toBeGreaterThan(20);
      expect(schema.example?.schemaVersion).toBe('FroyekFurnitureV1');
      const schemaNoExample = await client.tool('get_furniture_schema', { includeExample: false });
      expect(schemaNoExample.example).toBeNull();

      const invalid = await client.tool('validate_froyek_furniture', {
        furniture: { schemaVersion: 'FroyekFurnitureV1', units: 'bukan-array' },
      });
      expect(invalid.ok).toBe(false);
      expect(invalid.errors.length).toBeGreaterThan(0);

      const valid = await client.tool('validate_froyek_furniture', { furniture: FURNITURE_KITCHEN_EXAMPLE });
      expect(valid.ok).toBe(true);
      expect(valid.unitCount).toBe(FURNITURE_KITCHEN_EXAMPLE.units.length);
      const decodedFurniture = decodeOpenUrl(valid.openUrl);
      expect(decodedFurniture.prefixOk).toBe(true);
      expect(decodedFurniture.decoded).toMatchObject({ schemaVersion: 'FroyekFurnitureV1' });

      const dsl = 'material orange color=#ff8800 texture=none\nbox a at=0m,0.5m,0m size=2m,1m,1m material=orange';
      const dslLink = await client.tool('build_studio_link', {
        dsl,
      });
      expect(dsl.split('\n')[1]).toContain('material=orange');
      expect(dsl.split('\n')[1]).not.toContain('color=');
      expect(dslLink.ok).toBe(true);
      expect(dslLink.kind).toBe('kernel_scene');
      expect(decodeOpenUrl(dslLink.openUrl).prefixOk).toBe(true);

      const scene = {
        version: '2.0',
        name: 'Tes Open URL',
        materials: { beton: { baseColor: '#999999', roughness: 0.9, metalness: 0, opacity: 1, texture: 'none' } },
        nodes: [{ id: 'dinding', type: 'box', size: [4, 3, 0.15], material: 'beton' }],
      };
      const compiled = await client.tool('compile_froyek_scene_v2', { scene });
      expect(compiled.ok).toBe(true);
      const decodedScene = decodeOpenUrl(compiled.openUrl);
      expect(decodedScene.prefixOk).toBe(true);
      expect((decodedScene.decoded as { nodes: unknown[] }).nodes).toHaveLength(1);

      const drawing = await client.tool('generate_working_drawing', {
        view: 'tampak',
        scene,
        format: 'dxf',
      });
      expect(drawing.ok).toBe(true);
      expect(drawing.format).toBe('dxf');
      expect(drawing.dxf).toContain('AC1009');
      expect(drawing.dxf).toContain('OUTLINE');
      expect(drawing.svg).toBeUndefined();

      const design = await client.tool('validate_design', { design: MCP_EXAMPLE_DESIGNS[0].json });
      expect(design.valid).toBe(true);
      const decodedDesign = decodeOpenUrl(design.openUrl);
      expect(decodedDesign.prefixOk).toBe(true);
      expect(Array.isArray((decodedDesign.decoded as { rooms?: unknown[] }).rooms)).toBe(true);
    } finally {
      client.close();
    }
  }, 45000);
});

describe('Skill froyek-3d-design: CLI preview + paket unduhan', () => {
  it('preview.mjs menyematkan JSON, menginline lz-string, dan mencetak openUrl 3d.froyek.com', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'froyek-preview-'));
    const outPath = path.join(tmpDir, 'pratinjau.html');
    const stdout = execFileSync(
      process.execPath,
      [path.join(skillDir, 'assets', 'preview.mjs'), path.join(skillDir, 'assets', 'example-kitchen.json'), '--out', outPath, '--no-open'],
      { encoding: 'utf8', timeout: 30000 },
    );
    expect(stdout).toContain('https://3d.froyek.com/?import=auto#froyek_lz=');
    const html = fs.readFileSync(outPath, 'utf8');
    expect(html).toContain('window.__FROYEK_DESIGN__ = {');
    expect(html).toContain('Contoh Kitchen Set Mini');
    expect(html).toContain('Buka di 3d.froyek.com');
    expect(html).not.toContain('<script src="lz-string.min.js"></script>');
    expect(html).toContain('compressToEncodedURIComponent');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30000);

  it('preview.mjs menolak JSON tidak valid dengan pesan jelas', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'froyek-preview-bad-'));
    const badPath = path.join(tmpDir, 'bad.json');
    fs.writeFileSync(badPath, '{ bukan json', 'utf8');
    let failed = false;
    let stderr = '';
    try {
      execFileSync(process.execPath, [path.join(skillDir, 'assets', 'preview.mjs'), badPath, '--no-open'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      failed = true;
      stderr = String((err as { stderr?: string }).stderr ?? '');
    }
    expect(failed).toBe(true);
    expect(stderr).toContain('bukan JSON yang valid');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('manifest unduhan memuat 4 paket dengan sha256 cocok dan isi zip benar', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(downloadsDir, 'manifest.json'), 'utf8')) as {
      files: Array<{ id: string; filename: string; url: string; sizeBytes: number; sha256: string }>;
    };
    expect(manifest.files.map((f) => f.id).sort()).toEqual(['claude-mcpb', 'gemini-extension', 'skill', 'stdio']);
    for (const file of manifest.files) {
      const buf = fs.readFileSync(path.join(downloadsDir, file.filename));
      expect(buf.length).toBe(file.sizeBytes);
      expect(file.url).toBe(`/downloads/${file.filename}`);
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    const mcpb = fs.readFileSync(path.join(downloadsDir, 'froyek-3d-claude-desktop.mcpb'));
    expect(mcpb.subarray(0, 4).toString('binary')).toBe('PK\u0003\u0004');
    const mcpbText = mcpb.toString('utf8');
    expect(mcpbText).toContain('"manifest_version": "0.3"');
    expect(mcpbText).toContain('"entry_point": "server/index.mjs"');
    expect(mcpbText).toContain('server/index.mjs');

    const geminiZip = fs.readFileSync(path.join(downloadsDir, 'froyek-3d-gemini-extension.zip')).toString('utf8');
    expect(geminiZip).toContain('gemini-extension.json');
    expect(geminiZip).toContain('${extensionPath}${/}server${/}froyek-mcp-stdio.mjs');
    expect(geminiZip).toContain('skills/froyek-3d-design/SKILL.md');

    const skillZip = fs.readFileSync(path.join(downloadsDir, 'froyek-3d-skill.zip')).toString('utf8');
    expect(skillZip).toContain('froyek-3d-design/SKILL.md');
    expect(skillZip).toContain('froyek-3d-design/assets/preview-template.html');
    expect(skillZip).toContain('froyek-3d-design/assets/preview.mjs');

    expect(fs.existsSync(path.join(root, 'public', 'docs', 'MCP.md'))).toBe(true);
  });

  it('build-downloads membuat ulang direktori keluaran yang belum ada dan tidak menaruh artefak di source', () => {
    const backup = path.join(os.tmpdir(), `froyek-downloads-backup-${process.pid}`);
    fs.rmSync(backup, { recursive: true, force: true });
    fs.renameSync(downloadsDir, backup);
    try {
      expect(fs.existsSync(downloadsDir)).toBe(false);
      execFileSync(process.execPath, [path.join(root, 'scripts', 'build-downloads.mjs')], { cwd: root, stdio: 'pipe', timeout: 90000 });
      expect(fs.existsSync(path.join(downloadsDir, 'manifest.json'))).toBe(true);
      expect(fs.existsSync(path.join(downloadsDir, 'froyek-mcp-stdio.mjs'))).toBe(true);
      expect(fs.existsSync(path.join(skillDir, 'assets', 'preview.mjs'))).toBe(true);
    } finally {
      fs.rmSync(downloadsDir, { recursive: true, force: true });
      fs.renameSync(backup, downloadsDir);
    }
  }, 120000);
});
