#!/usr/bin/env node
/**
 * Fase H1/H2 — Pembangkit & Pemeriksa Indeks Pengetahuan + Matriks Cakupan Froyek AI.
 *
 * Sumber kebenaran:
 *   1. Semua berkas kanonik di `knowledge/*.md` (front-matter wajib + potongan per heading ##).
 *   2. Katalog alat (`agent-core/src/registry.ts` + `capabilities.ts`) → S1.
 *   3. Katalog metrik semantik (`agent-core/src/answer/semanticMetrics.ts`) → S1.
 *   4. Peta halaman aplikasi (`AppShell.tsx` + `Layout.tsx`) → S0.
 *   5. Status kesiapan ekosistem (`data/readiness/froyek-readiness.json`) → S3 (super_admin).
 *   6. Kamus data ringkas (`super_admin` S3 saja; menandai kolom sensitif).
 *
 * Penggunaan:
 *   node scripts/build-ai-knowledge.mjs
 *   node scripts/build-ai-knowledge.mjs --check
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TOOLS } from '../agent-core/src/registry.ts';
import { buildCoverageMatrix, MODULE_LABEL, TOOL_LABEL } from '../agent-core/src/answer/capabilities.ts';
import { redactSecrets } from '../agent-core/src/answer/permissions.ts';
import { METRICS } from '../agent-core/src/answer/semanticMetrics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const checkOnly = process.argv.includes('--check');

const VALID_MODUL = new Set(['proyek', 'keuangan', 'sdm', 'pembelian', 'cs', 'estimator', 'umum']);
const VALID_JENIS = new Set([
  'cara_pakai',
  'panduan_fitur',
  'kebijakan_batas',
  'skema_data',
  'glosarium',
  'faq',
  'contoh_pertanyaan',
  'playbook',
  'katalog_alat',
  'peta_halaman',
  'kemampuan',
]);
const VALID_AUDIENS = new Set(['umum', 'pengguna_org', 'owner_org', 'admin_org', 'super_admin', 'internal_marketing']);
const VALID_SENS = new Set(['S0', 'S1', 'S2', 'S3', 'S4', 'S5']);
const REQUIRED_KEYS = ['id', 'judul', 'modul', 'jenis', 'audiens', 'sensitivitas', 'versi', 'diperbarui', 'sumber_kebenaran', 'status', 'pemilik'];

function listMarkdownFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMarkdownFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out.sort();
}

function unquote(s) {
  const t = String(s ?? '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

function parseFrontMatter(raw, relPath) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${relPath}: front-matter YAML tidak ditemukan`);
  const fmLines = m[1].split(/\r?\n/);
  const data = {};
  let currentKey = null;
  for (const line of fmLines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const itemMatch = line.match(/^\s*-\s+(.+)$/);
    if (itemMatch && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      data[currentKey].push(unquote(itemMatch[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const val = kv[2].trim();
    if (!val) {
      data[key] = [];
      currentKey = key;
    } else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[key] = inner ? inner.split(',').map((x) => unquote(x)).filter(Boolean) : [];
      currentKey = null;
    } else {
      data[key] = unquote(val);
      currentKey = null;
    }
  }
  return { meta: data, body: m[2] };
}

function slugify(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'bagian';
}

function splitSections(body, fallbackTitle) {
  const lines = body.split(/\r?\n/);
  const sections = [];
  let title = fallbackTitle;
  let buf = [];
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      const text = buf.join('\n').trim();
      if (text) sections.push({ bagian: title, teks: text });
      title = h2[1].trim();
      buf = [];
    } else {
      buf.push(line);
    }
  }
  const tail = buf.join('\n').trim();
  if (tail) sections.push({ bagian: title, teks: tail });
  return sections;
}

function assertCleanKnowledgeText(text, label) {
  const dlp = redactSecrets(text);
  if (dlp.redactions > 0) throw new Error(`${label}: ditemukan pola rahasia/secret (${dlp.kinds.join(', ')})`);
  if (/\bplanner_[a-z0-9_]+\b/i.test(text)) {
    throw new Error(`${label}: dokumen knowledge/ tidak boleh menyebut nama tabel planner_*`);
  }
}

const SPECIALIST_TITLE = {
  manager: 'Koordinator Utama (General Manager)',
  project: 'Agen Proyek & Lapangan',
  finance: 'Agen Keuangan & Piutang',
  purchasing: 'Agen Pembelian & Supplier',
  hr: 'Agen SDM & Kehadiran',
  advisor: 'Penasihat Keuangan & Proyek',
  cs: 'Agen Layanan & Informasi Proyek',
};

const SPECIALIST_MODUL = {
  manager: 'umum',
  project: 'proyek',
  finance: 'keuangan',
  purchasing: 'pembelian',
  hr: 'sdm',
  advisor: 'keuangan',
  cs: 'cs',
};

function buildGeneratedChunks(maxDocDate) {
  const extra = [];

  // (a) Katalog alat per spesialis (label awam saja, tanpa nama mesin)
  for (const specialist of ['manager', 'project', 'finance', 'purchasing', 'hr', 'advisor', 'cs']) {
    const tools = TOOLS.filter((t) => t.specialists.includes(specialist));
    if (!tools.length) continue;
    const listText = tools
      .map((t) => {
        const labelAwam = TOOL_LABEL[t.name] ?? t.description;
        const aksi = t.risk === 'read' ? 'Membaca data' : 'Menyiapkan draf perubahan (butuh persetujuan)';
        const syarat = t.minRole === 'worker' ? 'semua anggota organisasi' : t.minRole === 'manager' ? 'pengelola dan pemilik' : 'pemilik';
        return `- ${labelAwam} (${aksi}; minimal: ${syarat})`;
      })
      .join('\n');
    extra.push({
      id: `katalog-alat#${specialist}`,
      docId: 'katalog-alat',
      judul: 'Katalog Kemampuan Alat Froyek AI',
      bagian: SPECIALIST_TITLE[specialist],
      modul: SPECIALIST_MODUL[specialist],
      jenis: 'katalog_alat',
      audiens: 'pengguna_org',
      sensitivitas: 'S1',
      diperbarui: maxDocDate,
      versi: 1,
      rute: ['/app/chat'],
      kataKunci: ['alat ai', 'kemampuan', 'bisa apa', specialist],
      teks: `Kemampuan ${SPECIALIST_TITLE[specialist]}:\n${listText}`,
    });
  }

  // (b) Katalog metrik semantik resmi
  for (const m of METRICS) {
    const siapa = m.minRole === 'worker' ? 'Semua anggota aktif organisasi' : m.minRole === 'manager' ? 'Pengelola dan pemilik organisasi' : 'Hanya pemilik organisasi';
    extra.push({
      id: `katalog-metrik#${slugify(m.id)}`,
      docId: 'katalog-metrik',
      judul: 'Katalog Angka & Analisa Data Froyek',
      bagian: m.label,
      modul: m.module,
      jenis: 'skema_data',
      audiens: m.minRole === 'owner' ? 'owner_org' : m.minRole === 'manager' ? 'admin_org' : 'pengguna_org',
      sensitivitas: m.minRole === 'worker' ? 'S1' : 'S2',
      diperbarui: maxDocDate,
      versi: 1,
      rute: [m.route],
      kataKunci: [m.label.toLowerCase(), m.module, 'data', 'analisa'],
      teks: `${m.label}: ${m.definisi} Rumus: ${m.rumus} Sumber: ${m.sumber}. Siapa boleh melihat: ${siapa}. Halaman terkait: ${m.route}.`,
    });
  }

  // (c) Peta halaman terverifikasi dari AppShell.tsx & Layout.tsx (S0, umum)
  extra.push({
    id: 'peta-halaman#daftar-menu',
    docId: 'peta-halaman',
    judul: 'Peta Halaman & Menu Utama Froyek',
    bagian: 'Daftar Halaman di Aplikasi',
    modul: 'umum',
    jenis: 'peta_halaman',
    audiens: 'umum',
    sensitivitas: 'S0',
    diperbarui: maxDocDate,
    versi: 1,
    rute: ['/app?tab=home', '/app/chat', '/app?tab=projects', '/app?tab=finance', '/app?tab=hr', '/app/estimator'],
    kataKunci: ['menu', 'halaman', 'di mana', 'navigasi', 'rute', 'letak'],
    teks: [
      'Daftar halaman resmi Froyek:',
      '- Beranda & ringkasan usaha: /app?tab=home',
      '- Chat AI Froyek: /app/chat',
      '- Daftar Proyek, jadwal, progres & RAP: /app?tab=projects (rincian satu proyek: /app/projects/:id)',
      '- Keuangan, buku besar, piutang & hutang: /app?tab=finance dan /app/finance-v2',
      '- SDM, absensi, kasbon & gaji: /app?tab=hr',
      '- Estimator penawaran & RAB: /app/estimator dan /app/rab',
      '- Data Master bahan/harga: /app/database',
      '- Pengaturan organisasi & akun: /app?tab=settings',
    ].join('\n'),
  });

  // (d) Status kesiapan modul dari froyek-readiness.json (S3, super_admin saja)
  const readiness = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/readiness/froyek-readiness.json'), 'utf8'));
  const readyDate = String(readiness.updatedAt || maxDocDate).slice(0, 10);
  const modLines = (readiness.modules || []).map((m) => `- ${m.name}: status ${m.status}, skor ${m.score}/100`).join('\n');
  extra.push({
    id: 'kesiapan-sistem#ringkasan-modul',
    docId: 'kesiapan-sistem',
    judul: 'Status Kesiapan Modul Froyek (Khusus Super Admin)',
    modul: 'umum',
    bagian: 'Ringkasan Skor Kesiapan',
    jenis: 'kemampuan',
    audiens: 'super_admin',
    sensitivitas: 'S3',
    diperbarui: readyDate,
    versi: 1,
    rute: ['/app?tab=settings'],
    kataKunci: ['kesiapan', 'skor modul', 'readiness', 'super admin'],
    teks: `Ringkasan kesiapan ekosistem Froyek (${readiness.ecosystemScore ?? '-'}/100, status ${readiness.ecosystemStatus ?? '-'}):\n${modLines}`,
  });

  // (e) Kamus data ringkas (S3, super_admin saja; menandai kolom sensitif)
  extra.push({
    id: 'kamus-data-internal#tabel-utama',
    docId: 'kamus-data-internal',
    judul: 'Kamus Data Utama Organisasi (Khusus Super Admin)',
    bagian: 'Tabel & Kolom Sensitif',
    modul: 'umum',
    jenis: 'skema_data',
    audiens: 'super_admin',
    sensitivitas: 'S3',
    diperbarui: maxDocDate,
    versi: 1,
    rute: ['/app/database'],
    kataKunci: ['skema', 'kamus data', 'kolom sensitif', 'super admin'],
    teks: [
      'Tabel inti yang diawasi oleh AI (selalu terisolasi per organisasi):',
      '- planner_projects: proyek, status, progres, anggaran, tanggal rencana.',
      '- planner_work_items: item pekerjaan, bobot, progres, lampiran.',
      '- planner_receivables & planner_payables: piutang dan hutang beserta jatuh tempo.',
      '- planner_journal_entries & planner_journal_lines: buku besar akuntansi dan alokasi proyek.',
      '- planner_finance_accounts: daftar akun termasuk kas/dompet.',
      '- planner_attendance_records: catatan absensi masuk/pulang anggota.',
      '- planner_org_members: anggota organisasi. KOLOM SENSITIF (dilarang ditampilkan di chat biasa): bank_name, bank_account, bank_holder, phone, address.',
    ].join('\n'),
  });

  return extra;
}

function renderCoverageMarkdown(matrix, version, updatedAt, docCount, chunkCount) {
  const fmtCell = (c) => {
    const icon = c.status === 'siap' ? '✅ siap' : c.status === 'sebagian' ? '⚠️ sebagian' : '❌ belum';
    const items = c.melayani.length ? c.melayani.slice(0, 3).join(', ') + (c.melayani.length > 3 ? ` (+${c.melayani.length - 3})` : '') : '—';
    return `${icon}<br/><small>${items} · ${c.batasPeran}</small>`;
  };
  const rows = matrix
    .map((r) => `| **${r.label}** | ${fmtCell(r.jawab)} | ${fmtCell(r.data)} | ${fmtCell(r.analisa)} | ${fmtCell(r.perintah)} |`)
    .join('\n');

  const belumList = [];
  for (const r of matrix) {
    for (const col of ['jawab', 'data', 'analisa', 'perintah']) {
      if (r[col].status === 'belum') belumList.push(`- **${r.label} — ${col}:** belum tersedia; AI akan menjawab jujur belum mampu dan mencatatnya ke antrean usulan fitur.`);
    }
  }

  return `# H-MATRIKS-CAKUPAN — Katalog Kemampuan & Peta Cakupan Froyek AI

**Dibangkitkan otomatis oleh:** \`scripts/build-ai-knowledge.mjs\` (jangan sunting manual)
**Versi KB:** \`${version}\` · **Diperbarui:** ${updatedAt} · **Dokumen:** ${docCount} · **Potongan terindeks:** ${chunkCount}

## Peta Modul × 4 Kemampuan Utama

| Modul | Jawab (Cara Pakai) | Data (Baca Angka) | Analisa (Tren/Banding) | Perintah (Lewat Kartu Setuju) |
|---|---|---|---|---|
${rows}

## Daftar Keterbatasan ("Sel Belum")

${belumList.length ? belumList.join('\n') : '- Semua sel memiliki cakupan minimal.'}

## Penegakan Batas & Sensitivitas (H2)

- \`S0\` (umum): dapat dilihat semua pengguna.
- \`S1\` (anggota org): memerlukan keanggotaan aktif organisasi.
- \`S2\` (pengelola/pemilik org): piutang, hutang, arus kas, sisa anggaran, margin proyek (khusus pemilik).
- \`S3\` (khusus super admin): kesiapan ekosistem & kamus data internal — disaring di server dan **tidak masuk bundle browser**.
- \`S4\` (marketing internal) & \`S5\` (secret/kunci): **dilarang masuk indeks** oleh skrip CI.
`;
}

function buildAll() {
  const knowledgeDir = path.join(ROOT, 'knowledge');
  const files = listMarkdownFiles(knowledgeDir);
  if (!files.length) throw new Error('Folder knowledge/ kosong');

  const seenIds = new Set();
  const chunks = [];
  let maxDocDate = '2026-01-01';

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const raw = fs.readFileSync(file, 'utf8');
    const { meta, body } = parseFrontMatter(raw, rel);

    for (const k of REQUIRED_KEYS) {
      if (meta[k] === undefined || meta[k] === '' || (Array.isArray(meta[k]) && !meta[k].length)) {
        throw new Error(`${rel}: field front-matter wajib kosong -> ${k}`);
      }
    }
    if (seenIds.has(meta.id)) throw new Error(`${rel}: id duplikat -> ${meta.id}`);
    seenIds.add(meta.id);

    if (!VALID_MODUL.has(meta.modul)) throw new Error(`${rel}: modul tidak valid -> ${meta.modul}`);
    if (!VALID_JENIS.has(meta.jenis)) throw new Error(`${rel}: jenis tidak valid -> ${meta.jenis}`);
    if (!VALID_AUDIENS.has(meta.audiens)) throw new Error(`${rel}: audiens tidak valid -> ${meta.audiens}`);
    if (!VALID_SENS.has(meta.sensitivitas)) throw new Error(`${rel}: sensitivitas tidak valid -> ${meta.sensitivitas}`);
    if (meta.sensitivitas === 'S4' || meta.sensitivitas === 'S5') throw new Error(`${rel}: sensitivitas ${meta.sensitivitas} dilarang diindeks`);
    if (meta.audiens === 'internal_marketing') throw new Error(`${rel}: audiens internal_marketing dilarang diindeks`);

    const sources = Array.isArray(meta.sumber_kebenaran) ? meta.sumber_kebenaran : [meta.sumber_kebenaran];
    for (const s of sources) {
      const target = path.join(ROOT, String(s));
      if (!fs.existsSync(target)) throw new Error(`${rel}: sumber_kebenaran tidak ditemukan -> ${s}`);
    }

    assertCleanKnowledgeText(raw, rel);

    const dateStr = String(meta.diperbarui).slice(0, 10);
    if (dateStr > maxDocDate) maxDocDate = dateStr;

    const rute = Array.isArray(meta.rute) ? meta.rute : meta.rute ? [String(meta.rute)] : [];
    const kataKunci = Array.isArray(meta.kata_kunci) ? meta.kata_kunci : meta.kata_kunci ? [String(meta.kata_kunci)] : [];
    const versi = Number(meta.versi) || 1;
    const sections = splitSections(body, meta.judul);
    if (!sections.length) throw new Error(`${rel}: tidak ada isi atau heading ##`);

    sections.forEach((sec, idx) => {
      chunks.push({
        id: `${meta.id}#${slugify(sec.bagian)}-${idx + 1}`,
        docId: meta.id,
        judul: meta.judul,
        bagian: sec.bagian,
        modul: meta.modul,
        jenis: meta.jenis,
        audiens: meta.audiens,
        sensitivitas: meta.sensitivitas,
        diperbarui: dateStr,
        versi,
        rute,
        kataKunci,
        teks: sec.teks,
      });
    });
  }

  const generatedExtra = buildGeneratedChunks(maxDocDate);
  const allChunks = [...chunks, ...generatedExtra];

  const payloadHash = crypto.createHash('sha256').update(JSON.stringify(allChunks)).digest('hex').slice(0, 12);
  const version = `${maxDocDate}-${payloadHash}`;

  const countsByModule = {};
  const countsBySensitivity = {};
  const countsByKind = {};
  for (const c of allChunks) {
    countsByModule[c.modul] = (countsByModule[c.modul] ?? 0) + 1;
    countsBySensitivity[c.sensitivitas] = (countsBySensitivity[c.sensitivitas] ?? 0) + 1;
    countsByKind[c.jenis] = (countsByKind[c.jenis] ?? 0) + 1;
  }

  const matrix = buildCoverageMatrix(countsByModule);

  const outIndex = [
    '// GENERATED FILE — jangan sunting manual. Jalankan: node scripts/build-ai-knowledge.mjs',
    "import type { KnowledgeChunk } from './knowledgeSearch.ts';",
    '',
    `export const KNOWLEDGE_VERSION = ${JSON.stringify(version)};`,
    `export const KNOWLEDGE_UPDATED_AT = ${JSON.stringify(maxDocDate)};`,
    `export const KNOWLEDGE_INDEX: KnowledgeChunk[] = ${JSON.stringify(allChunks, null, 2)};`,
    '',
  ].join('\n');

  const outSummary =
    JSON.stringify(
      {
        version,
        updatedAt: maxDocDate,
        docCount: files.length,
        chunkCount: allChunks.length,
        countsByModule,
        countsBySensitivity,
        countsByKind,
      },
      null,
      2,
    ) + '\n';

  const outMatrix = JSON.stringify({ version, updatedAt: maxDocDate, rows: matrix }, null, 2) + '\n';
  const outDoc = renderCoverageMarkdown(matrix, version, maxDocDate, files.length, allChunks.length);

  return {
    version,
    docCount: files.length,
    chunkCount: allChunks.length,
    outputs: [
      { rel: 'agent-core/src/answer/knowledgeIndex.generated.ts', content: outIndex },
      { rel: 'apps/web/src/data/aiKnowledgeSummary.generated.json', content: outSummary },
      { rel: 'apps/web/src/data/aiCoverageMatrix.generated.json', content: outMatrix },
      { rel: 'docs/agent/H-MATRIKS-CAKUPAN.md', content: outDoc },
    ],
  };
}

const built = buildAll();

if (checkOnly) {
  const stale = [];
  for (const o of built.outputs) {
    const full = path.join(ROOT, o.rel);
    if (!fs.existsSync(full) || fs.readFileSync(full, 'utf8') !== o.content) stale.push(o.rel);
  }
  if (stale.length) {
    console.error('AI_KB_STALE:', stale.join(', '));
    process.exit(1);
  }
  console.log(`AI_KB_BUILD_OK version=${built.version} chunks=${built.chunkCount} docs=${built.docCount}`);
} else {
  for (const o of built.outputs) {
    const full = path.join(ROOT, o.rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, o.content, 'utf8');
  }
  console.log(`AI_KB_BUILT version=${built.version} chunks=${built.chunkCount} docs=${built.docCount}`);
}
