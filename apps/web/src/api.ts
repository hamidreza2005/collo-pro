import type {
  ApiError,
  Card,
  CardInput,
  ConnectorInfo,
  Grade,
  IeltsTopic,
  SaveCardResponse,
  SrsUpdate,
} from '@collo-pro/core';
import { localToday } from '@collo-pro/core';
import { getSecret, setSecret } from './auth.ts';

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** On a 409: the card that already has this phrase. */
    readonly existingId?: string,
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
    const error = body && body.success === false ? body : null;
    throw new RequestError(res.status, error?.message ?? `HTTP ${res.status}`, error?.existingId);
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
  connector: () => request<ConnectorInfo>('/connector'),
  /** Fails with a 409 RequestError if the phrase already exists. */
  create: (card: CardInput) =>
    request<SaveCardResponse>('/cards?ifExists=fail', {
      method: 'POST',
      body: JSON.stringify({ ...card, today: localToday() }),
    }).then((r) => r.cardId),
  update: (id: string, card: CardInput) =>
    request<{ card: Card }>(`/cards/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(card) }).then(
      (r) => r.card,
    ),
  remove: (id: string) => request<{ cardId: string }>(`/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  review: (id: string, grade: Grade) =>
    request<{ schedule: SrsUpdate }>(`/cards/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ grade, today: localToday() }),
    }).then((r) => r.schedule),
};
