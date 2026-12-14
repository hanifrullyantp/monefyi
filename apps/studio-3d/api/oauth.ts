import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleOAuthHttpRequest } from '../src/mcp/oauth21';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleOAuthHttpRequest(req, res);
}

