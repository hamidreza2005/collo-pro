import { makeDrizzleRepo, makeProgressRepo } from '@collo-pro/db';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { drizzle } from 'drizzle-orm/d1';
import { makeApp } from './app.ts';
import { runReminderTick } from './progress.ts';

interface Env {
  DB: D1Database;
  APP_SYNC_SECRET: string;
  /** Turns on the chat-connector MCP endpoint at /api/mcp/<MCP_URL_KEY>. */
  MCP_URL_KEY?: string;
  ALLOWED_ORIGIN?: string;
  API_RATE_LIMITER?: RateLimit;
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const limiter = env.API_RATE_LIMITER;
    const db = drizzle(env.DB);
    const app = makeApp({
      repo: makeDrizzleRepo(db),
      progress: makeProgressRepo(db),
      remindersAvailable: true,
      secret: env.APP_SYNC_SECRET,
      allowedOrigin: env.ALLOWED_ORIGIN || undefined,
      mcpKey: env.MCP_URL_KEY,
      mcpValidator: new CfWorkerJsonSchemaValidator(),
      rateLimit: limiter ? async (key) => (await limiter.limit({ key })).success : undefined,
    });
    return app.fetch(req, env, ctx);
  },

  // The cron trigger in wrangler.jsonc: checks whether it's time for today's reminder.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const db = drizzle(env.DB);
    ctx.waitUntil(
      runReminderTick({ repo: makeDrizzleRepo(db), progress: makeProgressRepo(db) }).then((result) =>
        console.log('reminder tick:', result),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
