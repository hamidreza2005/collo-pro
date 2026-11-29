import {
  ActivityInputSchema,
  addDays,
  applySm2,
  BulkInputSchema,
  buildCalendar,
  bulkResponse,
  CardInputSchema,
  type CardRepo,
  CardUpdateSchema,
  type ConnectorInfo,
  DateSchema,
  type NewActivity,
  type ProgressRepo,
  type ProgressResponse,
  PushSubscriptionSchema,
  PushUnsubscribeSchema,
  prepareBulk,
  type ReminderPlan,
  ReviewInputSchema,
  type SaveCardResponse,
  type SettingsResponse,
  SettingsSchema,
  type TodayProgress,
  TopicSchema,
  todayOf,
  utcToday,
} from '@collo-pro/core';
import { createCardServer } from '@collo-pro/mcp-tool';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { jsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/types.js';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { timingSafeEqual } from 'hono/utils/buffer';
import { ConflictError, handleError, handleNotFound, NotFoundError } from './errors.ts';
import { getVapidKeys, KEYS, loadSettings, sendToAll, summarize } from './progress.ts';

export interface AppDeps {
  repo: CardRepo;
  progress: ProgressRepo;
  /** True where a scheduler runs the reminder tick (the Cloudflare cron trigger). */
  remindersAvailable?: boolean;
  /** For tests: replaces fetch when talking to push services. */
  pushFetch?: typeof fetch;
  secret: string;
  /** Set only for a split deployment where the web app runs on another origin. */
  allowedOrigin?: string;
  /** Returns false when the caller is over the limit. */
  rateLimit?: (key: string) => Promise<boolean>;
  /**
   * Secret path segment for the hosted MCP endpoint, /api/mcp/<key>, used by chat-app connectors
   * (Claude.ai, ChatGPT) that can't send a bearer token. Unset means the endpoint is off.
   */
  mcpKey?: string;
  /** Validator for the MCP SDK; the Cloudflare entry passes one that works on Workers. */
  mcpValidator?: jsonSchemaValidator;
}

export const MIN_MCP_KEY_LENGTH = 32;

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

  // Registered before bearerAuth: the key in the URL is the credential here.
  app.all('/mcp/:key', async (c) => {
    const expected = deps.mcpKey ?? '';
    if (expected.length < MIN_MCP_KEY_LENGTH || !(await timingSafeEqual(c.req.param('key'), expected))) {
      throw new NotFoundError('Not found');
    }
    // Stateless server: nothing to stream on GET and no session to end on DELETE. The spec allows 405 here.
    if (c.req.method !== 'POST') {
      return c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }, 405, {
        Allow: 'POST',
      });
    }
    // The chat app can't tell us the user's date. Yesterday in UTC is "today or earlier" in every
    // timezone, so a new card is due right away wherever the user is.
    const dueNow = addDays(utcToday(), -1);
    const server = createCardServer({
      jsonSchemaValidator: deps.mcpValidator,
      save: async (card) => {
        const result = await deps.repo.upsert(card, dueNow);
        return { ok: true, cardId: result.id, status: result.status };
      },
      saveMany: async (list) => {
        const prepared = prepareBulk(list);
        const saved = await deps.repo.upsertMany(
          prepared.toSave.map((t) => t.card),
          dueNow,
        );
        return { ok: true, response: bulkResponse(prepared, saved) };
      },
    });
    // Stateless: a fresh server per request, plain JSON responses, no sessions to keep.
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  });

  /** Logs practice and returns today's progress, with the goal snapshotted for later. */
  async function logActivity(a: Omit<NewActivity, 'goal'>): Promise<TodayProgress> {
    const settings = await loadSettings(deps.progress);
    await deps.progress.logActivity({ ...a, goal: settings.dailyGoal });
    return todayOf(await summarize(deps.progress, a.day, settings.dailyGoal));
  }

  if (!deps.secret) throw new Error('APP_SYNC_SECRET is not set');
  app.use('*', bearerAuth({ token: deps.secret }));

  // ?ifExists=fail (used by the web app's Add form) returns 409 instead of updating an existing phrase.
  app.post('/cards', async (c) => {
    const { today, ...card } = CardInputSchema.parse(await c.req.json());
    if (c.req.query('ifExists') === 'fail') {
      const created = await deps.repo.create(card, today ?? utcToday());
      if (created.status === 'conflict') throw new ConflictError(created.existingId);
      const body: SaveCardResponse = { success: true, cardId: created.id, status: 'created' };
      return c.json(body, 201);
    }
    const result = await deps.repo.upsert(card, today ?? utcToday());
    const body: SaveCardResponse = { success: true, cardId: result.id, status: result.status };
    return c.json(body, result.status === 'created' ? 201 : 200);
  });

  // Partial success: invalid or repeated items are reported per index, the rest are saved.
  app.post('/cards/bulk', async (c) => {
    const { cards, today } = BulkInputSchema.parse(await c.req.json());
    const prepared = prepareBulk(cards);
    const saved = await deps.repo.upsertMany(
      prepared.toSave.map((t) => t.card),
      today ?? utcToday(),
    );
    return c.json(bulkResponse(prepared, saved));
  });

  app.get('/cards/due', async (c) => {
    const today = DateSchema.parse(c.req.query('today') ?? utcToday());
    const topicParam = c.req.query('topic');
    const topic = topicParam ? TopicSchema.parse(topicParam) : undefined;
    return c.json({ success: true, today, cards: await deps.repo.due(today, topic) });
  });

  // Behind the bearer token, so only the owner can see the connector URL (it contains MCP_URL_KEY).
  app.get('/connector', (c) => {
    const key = deps.mcpKey ?? '';
    const info: ConnectorInfo =
      key.length >= MIN_MCP_KEY_LENGTH
        ? { success: true, enabled: true, url: `${new URL(c.req.url).origin}/api/mcp/${key}` }
        : { success: true, enabled: false, reason: key ? 'too_short' : 'missing', minLength: MIN_MCP_KEY_LENGTH };
    // The URL is a credential: keep it out of shared caches.
    c.header('Cache-Control', 'no-store');
    return c.json(info);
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

  app.put('/cards/:id', async (c) => {
    const id = c.req.param('id');
    const result = await deps.repo.update(id, CardUpdateSchema.parse(await c.req.json()));
    if (result.status === 'not_found') throw new NotFoundError(`Card ${id} not found`);
    if (result.status === 'conflict') throw new ConflictError(result.existingId);
    return c.json({ success: true, card: await deps.repo.get(id) });
  });

  app.delete('/cards/:id', async (c) => {
    const id = c.req.param('id');
    if (!(await deps.repo.remove(id))) throw new NotFoundError(`Card ${id} not found`);
    return c.json({ success: true, cardId: id });
  });

  app.post('/cards/:id/review', async (c) => {
    const id = c.req.param('id');
    const { grade, today } = ReviewInputSchema.parse(await c.req.json());
    const card = await deps.repo.get(id);
    if (!card) throw new NotFoundError(`Card ${id} not found`);
    const update = applySm2(card, grade, today);
    await deps.repo.saveReview(id, update);
    const progress = await logActivity({ cardId: id, kind: 'review', grade, day: today });
    return c.json({ success: true, cardId: id, schedule: update, today: progress });
  });

  // Warm-up cards and speaking takes count toward the daily goal without touching the schedule.
  app.post('/activity', async (c) => {
    const { cardId, kind, today } = ActivityInputSchema.parse(await c.req.json());
    return c.json({ success: true, today: await logActivity({ cardId, kind, day: today }) });
  });

  app.get('/progress', async (c) => {
    const today = DateSchema.parse(c.req.query('today') ?? utcToday());
    const settings = await loadSettings(deps.progress);
    const activity = await deps.progress.activityByDay();
    const summary = await summarize(deps.progress, today, settings.dailyGoal);
    const body: ProgressResponse = {
      success: true,
      today: todayOf(summary),
      longest: summary.longest,
      totalCards: await deps.progress.totalCards(),
      calendar: buildCalendar(summary, activity),
    };
    return c.json(body);
  });

  const settingsBody = async (): Promise<SettingsResponse> => ({
    success: true,
    settings: await loadSettings(deps.progress),
    remindersAvailable: deps.remindersAvailable ?? false,
    devices: (await deps.progress.listSubscriptions()).length,
  });

  app.get('/settings', async (c) => c.json(await settingsBody()));

  app.put('/settings', async (c) => {
    const settings = SettingsSchema.parse(await c.req.json());
    await deps.progress.setValue(KEYS.settings, settings);
    // A new window or timezone takes effect today, unless today's reminder already went out.
    const plan = await deps.progress.getValue<ReminderPlan>(KEYS.reminderPlan);
    if (plan && !plan.sent) await deps.progress.setValue(KEYS.reminderPlan, null);
    return c.json(await settingsBody());
  });

  app.get('/push/key', async (c) => {
    const keys = await getVapidKeys(deps.progress, new URL(c.req.url).origin);
    return c.json({ success: true, publicKey: keys.publicKey });
  });

  app.post('/push/subscriptions', async (c) => {
    const { endpoint, keys } = PushSubscriptionSchema.parse(await c.req.json());
    await deps.progress.addSubscription({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
    return c.json(await settingsBody(), 201);
  });

  app.delete('/push/subscriptions', async (c) => {
    const { endpoint } = PushUnsubscribeSchema.parse(await c.req.json());
    await deps.progress.removeSubscription(endpoint);
    return c.json(await settingsBody());
  });

  app.post('/push/test', async (c) => {
    const keys = await getVapidKeys(deps.progress, new URL(c.req.url).origin);
    const result = await sendToAll(
      deps.progress,
      keys,
      { title: 'Reminders are on 🔔', body: 'This is what your daily nudge will look like.', url: '/', tag: 'test' },
      deps.pushFetch,
    );
    return c.json({ success: true, ...result });
  });

  return app;
}

export type App = ReturnType<typeof makeApp>;
