import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Fokus pada komponen keputusan aman, laci piutang, dan riwayat aktivitas yang aktif dipakai di froyek.com/app
const TARGET_FILES = [
  'apps/web/src/components/dashboard/SafeDecisionCard.tsx',
  'apps/web/src/components/dashboard/UnpaidReceivablesDrawer.tsx',
  'apps/web/src/components/dashboard/futuristic/Workspace.tsx',
  'apps/web/src/components/dashboard/cleanup/RapikanBisnisWizard.tsx',
];

const FORBIDDEN_COPY_RULES = [
  { id: 'setujui-jalankan', pattern: /Setujui\s*(?:&amp;|&)\s*Jalankan/g, desc: 'Tombol ambigu Setujui & Jalankan' },
  { id: 'draf-aman', pattern: /DRAF\s+aman/gi, desc: 'Istilah membingungkan DRAF aman pada kartu keputusan' },
  { id: 'butuh-izin-box', pattern: /Kenapa ini butuh izin Anda\?/g, desc: 'Kotak alasan lama yang diganti Alasan & Dampak' },
  { id: 'raw-snake-ui', pattern: />\s*buat_tugas_tindak_lanjut\b/g, desc: 'Identifier mentah buat_tugas_tindak_lanjut di UI' },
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
