import {
  applySm2,
  CardInputSchema,
  type CardRepo,
  DateSchema,
  ReviewInputSchema,
  type SaveCardResponse,
  TopicSchema,
  utcToday,
} from '@collo-pro/core';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { handleError, handleNotFound, NotFoundError } from './errors.ts';

export interface AppDeps {
  repo: CardRepo;
  secret: string;
  /** Set only for a split deployment where the web app runs on another origin. */
  allowedOrigin?: string;
  /** Returns false when the caller is over the limit. */
  rateLimit?: (key: string) => Promise<boolean>;
}

export function makeApp(deps: AppDeps) {
  const app = new Hono().basePath('/api');
  app.onError(handleError);
  app.notFound(handleNotFound);

  if (deps.allowedOrigin) {
    app.use('*', cors({ origin: deps.allowedOrigin, allowHeaders: ['Authorization', 'Content-Type'] }));
  }

  app.get('/health', (c) => c.json({ success: true, status: 'ok' }));

  if (deps.rateLimit) {
    const rateLimit = deps.rateLimit;
    app.use('*', async (c, next) => {
      const key = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'unknown';
      if (!(await rateLimit(key))) throw new HTTPException(429);
      await next();
    });
  }

  if (!deps.secret) throw new Error('APP_SYNC_SECRET is not set');
  app.use('*', bearerAuth({ token: deps.secret }));

  app.post('/cards', async (c) => {
    const { today, ...card } = CardInputSchema.parse(await c.req.json());
    const result = await deps.repo.upsert(card, today ?? utcToday());
    const body: SaveCardResponse = { success: true, cardId: result.id, status: result.status };
    return c.json(body, result.status === 'created' ? 201 : 200);
  });

  app.get('/cards/due', async (c) => {
    const today = DateSchema.parse(c.req.query('today') ?? utcToday());
    const topicParam = c.req.query('topic');
    const topic = topicParam ? TopicSchema.parse(topicParam) : undefined;
    return c.json({ success: true, today, cards: await deps.repo.due(today, topic) });
  });

  app.get('/cards', async (c) => {
    const topicParam = c.req.query('topic');
    const topic = topicParam ? TopicSchema.parse(topicParam) : undefined;
    return c.json({ success: true, cards: await deps.repo.list(topic) });
  });

  app.get('/cards/:id', async (c) => {
    const card = await deps.repo.get(c.req.param('id'));
    if (!card) throw new NotFoundError(`Card ${c.req.param('id')} not found`);
    return c.json({ success: true, card });
  });

  app.post('/cards/:id/review', async (c) => {
    const id = c.req.param('id');
    const { grade, today } = ReviewInputSchema.parse(await c.req.json());
    const card = await deps.repo.get(id);
    if (!card) throw new NotFoundError(`Card ${id} not found`);
    const update = applySm2(card, grade, today);
    await deps.repo.saveReview(id, update);
    return c.json({ success: true, cardId: id, schedule: update });
  });

  return app;
}

export type App = ReturnType<typeof makeApp>;
