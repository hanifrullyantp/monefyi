import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_UX_DOCS = [
  'docs/ux/PROGRESS.md',
  'docs/ux/CHANGELOG.md',
  'docs/ux/DECISIONS.md',
  'docs/ux/OPEN-QUESTIONS.md',
  'docs/ux/AUDIT-REPORT.md',
  'docs/ux/DATA-ISSUES-CATALOG.md',
  'docs/ux/METRIC-REGISTRY.md',
  'docs/ux/DESIGN-DECISIONS.md',
  'docs/ux/COPY-GLOSSARY.md',
  'docs/ux/FLOW-ONBOARDING.md',
];

const missing = [];
for (const rel of REQUIRED_UX_DOCS) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full) || fs.statSync(full).size < 20) {
    missing.push(rel);
  }
}

if (missing.length > 0) {
  console.error('UX DOCS GATE GAGAL - berkas wajib hilang/kosong:');
  missing.forEach((m) => console.error(`- ${m}`));
  process.exit(1);
}

console.log(`UX_DOCS_GATE_OK files=${REQUIRED_UX_DOCS.length}`);
