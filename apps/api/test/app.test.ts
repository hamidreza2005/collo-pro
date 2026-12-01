import { makeTestRepo } from '@collo-pro/db/testing';
import { describe, expect, it } from 'vitest';
import { makeApp } from '../src/app.ts';

const SECRET = 'test-secret';
const auth = { Authorization: `Bearer ${SECRET}` };
const json = { ...auth, 'Content-Type': 'application/json' };

const card = {
  phrase: 'mean streak',
  definition: 'A tendency to be unkind.',
  clozeSentence: 'He harboured a {{c1::mean streak}}.',
  ieltsTopic: 'People & Personality',
  speakingPrompt: 'Describe someone who surprised you.',
  today: '2026-10-21',
};

// biome-ignore lint/suspicious/noExplicitAny: test responses are checked with expect
const read = (res: Response): Promise<any> => res.json();

async function setup(extra: Partial<Parameters<typeof makeApp>[0]> = {}) {
  const { repo, progress } = await makeTestRepo();
  const app = makeApp({ repo, progress, secret: SECRET, ...extra });
  const post = (path: string, body: unknown, headers: Record<string, string> = json) =>
    app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });
  const get = (path: string, headers: Record<string, string> = auth) => app.request(path, { headers });
  return { app, post, get };
}

describe('auth', () => {
  it('serves /api/health without a token', async () => {
    const { get } = await setup();
    const res = await get('/api/health', {});
    expect(res.status).toBe(200);
  });

  it('rejects a missing or wrong token with the error shape', async () => {
    const { get } = await setup();
    for (const headers of [{}, { Authorization: 'Bearer nope' }] as Record<string, string>[]) {
      const res = await get('/api/cards', headers);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        success: false,
        error: 'unauthorized',
        message: 'Missing or invalid bearer token',
      });
    }
  });

  it('returns 429 when the rate limiter says no', async () => {
    const { get } = await setup({ rateLimit: async () => false });
    const res = await get('/api/cards');
    expect(res.status).toBe(429);
    expect((await get('/api/health', {})).status).toBe(200);
  });
});

describe('POST /api/cards', () => {
  it('creates, then updates the same phrase in any case', async () => {
    const { post } = await setup();
    const created = await post('/api/cards', card);
    expect(created.status).toBe(201);
    const body = await read(created);
    expect(body).toMatchObject({ success: true, status: 'created' });

    const updated = await post('/api/cards', { ...card, phrase: 'MEAN STREAK' });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ success: true, cardId: body.cardId, status: 'updated' });
  });

  it('returns 400 for invalid cards and invalid JSON', async () => {
    const { app, post } = await setup();
    const bad = await post('/api/cards', { ...card, clozeSentence: 'no blank here' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ success: false, error: 'validation_error' });

    const notJson = await app.request('/api/cards', { method: 'POST', headers: json, body: '{oops' });
    expect(notJson.status).toBe(400);
  });
});

describe('review flow', () => {
  it('lists due cards, reviews one and reschedules it', async () => {
    const { post, get } = await setup();
    const { cardId } = await read(await post('/api/cards', card));

    const due = await read(await get('/api/cards/due?today=2026-10-21'));
    expect(due.cards.map((c: { id: string }) => c.id)).toEqual([cardId]);

    const review = await post(`/api/cards/${cardId}/review`, { grade: 4, today: '2026-10-21' });
    expect(review.status).toBe(200);
    expect((await read(review)).schedule).toMatchObject({
      repetitionCount: 1,
      intervalDays: 1,
      nextReviewDate: '2026-10-22',
    });

    expect((await read(await get('/api/cards/due?today=2026-10-21'))).cards).toHaveLength(0);
    const one = await read(await get(`/api/cards/${cardId}`));
    expect(one.card.nextReviewDate).toBe('2026-10-22');
  });

  it('filters the list by topic and validates query params', async () => {
    const { post, get } = await setup();
    await post('/api/cards', card);
    await post('/api/cards', { ...card, phrase: 'digital divide', ieltsTopic: 'Technology & Media' });

    const tech = await read(await get(`/api/cards?topic=${encodeURIComponent('Technology & Media')}`));
    expect(tech.cards.map((c: { phrase: string }) => c.phrase)).toEqual(['digital divide']);
    expect((await get('/api/cards?topic=Sports')).status).toBe(400);
    expect((await get('/api/cards/due?today=21-10-2026')).status).toBe(400);
  });

  it('returns 404 for unknown cards and routes, 400 for bad grades', async () => {
    const { post, get } = await setup();
    expect((await get('/api/cards/crd_missing')).status).toBe(404);
    expect((await post('/api/cards/crd_missing/review', { grade: 4, today: '2026-10-21' })).status).toBe(404);
    expect((await get('/api/nope')).status).toBe(404);
    const { cardId } = await read(await post('/api/cards', card));
    expect((await post(`/api/cards/${cardId}/review`, { grade: 2, today: '2026-10-21' })).status).toBe(400);
  });
});

