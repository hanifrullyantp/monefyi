import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { findPublicArtifactViolations } from '../../buildGuard';

const dirs: string[] = [];
function fixture(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  return dir;
}
afterEach(() => dirs.splice(0).forEach(d => fs.rmSync(d, { recursive: true, force: true })));

describe('findPublicArtifactViolations', () => {
  it('menolak artefak demo dan HTML di namespace /app', () => {
    const dir = fixture({ 'app/x/index.html': '<script>const e={VITE_DEV_DEMO_AUTH:"true"}</script>' });
    expect(findPublicArtifactViolations(dir)).toHaveLength(2);
  });

  it('meloloskan aset normal', () => {
    const dir = fixture({ 'index.html': '<div></div>', 'sw.js': 'const e={VITE_DEV_DEMO_AUTH:"false"}' });
    expect(findPublicArtifactViolations(dir)).toEqual([]);
  });

  it('public/ repo ini bersih', () => {
    const publicDir = fileURLToPath(new URL('../../public', import.meta.url));
    expect(findPublicArtifactViolations(publicDir)).toEqual([]);
  });
});
