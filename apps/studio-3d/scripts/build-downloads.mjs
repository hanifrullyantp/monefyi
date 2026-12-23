#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'downloads');
const skillDir = path.join(root, 'skill', 'froyek-3d-design');
const STUDIO_URL = 'https://3d.froyek.com';
const VERSION = '1.0.0';

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(path.join(skillDir, 'assets'), { recursive: true });
fs.mkdirSync(path.join(skillDir, 'references'), { recursive: true });

/* ---------- util ---------- */
function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(0, 12);
    cen.writeUInt16LE(0x21, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

function collectFiles(dir, base = dir) {
  const out = [];
  const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const item of items) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...collectFiles(full, base));
    else if (item.isFile()) out.push({ name: path.relative(base, full).replace(/\\/g, '/'), full });
  }
  return out;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function evalTsModule(code) {
  const res = await esbuild.build({
    stdin: { contents: code, resolveDir: root, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });
  const tmp = path.join(os.tmpdir(), `froyek-downloads-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, res.outputFiles[0].text, 'utf8');
  try {
    return await import(pathToFileURL(tmp).href);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/* ---------- 1. Aset skill dari sumber kebenaran ---------- */
const lzSource = path.join(root, 'node_modules', 'lz-string', 'libs', 'lz-string.min.js');
if (!fs.existsSync(lzSource)) throw new Error('lz-string.min.js tidak ditemukan di node_modules');
fs.copyFileSync(lzSource, path.join(skillDir, 'assets', 'lz-string.min.js'));

const aiLanguageDoc = path.join(root, '..', '..', 'docs', 'FROYEK-3D-AI-LANGUAGE.md');
if (fs.existsSync(aiLanguageDoc)) {
  fs.copyFileSync(aiLanguageDoc, path.join(skillDir, 'references', 'FROYEK-3D-AI-LANGUAGE.md'));
}

const mod = await evalTsModule(`
  import { FURNITURE_KITCHEN_EXAMPLE, getFurnitureSchemaPayload } from './src/mcp/furnitureSchema';
  import { MCP_EXAMPLE_DESIGNS } from './src/mcp/designSchema';
  import { validateDesignPayload } from './src/mcp/designValidator';
  export const furnitureExample = FURNITURE_KITCHEN_EXAMPLE;
  export const furnitureSchema = getFurnitureSchemaPayload();
  const houseRes = validateDesignPayload(MCP_EXAMPLE_DESIGNS[0].json);
  export const houseExample = houseRes.compiledScene ?? MCP_EXAMPLE_DESIGNS[0].json;
`);
writeFile(path.join(skillDir, 'assets', 'example-kitchen.json'), JSON.stringify(mod.furnitureExample, null, 2) + '\n');
writeFile(path.join(skillDir, 'assets', 'example-house.json'), JSON.stringify(mod.houseExample, null, 2) + '\n');
writeFile(path.join(skillDir, 'references', 'furniture-schema.json'), JSON.stringify(mod.furnitureSchema, null, 2) + '\n');

/* ---------- 2. Bundel server MCP stdio ---------- */
const stdioEntry = path.join(root, 'src', 'mcp', 'stdioServer.ts');
const stdioOut = path.join(outDir, 'froyek-mcp-stdio.mjs');
await esbuild.build({
  entryPoints: [stdioEntry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: stdioOut,
  logLevel: 'warning',
  legalComments: 'none',
  banner: { js: '// Froyek 3D Studio — MCP stdio server (bundel mandiri, butuh Node.js 20+)' },
});
let stdioText = fs.readFileSync(stdioOut, 'utf8');
if (!stdioText.startsWith('#!')) {
  fs.writeFileSync(stdioOut, '#!/usr/bin/env node\n' + stdioText, 'utf8');
} else if (!stdioText.startsWith('#!/usr/bin/env node')) {
  stdioText = stdioText.replace(/^#![^\n]*\n/, '#!/usr/bin/env node\n');
  fs.writeFileSync(stdioOut, stdioText, 'utf8');
}
const stdioBuf = fs.readFileSync(stdioOut);

/* ---------- 3. Paket skill (.zip) ---------- */
const skillZip = makeZip([
  ...collectFiles(skillDir).map((f) => ({
    name: `froyek-3d-design/${f.name}`,
    data: fs.readFileSync(f.full),
  })),
  {
    name: 'froyek-3d-design/README-INSTALL.txt',
    data: [
      'Froyek 3D Design — Skill + Pratinjau 2D/3D',
      '',
      'Instalasi:',
      '1. Salin folder "froyek-3d-design" ke ~/.claude/skills/ (Claude Code / Claude Desktop).',
      '   Untuk proyek tertentu: salin ke <proyek>/.claude/skills/.',
      '2. Buka agen AI, minta desain rumah / kitchen set / scene 3D.',
      '3. Agen menulis JSON lalu menjalankan:',
      '   node froyek-3d-design/assets/preview.mjs froyek-design.json',
      '4. Halaman pratinjau menampilkan sketsa 2D + 3D dengan tombol',
      '   "Buka di 3d.froyek.com" (satu klik, JSON terbawa via import=auto).',
      '',
      'Coba langsung tanpa agen:',
      '  node froyek-3d-design/assets/preview.mjs froyek-3d-design/assets/example-kitchen.json',
      '',
      'Butuh Node.js 20+. Pratinjau berjalan 100% offline di browser.',
    ].join('\n'),
  },
]);
fs.writeFileSync(path.join(outDir, 'froyek-3d-skill.zip'), skillZip);

/* ---------- 4. Ekstensi Gemini CLI (.zip) ---------- */
const extRoot = 'froyek-3d';
const geminiManifest = {
  name: 'froyek-3d',
  version: VERSION,
  description:
    'Froyek 3D Studio: generate denah rumah, kitchen set, dan scene 3D lewat MCP, pratinjau 2D/3D, lalu buka satu-klik di 3d.froyek.com.',
  contextFileName: 'GEMINI.md',
  mcpServers: {
    froyek3d: {
      command: 'node',
      args: ['${extensionPath}${/}server${/}froyek-mcp-stdio.mjs'],
      cwd: '${extensionPath}',
    },
  },
};
const geminiContext = `# Froyek 3D Studio (ekstensi Gemini CLI)

Kamu terhubung ke MCP server \`froyek3d\` (stdio lokal, tanpa akun/OAuth) dan punya skill \`froyek-3d-design\` di folder ekstensi ini.

## Kapan dipakai
Saat pengguna meminta denah rumah, kitchen set/lemari/kabinet, atau adegan 3D:
1. Panggil tool MCP \`froyek3d\`:
   - Furnitur: \`get_furniture_schema\` → \`validate_froyek_furniture\` → \`build_studio_link\`.
   - Rumah: \`get_design_schema\` → \`validate_design\` → \`build_studio_link\`.
   - Scene/DSL: \`parse_froyek_dsl\` / \`compile_froyek_scene_v2\` (hasilnya berisi \`openUrl\`).
2. Perbaiki semua \`errors[]\` sampai valid.
3. Simpan JSON ke \`froyek-design.json\` lalu tampilkan pratinjau 2D + 3D:
   \`node froyek-3d/skills/froyek-3d-design/assets/preview.mjs froyek-design.json --no-open\`
   (sesuaikan path folder ekstensi bila perlu; folder ekstensi bernama \`froyek-3d\`).
4. Sertakan \`openUrl\` (format \`https://3d.froyek.com/?import=auto#froyek_lz=...\`) di jawaban agar pengguna bisa membukanya satu klik.

## Instal ekstensi ini
- \`gemini extensions link ./froyek-3d\` (dari folder hasil ekstrak) atau salin ke \`~/.gemini/extensions/froyek-3d\`.
- Coba langsung: \`node froyek-3d/skills/froyek-3d-design/assets/preview.mjs froyek-3d/skills/froyek-3d-design/assets/example-kitchen.json\`.
`;
const geminiEntries = [
  { name: `${extRoot}/gemini-extension.json`, data: JSON.stringify(geminiManifest, null, 2) + '\n' },
  { name: `${extRoot}/GEMINI.md`, data: geminiContext },
  { name: `${extRoot}/server/froyek-mcp-stdio.mjs`, data: stdioBuf },
  ...collectFiles(skillDir).map((f) => ({
    name: `${extRoot}/skills/froyek-3d-design/${f.name}`,
    data: fs.readFileSync(f.full),
  })),
  {
    name: `${extRoot}/README-INSTALL.txt`,
    data: [
      'Froyek 3D — Ekstensi Gemini CLI (MCP + Skill)',
      '',
      'Instalasi:',
      '1. Ekstrak zip ini sehingga ada folder "froyek-3d".',
      '2. Dari folder induknya jalankan:  gemini extensions link ./froyek-3d',
      '   (atau salin folder froyek-3d ke ~/.gemini/extensions/)',
      '3. Jalankan ulang gemini. MCP server "froyek3d" + panduan GEMINI.md + skill aktif.',
      '',
      'Butuh Node.js 20+ (tanpa npm install, server sudah dibundel).',
    ].join('\n'),
  },
];
fs.writeFileSync(path.join(outDir, 'froyek-3d-gemini-extension.zip'), makeZip(geminiEntries));

/* ---------- 5. Claude Desktop (.mcpb) ---------- */
const mcpbManifest = {
  $schema: 'https://raw.githubusercontent.com/modelcontextprotocol/mcpb/main/dist/mcpb-manifest-v0.3.schema.json',
  manifest_version: '0.3',
  name: 'froyek-3d',
  display_name: 'Froyek 3D Studio',
  version: VERSION,
  description: 'Generate denah rumah, kitchen set, dan scene 3D Froyek lalu buka satu-klik di 3d.froyek.com.',
  long_description:
    'MCP server Froyek 3D Studio (lokal, stdio, tanpa akun). Menyediakan skema & validasi HouseSceneV1, FroyekFurnitureV1/V2 (kitchen set/lemari), FroyekSceneV2, FroyekDSL (.f3d), gambar kerja 2D, diagnosa spasial, dan tautan satu-klik openUrl (?import=auto#froyek_lz=...) yang langsung menampilkan hasil generate di 3d.froyek.com.',
  author: { name: 'Froyek', url: 'https://froyek.com' },
  homepage: 'https://3d.froyek.com',
  documentation: 'https://3d.froyek.com/docs/MCP.md',
  license: 'MIT',
  keywords: ['froyek', '3d', 'arsitektur', 'kitchen-set', 'denah', 'bim', 'rab'],
  server: {
    type: 'node',
    entry_point: 'server/index.mjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/server/index.mjs'],
      env: { FROYEK_STUDIO_URL: STUDIO_URL },
    },
  },
  tools: [
    { name: 'get_design_schema', description: 'Skema, contoh, dan panduan HouseSceneV1.' },
    { name: 'validate_design', description: 'Validasi desain rumah + openUrl ke 3d.froyek.com.' },
    { name: 'get_furniture_schema', description: 'Panduan + contoh kitchen set FroyekFurnitureV1/V2.' },
    { name: 'validate_froyek_furniture', description: 'Validasi kitchen set/lemari + openUrl.' },
    { name: 'compile_froyek_scene_v2', description: 'Kompilasi FroyekSceneV2 + CSG boolean + openUrl.' },
    { name: 'parse_froyek_dsl', description: 'Parse bahasa deklaratif FroyekDSL (.f3d) + openUrl.' },
    { name: 'inspect_scene_diagnostics', description: 'Diagnosa spasial terstruktur untuk FroyekSceneV2.' },
    { name: 'generate_working_drawing', description: 'Gambar kerja 2D (denah, tampak, potongan) SVG.' },
    { name: 'build_studio_link', description: 'Tautan satu-klik ke 3d.froyek.com dari design/scene/furniture/dsl.' },
    { name: 'create_design', description: 'Simpan desain rumah ke penyimpanan lokal sesi.' },
    { name: 'get_design', description: 'Ambil desain tersimpan berdasarkan id.' },
    { name: 'update_design', description: 'Perbarui desain tersimpan.' },
    { name: 'list_designs', description: 'Daftar desain tersimpan di sesi ini.' },
    { name: 'get_capabilities', description: 'Registry kapabilitas Studio 3D.' },
  ],
  compatibility: {
    platforms: ['darwin', 'win32', 'linux'],
    runtimes: { node: '>=20.0.0' },
  },
};
const mcpbEntries = [
  { name: 'manifest.json', data: JSON.stringify(mcpbManifest, null, 2) + '\n' },
  { name: 'server/index.mjs', data: stdioBuf },
  {
    name: 'README-INSTALL.txt',
    data: [
      'Froyek 3D Studio — Claude Desktop Extension (.mcpb)',
      '',
      'Instalasi:',
      '1. Klik dua kali file froyek-3d-claude-desktop.mcpb (atau Settings > Extensions > Install).',
      '2. Minta Claude: "Buat kitchen set 3 meter, lalu buka di 3d.froyek.com".',
      '',
      'Server berjalan lokal lewat Node.js (stdio), tanpa akun/OAuth. openUrl mengarah ke 3d.froyek.com.',
    ].join('\n'),
  },
];
fs.writeFileSync(path.join(outDir, 'froyek-3d-claude-desktop.mcpb'), makeZip(mcpbEntries));

/* ---------- 6. Manifest unduhan ---------- */
const outputs = [
  {
    id: 'claude-mcpb',
    label: 'Claude Desktop (.mcpb)',
    filename: 'froyek-3d-claude-desktop.mcpb',
    install: 'Klik dua kali file .mcpb untuk memasang di Claude Desktop.',
  },
  {
    id: 'gemini-extension',
    label: 'Gemini CLI (ekstensi)',
    filename: 'froyek-3d-gemini-extension.zip',
    install: 'Ekstrak, lalu jalankan: gemini extensions link ./froyek-3d',
  },
  {
    id: 'skill',
    label: 'Skill Froyek 3D (preview 2D/3D)',
    filename: 'froyek-3d-skill.zip',
    install: 'Ekstrak folder froyek-3d-design ke ~/.claude/skills/ (atau folder skill agen Anda).',
  },
  {
    id: 'stdio',
    label: 'MCP stdio manual (Node 20+)',
    filename: 'froyek-mcp-stdio.mjs',
    install: 'node froyek-mcp-stdio.mjs — daftarkan sebagai MCP server stdio di klien mana pun.',
  },
];
const manifest = {
  generatedAt: new Date().toISOString(),
  studioUrl: STUDIO_URL,
  files: outputs.map((o) => {
    const buf = fs.readFileSync(path.join(outDir, o.filename));
    return {
      ...o,
      url: `/downloads/${o.filename}`,
      sizeBytes: buf.length,
      sha256: sha256(buf),
    };
  }),
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const mcpDoc = path.join(root, '..', '..', 'docs', 'MCP.md');
if (fs.existsSync(mcpDoc)) {
  const docOut = path.join(root, 'public', 'docs', 'MCP.md');
  fs.mkdirSync(path.dirname(docOut), { recursive: true });
  fs.copyFileSync(mcpDoc, docOut);
}

console.log(
  `Downloads siap di public/downloads/: ${manifest.files.map((f) => `${f.filename} (${(f.sizeBytes / 1024).toFixed(0)} KB)`).join(', ')}`,
);