describe('manual card management', () => {
  it('POST ?ifExists=fail returns 409 with the existing id', async () => {
    const { post } = await setup();
    const { cardId } = await read(await post('/api/cards', card));
    const res = await post('/api/cards?ifExists=fail', { ...card, phrase: 'Mean Streak' });
    expect(res.status).toBe(409);
    expect(await read(res)).toMatchObject({ success: false, error: 'conflict', existingId: cardId });
    expect((await post('/api/cards?ifExists=fail', { ...card, phrase: 'new phrase' })).status).toBe(201);
  });

  it('PUT edits a card and DELETE removes it', async () => {
    const { app, post, get } = await setup();
    const { cardId } = await read(await post('/api/cards', card));
    const { today: _t, ...content } = card;
    const put = (id: string, body: unknown) =>
      app.request(`/api/cards/${id}`, { method: 'PUT', headers: json, body: JSON.stringify(body) });

    const edited = await put(cardId, { ...content, definition: 'Edited.', ieltsTopic: 'Miscellaneous' });
    expect(edited.status).toBe(200);
    expect((await read(edited)).card).toMatchObject({ definition: 'Edited.', ieltsTopic: 'Miscellaneous' });
    expect((await put(cardId, { ...content, clozeSentence: 'no blank' })).status).toBe(400);
    expect((await put('crd_missing', content)).status).toBe(404);

    const other = await read(await post('/api/cards', { ...card, phrase: 'other' }));
    expect((await put(other.cardId, content)).status).toBe(409);

    const del = () => app.request(`/api/cards/${cardId}`, { method: 'DELETE', headers: auth });
    expect((await del()).status).toBe(200);
    expect((await del()).status).toBe(404);
    expect((await get(`/api/cards/${cardId}`)).status).toBe(404);
  });

  it('requires the token for PUT and DELETE', async () => {
    const { app } = await setup();
    expect((await app.request('/api/cards/x', { method: 'DELETE' })).status).toBe(401);
    expect((await app.request('/api/cards/x', { method: 'PUT', body: '{}' })).status).toBe(401);
  });
});

describe('POST /api/cards/bulk', () => {
  it('saves valid cards and reports bad or repeated ones by index', async () => {
    const { post, get } = await setup();
    const { today: _t, ...content } = card;
    await post('/api/cards', card);
    const res = await post('/api/cards/bulk', {
      today: '2026-10-21',
      cards: [
        { ...content, phrase: 'digital divide' },
        { ...content, phrase: 'Mean Streak', definition: 'Updated in bulk.' },
        { phrase: 'incomplete' },
        { ...content, phrase: 'DIGITAL DIVIDE', ieltsTopic: 'Technology & Media' },
      ],
    });
    expect(res.status).toBe(200);
    const body = await read(res);
    expect(body.summary).toEqual({ created: 1, updated: 1, failed: 2 });
    expect(body.results.map((r: { status: string }) => r.status)).toEqual([
      'duplicate',
      'updated',
      'invalid',
      'created',
    ]);

    const all = await read(await get('/api/cards'));
    expect(all.cards.map((c: { phrase: string }) => c.phrase).sort()).toEqual(['DIGITAL DIVIDE', 'Mean Streak']);
  });

  it('rejects an empty or oversized batch', async () => {
    const { post } = await setup();
    expect((await post('/api/cards/bulk', { cards: [] })).status).toBe(400);
    expect((await post('/api/cards/bulk', { cards: Array.from({ length: 51 }, () => ({})) })).status).toBe(400);
    expect((await post('/api/cards/bulk', { cards: [card] }, { 'Content-Type': 'application/json' })).status).toBe(401);
  });
});
