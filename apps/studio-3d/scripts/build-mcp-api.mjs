import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(STUDIO_DIR, 'api', '_bundles');
const require = createRequire(import.meta.url);

fs.mkdirSync(OUT_DIR, { recursive: true });

await esbuild.build({
  stdin: {
    contents: [
      `export { handleMcpHttpRequest } from './src/mcp/mcpServer.ts';`,
      `export { authenticateBearerRequest, handleOAuthHttpRequest, resolveBaseUrl } from './src/mcp/oauth21.ts';`,
      `export { getDefaultDesignStore } from './src/mcp/designStore.ts';`,
      `export { handleAiBody, modelsFromEnv } from './src/ai/gateway.ts';`,
      `export { signAdminToken, verifyAdminToken } from './src/admin/adminToken.ts';`,
      `export { readStoredAdmin, writeStoredAdmin, adminTokenSecret, adminStorageConfigured } from './src/admin/adminServerStore.ts';`,
      `export { checkSuperadminLogin, handleAdminHttp, roleFromClaims, resolveGateway, emptyStoredAdmin, parseStoredAdmin } from './src/admin/superadmin.ts';`,
    ].join('\n'),
    resolveDir: STUDIO_DIR,
    loader: 'ts',
  },
  outfile: path.join(OUT_DIR, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  // Bundle this CommonJS package so ESM callers can use its named exports.
  alias: { 'lz-string': require.resolve('lz-string') },
});

console.log('Built unified MCP API ESM bundle in api/_bundles/server.mjs');
