import type { IncomingMessage, ServerResponse } from 'node:http';
import type { handleMcpHttpRequest as HandleMcpFn } from '../src/mcp/mcpServer';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { handleMcpHttpRequest } from './_bundles/server.mjs';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await (handleMcpHttpRequest as typeof HandleMcpFn)(req, res);
}
