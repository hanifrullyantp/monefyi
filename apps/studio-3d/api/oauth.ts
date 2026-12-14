import type { IncomingMessage, ServerResponse } from 'node:http';
import type { handleOAuthHttpRequest as HandleOAuthFn } from '../src/mcp/oauth21';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { handleOAuthHttpRequest } from './_bundles/server.mjs';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await (handleOAuthHttpRequest as typeof HandleOAuthFn)(req, res);
}
