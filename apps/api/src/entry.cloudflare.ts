import { makeDrizzleRepo } from '@collo-pro/db';
import { drizzle } from 'drizzle-orm/d1';
import { makeApp } from './app.ts';

interface Env {
  DB: D1Database;
  APP_SYNC_SECRET: string;
  ALLOWED_ORIGIN?: string;
  API_RATE_LIMITER?: RateLimit;
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const limiter = env.API_RATE_LIMITER;
    const app = makeApp({
      repo: makeDrizzleRepo(drizzle(env.DB)),
      secret: env.APP_SYNC_SECRET,
      allowedOrigin: env.ALLOWED_ORIGIN || undefined,
      rateLimit: limiter ? async (key) => (await limiter.limit({ key })).success : undefined,
    });
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
