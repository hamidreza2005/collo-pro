import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { SyncConfig } from './client.ts';
import { createServer, VERSION } from './server.ts';

function readConfig(): SyncConfig {
  const apiUrl = process.env.COLLO_API_URL?.trim();
  const secret = process.env.COLLO_SYNC_SECRET?.trim();
  const missing = [!apiUrl && 'COLLO_API_URL', !secret && 'COLLO_SYNC_SECRET'].filter(Boolean);
  if (missing.length > 0 || !apiUrl || !secret) {
    console.error(`collo-pro-mcp: missing ${missing.join(' and ')}. Set them in your MCP client's "env" config.`);
    process.exit(1);
  }
  try {
    new URL(apiUrl);
  } catch {
    console.error(`collo-pro-mcp: COLLO_API_URL is not a valid URL: ${apiUrl}`);
    process.exit(1);
  }
  return { apiUrl, secret };
}

const server = createServer(readConfig());
await server.connect(new StdioServerTransport());
console.error(`collo-pro-mcp ${VERSION} running on stdio`);
