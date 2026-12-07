import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const TARGET_FILES = [
  'apps/web/src/components/dashboard/Metric.tsx',
  'apps/web/src/components/dashboard/SafeDecisionCard.tsx',
  'apps/web/src/components/dashboard/QuickExpenseModal.tsx',
  'apps/web/src/components/dashboard/UnpaidReceivablesDrawer.tsx',
  'apps/web/src/components/dashboard/cleanup/RapikanBisnisWizard.tsx',
  'apps/web/src/components/dashboard/futuristic/HeroSection.tsx',
  'apps/web/src/components/dashboard/futuristic/ProjectPortfolioCard.tsx',
  'apps/web/src/components/dashboard/futuristic/AtomOffice.tsx',
  'apps/web/src/components/dashboard/futuristic/Workspace.tsx',
  'apps/web/src/components/dashboard/orchestrator/NotificationAiCard.tsx',
];

const FORBIDDEN_COPY_RULES = [
  { id: 'command-os', pattern: /FROYEK COMMAND OS/g, desc: 'Jargon teknis FROYEK COMMAND OS' },
  { id: 'supabase-live', pattern: /SUPABASE LIVE/gi, desc: 'Jargon backend SUPABASE LIVE' },
  { id: 'setujui-jalankan', pattern: /Setujui\s*(?:&amp;|&)\s*Jalankan/g, desc: 'Tombol ambigu Setujui & Jalankan' },
  { id: 'akurasi-ui', pattern: />\s*Akurasi\b|["'`]Akurasi\s/g, desc: 'Istilah menyesatkan Akurasi di UI beranda' },
  { id: 'raw-snake-ui', pattern: />\s*buat_tugas_tindak_lanjut\b/g, desc: 'Identifier mentah buat_tugas_tindak_lanjut di UI' },
  { id: 'raw-perlu-data-ui', pattern: />\s*perlu_data\s*</g, desc: 'Status mentah perlu_data di UI beranda' },
];

const violations = [];

for (const rel of TARGET_FILES) {
  const fullPath = path.join(ROOT, rel);
  if (!fs.existsSync(fullPath)) {
    violations.push({ file: rel, line: 0, rule: 'missing-file', match: 'File tidak ditemukan' });
    continue;
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    for (const rule of FORBIDDEN_COPY_RULES) {
      rule.pattern.lastIndex = 0;
      const m = rule.pattern.exec(line);
      if (m) {
        violations.push({
          file: rel,
          line: idx + 1,
          rule: rule.id,
          desc: rule.desc,
          match: m[0],
        });
      }
    }
  });
}

if (violations.length > 0) {
  console.error('UX JARGON LINT GAGAL:');
  for (const v of violations) {
    console.error(`- ${v.file}:${v.line} [${v.rule}] ${v.desc} -> "${v.match}"`);
  }
  process.exit(1);
}

console.log(`UX_JARGON_LINT_OK files=${TARGET_FILES.length} violations=0`);
