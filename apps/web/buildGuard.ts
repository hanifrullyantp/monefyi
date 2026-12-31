import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Jejak env demo yang ter-inline di bundel hasil build. */
const DEMO_MARKER = /VITE_DEV_DEMO_AUTH["']?\s*:\s*["'`]true["'`]/;
const SCANNED = /\.(html?|m?js)$/i;

/**
 * Daftar pelanggaran di direktori yang akan dipublikasikan (public/ atau dist/).
 * `app/` adalah namespace rute SPA: berkas statis di sana menimpa aplikasi asli.
 */
export function findPublicArtifactViolations(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const violations: string[] = [];
  for (const entry of fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const relative = entry.split(path.sep).join('/');
    const full = path.join(dir, entry);
    if (!fs.statSync(full).isFile()) continue;
    if (/^app\/.*\.html?$/i.test(relative)) {
      violations.push(`${relative}: HTML statis menimpa rute SPA /app`);
    }
    if (SCANNED.test(relative) && DEMO_MARKER.test(fs.readFileSync(full, 'utf8'))) {
      violations.push(`${relative}: artefak dibangun dengan demo auth aktif`);
    }
  }
  return violations.sort();
}

function fail(violations: string[]): never {
  throw new Error(`Build publik ditolak:\n- ${violations.join('\n- ')}`);
}

/** Hanya berlaku untuk `vite build`; dev server lokal tetap boleh memakai demo. */
export function publicBuildGuard(demoAuthFlag: string | undefined): Plugin {
  let publicDir = '';
  let outDir = '';
  let rejected = false;
  return {
    name: 'froyek-public-build-guard',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    buildStart() {
      const violations = findPublicArtifactViolations(publicDir);
      if (demoAuthFlag?.trim().toLowerCase() === 'true') {
        violations.unshift('VITE_DEV_DEMO_AUTH=true aktif pada build');
      }
      rejected = violations.length > 0;
      if (rejected) fail(violations);
    },
    closeBundle() {
      if (rejected) return;
      const violations = findPublicArtifactViolations(outDir);
      if (violations.length) fail(violations);
    },
  };
}
