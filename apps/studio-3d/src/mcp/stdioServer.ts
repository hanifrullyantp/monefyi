#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { createFroyek3dMcpServer } from './mcpServer';
import { InMemoryDesignStore, type McpAuthUser } from './designStore';
import { STUDIO_PUBLIC_URL } from './studioLink';

export const STDIO_LOCAL_USER: McpAuthUser = {
  userId: 'local-stdio',
  email: 'local@froyek.local',
  scopes: ['design:read', 'design:write'],
};

export function createFroyekStdioServer(baseUrl = process.env.FROYEK_STUDIO_URL || STUDIO_PUBLIC_URL) {
  return createFroyek3dMcpServer({
    user: STDIO_LOCAL_USER,
    baseUrl,
    store: new InMemoryDesignStore(),
  });
}

async function main() {
  const server = createFroyekStdioServer();
  await server.connect(new StdioServerTransport());
}

function canonicalRealpath(file: string): string {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return path.resolve(file);
  }
}

const isDirectRun = typeof process !== 'undefined' && Boolean(process.argv[1]) &&
  canonicalRealpath(process.argv[1]) === canonicalRealpath(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main().catch((err) => {
    console.error('[froyek-3d-mcp] gagal memulai server stdio:', err);
    process.exit(1);
  });
}
