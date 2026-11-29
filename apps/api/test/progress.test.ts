import type { NewCard } from '@collo-pro/core';
import { makeTestRepo } from '@collo-pro/db/testing';
import { describe, expect, it } from 'vitest';
import { makeApp } from '../src/app.ts';
import { KEYS, runReminderTick } from '../src/progress.ts';
import { b64url, encryptPayload, fromB64url, generateVapidKeys, vapidAuthorization } from '../src/webpush.ts';

const SECRET = 'test-secret';
const auth = { Authorization: `Bearer ${SECRET}` };
const json = { ...auth, 'Content-Type': 'application/json' };
// biome-ignore lint/suspicious/noExplicitAny: test responses are checked with expect
const read = (res: Response): Promise<any> => res.json();

const card: NewCard = {
  phrase: 'take the plunge',
  definition: 'To finally do something risky.',
  clozeSentence: 'She decided to {{c1::take the plunge}}.',
  ieltsTopic: 'Work, Business & Leadership',
  speakingPrompt: 'Describe a big decision.',
};

/** A browser-side push subscription: an ECDH key pair plus the auth secret. */
async function browserSubscription(endpoint = 'https://push.example/sub/1') {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  return { pair, publicRaw, authSecret, endpoint, p256dh: b64url(publicRaw), auth: b64url(authSecret) };
}

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: string | Uint8Array<ArrayBuffer>,
  len: number,
) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const infoBytes = typeof info === 'string' ? new TextEncoder().encode(info) : info;
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: infoBytes }, key, len * 8),
  );
}

/** What the browser does on receipt (RFC 8291 section 3.4 / RFC 8188), written out separately from the sender. */
async function decrypt(body: Uint8Array<ArrayBuffer>, sub: Awaited<ReturnType<typeof browserSubscription>>) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idLen = body[20] as number;
  const senderPublic = body.slice(21, 21 + idLen);
  const ciphertext = body.slice(21 + idLen);
  expect(rs).toBe(4096);

  const senderKey = await crypto.subtle.importKey(
    'raw',
    senderPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: senderKey }, sub.pair.privateKey, 256),
  );
  const info = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...sub.publicRaw, ...senderPublic]);
  const ikm = await hkdf(sub.authSecret, shared, info, 32);
  const cek = await hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = await hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext));
  expect(plain.at(-1)).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('web push', () => {
  it('encrypts a payload the browser can decrypt', async () => {
    const sub = await browserSubscription();
    const message = JSON.stringify({ title: 'Hi', body: 'é'.repeat(300) });
    expect(await decrypt(await encryptPayload(message, sub), sub)).toBe(message);
  });

  it('signs a VAPID JWT for the push service origin', async () => {
    const keys = await generateVapidKeys('https://collo.example');
    const now = Date.UTC(2026, 10, 29);
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, now);
    const [, jwt = '', k = ''] = header.match(/^vapid t=([^,]+), k=(.+)$/) ?? [];
    expect(k).toBe(keys.publicKey);
    const [h = '', c = '', sig = ''] = jwt.split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(c)));
    expect(claims).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 43200,
      sub: 'https://collo.example',
    });
    const pub = await crypto.subtle.importKey('raw', fromB64url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pub,
      fromB64url(sig),
      new TextEncoder().encode(`${h}.${c}`),
    );
    expect(ok).toBe(true);
  });
});

/** Records push requests instead of sending them. Endpoints containing "gone" answer 410. */
function fakePushService() {
  const calls: { url: string; headers: Headers; body: Uint8Array<ArrayBuffer> }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      headers: new Headers(init?.headers),
      body: new Uint8Array(init?.body as Uint8Array<ArrayBuffer>),
    });
    return new Response(null, { status: url.includes('gone') ? 410 : 201 });
  }) as typeof fetch;
  return { calls, fetcher };
}

async function setup() {
  const { repo, progress } = await makeTestRepo();
  const push = fakePushService();
  const app = makeApp({ repo, progress, secret: SECRET, remindersAvailable: true, pushFetch: push.fetcher });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
  return { app, repo, progress, push, send };
}

