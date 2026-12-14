import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(STUDIO_DIR, 'api', '_bundles');

fs.mkdirSync(OUT_DIR, { recursive: true });

const entries = [
  { name: 'mcp', entry: path.join(STUDIO_DIR, 'src', 'mcp', 'mcpServer.ts') },
  { name: 'oauth', entry: path.join(STUDIO_DIR, 'src', 'mcp', 'oauth21.ts') },
  { name: 'designs', entry: path.join(STUDIO_DIR, 'src', 'mcp', 'designStore.ts') },
];

for (const item of entries) {
  await esbuild.build({
    entryPoints: [item.entry],
    outfile: path.join(OUT_DIR, `${item.name}.mjs`),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
  });
}

console.log(`Built ${entries.length} MCP API ESM bundles in api/_bundles/`);

