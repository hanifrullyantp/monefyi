#!/usr/bin/env node
/**
 * Wrapper CLI untuk uji asap H7 (memanggil Vitest pada `answerSmoke.test.ts`).
 * Keputusan otonom: Node 24 tidak dapat me-resolve import relatif tanpa ekstensi `.ts`
 * pada rantai `runtime.ts -> packages/domain/src/*.ts`, sehingga harness dijalankan lewat Vitest.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const webDir = path.join(ROOT, 'apps/web');

const res = spawnSync(
  './node_modules/.bin/vitest',
  ['run', '--testTimeout=15000', 'src/lib/answer/answerSmoke.test.ts'],
  {
    cwd: webDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co',
      VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    },
  },
);

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
console.log('H7_SMOKE_OK');