describe('progress API', () => {
  it('counts reviews, warm-ups and speaking toward the daily goal', async () => {
    const { send, repo } = await setup();
    await send('PUT', '/api/settings', {
      dailyGoal: 2,
      timezone: 'Asia/Tehran',
      reminders: { enabled: false, startHour: 13, endHour: 22 },
    });
    const a = await repo.upsert(card, '2026-11-28');
    const b = await repo.upsert({ ...card, phrase: 'steep learning curve' }, '2026-11-28');

    const r1 = await read(await send('POST', `/api/cards/${a.id}/review`, { grade: 4, today: '2026-11-28' }));
    expect(r1.today).toMatchObject({ cards: 1, goal: 2, met: false, streak: 0 });
    const r2 = await read(await send('POST', '/api/activity', { cardId: b.id, kind: 'warmup', today: '2026-11-28' }));
    expect(r2.today).toMatchObject({ cards: 2, met: true, streak: 1 });
    // The same card again doesn't add a word.
    const r3 = await read(await send('POST', '/api/activity', { cardId: b.id, kind: 'speak', today: '2026-11-28' }));
    expect(r3.today.cards).toBe(2);

    const progress = await read(await send('GET', '/api/progress?today=2026-11-29'));
    expect(progress.today).toMatchObject({ day: '2026-11-29', cards: 0, streak: 1, met: false });
    expect(progress.longest).toBe(1);
    expect(progress.totalCards).toBe(2);
    expect(progress.calendar).toHaveLength(182);
    expect(progress.calendar.at(-2)).toEqual({ day: '2026-11-28', cards: 2, status: 'met' });
  });

  it('returns default settings and rejects bad ones', async () => {
    const { send } = await setup();
    const res = await read(await send('GET', '/api/settings'));
    expect(res).toMatchObject({ settings: { dailyGoal: 10 }, remindersAvailable: true, devices: 0 });
    const bad = await send('PUT', '/api/settings', { ...res.settings, timezone: 'Nowhere/Land' });
    expect(bad.status).toBe(400);
  });

  it('subscribes a device, sends a test and forgets expired devices', async () => {
    const { send, push } = await setup();
    const key = await read(await send('GET', '/api/push/key'));
    expect(fromB64url(key.publicKey)).toHaveLength(65);
    // The key is created once and kept.
    expect((await read(await send('GET', '/api/push/key'))).publicKey).toBe(key.publicKey);

    const good = await browserSubscription('https://push.example/ok');
    const gone = await browserSubscription('https://push.example/gone');
    for (const s of [good, gone]) {
      const res = await send('POST', '/api/push/subscriptions', {
        endpoint: s.endpoint,
        keys: { p256dh: s.p256dh, auth: s.auth },
      });
      expect(res.status).toBe(201);
    }

    const result = await read(await send('POST', '/api/push/test'));
    expect(result).toMatchObject({ sent: 1, gone: 1, failed: 0 });
    const call = push.calls.find((c) => c.url === good.endpoint);
    expect(call?.headers.get('Content-Encoding')).toBe('aes128gcm');
    expect(JSON.parse(await decrypt(call?.body as Uint8Array<ArrayBuffer>, good)).title).toContain('Reminders');
    expect((await read(await send('GET', '/api/settings'))).devices).toBe(1);

    await send('DELETE', '/api/push/subscriptions', { endpoint: good.endpoint });
    expect((await read(await send('GET', '/api/settings'))).devices).toBe(0);
  });
});

describe('reminder tick', () => {
  async function ready(goal = 10) {
    const ctx = await setup();
    await ctx.send('PUT', '/api/settings', {
      dailyGoal: goal,
      timezone: 'Asia/Tehran',
      reminders: { enabled: true, startHour: 13, endHour: 22 },
    });
    await ctx.send('GET', '/api/push/key');
    const sub = await browserSubscription();
    await ctx.send('POST', '/api/push/subscriptions', {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    });
    const tick = (iso: string, random = () => 0.5) =>
      runReminderTick({
        repo: ctx.repo,
        progress: ctx.progress,
        now: new Date(iso),
        random,
        fetcher: ctx.push.fetcher,
      });
    return { ...ctx, sub, tick };
  }

  it('sends once a day at the planned local time', async () => {
    const { tick, push, progress, sub, repo } = await ready();
    await repo.upsert(card, '2026-11-29');
    // Tehran is UTC+3:30. random 0.5 picks 17:30 local (13:00 + 4.5h) = 14:00 UTC.
    expect(await tick('2026-11-29T00:00:00Z')).toBe('waiting');
    expect(await progress.getValue(KEYS.reminderPlan)).toEqual({
      day: '2026-11-29',
      minute: 17 * 60 + 30,
      sent: false,
    });
    expect(await tick('2026-11-29T13:45:00Z')).toBe('waiting');
    expect(await tick('2026-11-29T14:00:00Z')).toBe('sent');
    expect(await tick('2026-11-29T14:15:00Z')).toBe('already_sent');
    expect(push.calls).toHaveLength(1);
    const payload = JSON.parse(await decrypt(push.calls[0]?.body as Uint8Array<ArrayBuffer>, sub));
    expect(payload.body).toContain('1 card due');

    // Next local day gets a new plan.
    expect(await tick('2026-11-29T21:00:00Z')).toBe('waiting');
    expect((await progress.getValue<{ day: string }>(KEYS.reminderPlan))?.day).toBe('2026-11-30');
  });

  it('stays quiet when the goal is already done', async () => {
    const { tick, push, send, repo } = await ready(1);
    const { id } = await repo.upsert(card, '2026-11-29');
    await send('POST', `/api/cards/${id}/review`, { grade: 4, today: '2026-11-29' });
    expect(await tick('2026-11-29T18:00:00Z', () => 0)).toBe('goal_met');
    expect(push.calls).toHaveLength(0);
  });

  it('does nothing when reminders are off', async () => {
    const { tick, send } = await ready();
    await send('PUT', '/api/settings', {
      dailyGoal: 10,
      timezone: 'Asia/Tehran',
      reminders: { enabled: false, startHour: 13, endHour: 22 },
    });
    expect(await tick('2026-11-29T18:00:00Z')).toBe('disabled');
  });
});
