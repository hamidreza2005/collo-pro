import type { ApiError, Card, Grade, IeltsTopic, SrsUpdate } from '@collo-pro/core';
import { localToday } from '@collo-pro/core';
import { getSecret, setSecret } from './auth.ts';

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, secret = getSecret()): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secret ?? ''}`, 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new RequestError(0, 'Could not reach the server. Check your connection.');
  }
  const body = (await res.json().catch(() => null)) as (T & { success: true }) | ApiError | null;
  if (res.status === 401) {
    if (secret === getSecret()) setSecret(null);
    throw new RequestError(401, 'That secret was not accepted.');
  }
  if (!res.ok || !body || body.success === false) {
    throw new RequestError(res.status, body && body.success === false ? body.message : `HTTP ${res.status}`);
  }
  return body as T;
}

const topicQuery = (topic?: IeltsTopic) => (topic ? `topic=${encodeURIComponent(topic)}` : '');

export const api = {
  /** Checks a secret before it is stored. */
  verify: (secret: string) => request<{ cards: Card[] }>('/cards', {}, secret),
  due: (topic?: IeltsTopic) =>
    request<{ cards: Card[] }>(`/cards/due?today=${localToday()}&${topicQuery(topic)}`).then((r) => r.cards),
  list: (topic?: IeltsTopic) => request<{ cards: Card[] }>(`/cards?${topicQuery(topic)}`).then((r) => r.cards),
  get: (id: string) => request<{ card: Card }>(`/cards/${encodeURIComponent(id)}`).then((r) => r.card),
  review: (id: string, grade: Grade) =>
    request<{ schedule: SrsUpdate }>(`/cards/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ grade, today: localToday() }),
    }).then((r) => r.schedule),
};
