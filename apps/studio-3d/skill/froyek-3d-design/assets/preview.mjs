#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = 'https://3d.froyek.com';
const DATA_MARKER = 'window.__FROYEK_DESIGN__ = null;';

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function help() {
  console.log(`Pratinjau Froyek 3D — sketsa 2D + 3D + tombol satu-klik ke 3d.froyek.com

Pemakaian:
  node assets/preview.mjs <design.json | -> [--out pratinjau.html] [--no-open]

Opsi:
  --out, -o <file>   Lokasi file HTML hasil (default: ./froyek-preview.html)
  --no-open          Jangan buka browser otomatis
  --help, -h         Tampilkan bantuan ini

Input JSON yang didukung: FroyekFurnitureV1/V2, HouseSceneV1, FroyekSceneV2 (atau bungkusnya).`);
}

const args = process.argv.slice(2);
let inputArg = null;
let outArg = null;
let shouldOpen = true;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--help' || a === '-h') { help(); process.exit(0); }
  if (a === '--out' || a === '-o') { outArg = args[++i]; if (!outArg) fail('Opsi --out butuh path file.'); continue; }
  if (a === '--no-open') { shouldOpen = false; continue; }
  if (a.startsWith('-') && a !== '-') fail(`Opsi tidak dikenal: ${a}\nJalankan dengan --help untuk bantuan.`);
  if (inputArg === null) inputArg = a;
  else fail(`Argumen berlebih: ${a}`);
}

function looseParse(text) {
  let s = String(text || '').trim();
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1).trim();
  const fence = s.match(/^```(?:json|JSON)?\s*([\s\S]*?)\s*```$/);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch { return undefined; }
}

function readInput() {
  if (inputArg && inputArg !== '-') {
    if (!fs.existsSync(inputArg)) fail(`File tidak ditemukan: ${inputArg}`);
    return fs.readFileSync(inputArg, 'utf8');
  }
  if (!process.stdin.isTTY) return fs.readFileSync(0, 'utf8');
  fail('Tidak ada input JSON. Jalankan: node assets/preview.mjs <design.json>\nAtau jalankan dengan --help.');
}

function isKernelScene(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x) && typeof x.version === 'string' && Array.isArray(x.nodes) && !!x.materials && typeof x.materials === 'object';
}

function detectKind(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'unknown';
  if (isKernelScene(d)) return 'kernel_scene';
  if (isKernelScene(d.scene)) return 'kernel_scene';
  if (d.schemaVersion === 'HouseSceneV1' || (d.site && Array.isArray(d.rooms) && Array.isArray(d.levels))) return 'house_scene';
  if (d.schemaVersion === 'FroyekFurnitureV1' || d.schemaVersion === 'FroyekFurnitureV2' || Array.isArray(d.units)) return 'froyek_furniture';
  if (Array.isArray(d.cabinets) || Array.isArray(d.items) || typeof d.formatVersion === 'number' || d.kind === 'froyek_project_doc' || d.doc) return 'project';
  return 'unknown';
}

function loadLzString(src) {
  try {
    return new Function(`${src}\nreturn typeof LZString !== 'undefined' ? LZString : null;`)();
  } catch {
    return null;
  }
}

const rawText = readInput();
const data = looseParse(rawText);
if (data === undefined) fail('Input bukan JSON yang valid. Periksa kurung, koma, atau kutip.');
const kind = detectKind(data);
if (kind === 'unknown') fail('Format JSON tidak dikenali. Gunakan FroyekFurnitureV1/V2, HouseSceneV1, atau FroyekSceneV2.');

const templatePath = path.join(here, 'preview-template.html');
if (!fs.existsSync(templatePath)) fail(`Template pratinjau tidak ditemukan: ${templatePath}`);
let html = fs.readFileSync(templatePath, 'utf8');
if (!html.includes(DATA_MARKER)) fail('Template pratinjau tidak memiliki penanda data Froyek.');

const safeJson = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
html = html.replace(DATA_MARKER, `window.__FROYEK_DESIGN__ = ${safeJson};`);

const lzPath = path.join(here, 'lz-string.min.js');
if (fs.existsSync(lzPath)) {
  const lzSrc = fs.readFileSync(lzPath, 'utf8');
  html = html.replace('<script src="lz-string.min.js"></script>', `<script>\n${lzSrc}\n</script>`);
  const LZString = loadLzString(lzSrc);
  if (LZString) {
    const openUrl = `${STUDIO}/?import=auto#froyek_lz=${LZString.compressToEncodedURIComponent(JSON.stringify(data))}`;
    console.log(`Buka di 3d.froyek.com (satu klik): ${openUrl}`);
  }
}

const outPath = path.resolve(outArg || path.join(process.cwd(), 'froyek-preview.html'));
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Pratinjau Froyek 3D (${kind}) ditulis ke: ${outPath}`);

if (shouldOpen) {
  try {
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
    const cmdArgs = process.platform === 'win32' ? ['/c', 'start', '', outPath] : [outPath];
    const child = spawn(cmd, cmdArgs, { detached: true, stdio: 'ignore' });
    child.on('error', () => console.log('Tidak bisa membuka browser otomatis. Buka file HTML di atas secara manual.'));
    child.unref();
  } catch {
    console.log('Tidak bisa membuka browser otomatis. Buka file HTML di atas secara manual.');
  }
}
