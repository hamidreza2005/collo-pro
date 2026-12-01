import { makeDrizzleRepo, makeProgressRepo } from '@collo-pro/db';
import { createClient } from '@libsql/client/web';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { drizzle } from 'drizzle-orm/libsql/web';
import { makeApp } from './app.ts';

// Vercel Edge Function: bundled by scripts/build-vercel.mjs.
let app: ReturnType<typeof makeApp> | undefined;

function makeVercelApp() {
  const db = drizzle(createClient({ url: process.env.TURSO_URL ?? '', authToken: process.env.TURSO_TOKEN }));
  return makeApp({
    repo: makeDrizzleRepo(db),
    // Reminders need a scheduler that runs often; Vercel's free cron runs once a day, so they are off here.
    progress: makeProgressRepo(db),
    secret: process.env.APP_SYNC_SECRET ?? '',
    allowedOrigin: process.env.ALLOWED_ORIGIN || undefined,
    mcpKey: process.env.MCP_URL_KEY,
    mcpValidator: new CfWorkerJsonSchemaValidator(),
  });
}

function getApp() {
  app ??= makeVercelApp();
  return app;
}

/** build-vercel.mjs rewrites /api/<path> to /api?__path=<path>; restore the original URL for Hono. */
function originalRequest(req: Request): Request {
  const url = new URL(req.url);
  const path = url.searchParams.get('__path');
  if (path === null || url.pathname !== '/api') return req;
  url.searchParams.delete('__path');
  url.pathname = `/api/${path}`;
  return new Request(url, req);
}

export default function handler(req: Request) {
  return getApp().fetch(originalRequest(req));
}
