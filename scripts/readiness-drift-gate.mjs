#!/usr/bin/env node
/**
 * Zero-Drift Readiness Gate.
 *
 * Setiap perubahan kode aplikasi harus tercatat di `changelog[]` pada
 * data/readiness/froyek-readiness.json untuk modul yang terdampak (repoPaths).
 * Gagal (exit 1) bila ada modul terdampak yang belum punya entri changelog baru.
 *
 * Pemakaian:
 *   node scripts/readiness-drift-gate.mjs                 (bandingkan working tree vs HEAD)
 *   node scripts/readiness-drift-gate.mjs --base origin/main
 *   node scripts/readiness-drift-gate.mjs --files a.ts,b.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER_REL = 'data/readiness/froyek-readiness.json';
const REPORT_COMMAND = 'node scripts/dev-admin-report.mjs --stdin';

function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function parseArgs(argv) {
  const out = { base: null, files: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base' && argv[i + 1]) out.base = argv[++i];
    if (argv[i] === '--files' && argv[i + 1]) out.files = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const baseRef = args.base || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : null);

function collectChangedFiles() {
  if (args.files) {
    return args.files.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const files = new Set();
  try {
    if (baseRef) {
      for (const line of git(['diff', '--name-only', `${baseRef}...HEAD`]).split('\n')) {
        if (line) files.add(line);
      }
    } else {
      for (const line of git(['diff', '--name-only', 'HEAD']).split('\n')) {
        if (line) files.add(line);
      }
      for (const line of git(['ls-files', '--others', '--exclude-standard']).split('\n')) {
        if (line) files.add(line);
      }
    }
  } catch {
    // Bukan repo git / ref tidak ditemukan: anggap tidak ada perubahan.
  }
  return [...files];
}

const IGNORE_PREFIXES = ['docs/', 'data/readiness/', 'scripts/', '.github/', 'dist/', '.next/', 'node_modules/'];
const IGNORE_PATTERNS = [
  /\.md$/,
  /package-lock\.json$/,
  /\.generated\.(json|ts)$/,
  /^apps\/web\/src\/data\//,
  /^apps\/landing\/src\/data\//,
  /^apps\/landing\/public\/froyek-home\.html$/,
];
const APP_CODE_PREFIXES = [
  'apps/web/src/',
  'apps/landing/src/',
  'apps/studio-3d/src/',
  'packages/',
  'modul-rab-arena/src/',
  'intero/',
  'agent-core/src/',
];
const REQUIRED_TRACK_E_ARTIFACTS = [
  'data/readiness/froyek-feature-tree.json',
  'data/readiness/froyek-readiness.json',
  'data/readiness/dev-admin-report.json',
];

function isIgnored(file) {
  if (IGNORE_PREFIXES.some((p) => file.startsWith(p))) return true;
  return IGNORE_PATTERNS.some((re) => re.test(file));
}

const ledgerPath = path.join(ROOT, LEDGER_REL);
const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));

function ledgerAtRef(ref) {
  try {
    return JSON.parse(git(['show', `${ref}:${LEDGER_REL}`]));
  } catch {
    return null;
  }
}

const baseLedger = args.files ? null : ledgerAtRef(baseRef || 'HEAD');
const previousKeys = new Set(
  ((baseLedger && baseLedger.changelog) || []).map((e) => `${e.date}|${e.moduleCode}|${e.summary}`),
);
const newEntries = args.files
  ? (ledger.changelog || []).slice(0, 5)
  : (ledger.changelog || []).filter((e) => !previousKeys.has(`${e.date}|${e.moduleCode}|${e.summary}`));
const newEntryModules = new Set(newEntries.map((e) => e.moduleCode));

const changedFiles = collectChangedFiles().filter((f) => !isIgnored(f));
if (changedFiles.length === 0) {
  console.log('READINESS_DRIFT_OK: tidak ada perubahan kode aplikasi yang perlu dicatat.');
  process.exit(0);
}

const allChangedFiles = collectChangedFiles();
const requiredMissing = REQUIRED_TRACK_E_ARTIFACTS.filter((file) => !allChangedFiles.includes(file));
if (requiredMissing.length > 0) {
  console.error('READINESS DRIFT GAGAL: perubahan kode aplikasi memerlukan update feature-tree, readiness ledger, dan dev-admin-report.');
  for (const file of requiredMissing) console.error(`- Artefak wajib belum berubah: ${file}`);
  console.error(`\nJalankan: ${REPORT_COMMAND}`);
  process.exit(1);
}

function modulesForFile(file) {
  return ledger.modules.filter((m) =>
    (m.repoPaths || []).some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)),
  );
}

const affected = new Map(); // moduleCode -> files[]
const unmapped = [];
for (const file of changedFiles) {
  const mods = modulesForFile(file);
  if (mods.length === 0) {
    if (APP_CODE_PREFIXES.some((p) => file.startsWith(p))) unmapped.push(file);
    continue;
  }
  for (const m of mods) {
    if (!affected.has(m.code)) affected.set(m.code, []);
    affected.get(m.code).push(file);
  }
}

const uncovered = [...affected.entries()].filter(([code]) => !newEntryModules.has(code) && !newEntryModules.has('ALL'));

if (newEntries.length === 0 || uncovered.length > 0) {
  console.error('READINESS DRIFT GAGAL: perubahan kode belum tercatat di Log Perubahan (data/readiness/froyek-readiness.json → changelog[]).');
  if (newEntries.length === 0) {
    console.error('- Belum ada entri changelog baru sama sekali.');
  }
  for (const [code, files] of uncovered) {
    console.error(`- Modul ${code} terdampak tetapi belum punya entri changelog baru:`);
    for (const f of files.slice(0, 8)) console.error(`    • ${f}`);
    if (files.length > 8) console.error(`    • ... dan ${files.length - 8} file lain`);
  }
  if (unmapped.length > 0 && newEntries.length === 0) {
    console.error('- File kode di luar repoPaths modul:');
    for (const f of unmapped.slice(0, 8)) console.error(`    • ${f}`);
  }
   console.error(`\nPerbaiki dengan: ${REPORT_COMMAND}`);
  process.exit(1);
}

console.log(
  `READINESS_DRIFT_OK: ${changedFiles.length} file berubah · ${affected.size} modul terdampak tercatat · ${newEntries.length} entri changelog baru` +
    (unmapped.length > 0 ? ` · ${unmapped.length} file di luar repoPaths modul (tercakup entri changelog)` : ''),
);
