import type { ApiError, BulkSaveResponse, NewCard, SaveCardResponse } from '@collo-pro/core';

export interface SyncConfig {
  apiUrl: string;
  secret: string;
}

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
export type SaveResult = Result<SaveCardResponse>;
export type SaveManyResult = Result<BulkSaveResponse>;

/** Posts JSON to the user's deployment and turns every failure into a message the model can relay. */
async function post<T extends { success: true }>(
  config: SyncConfig,
  path: string,
  payload: unknown,
): Promise<Result<T>> {
  const url = new URL(path, config.apiUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Network error: could not reach ${url.origin} (${reason}). Check COLLO_API_URL.` };
  }

  const body = (await res.json().catch(() => null)) as T | ApiError | null;
  if (res.ok && body?.success) return { ok: true, data: body };

  const detail = body && !body.success ? body.message : `HTTP ${res.status}`;
  if (res.status === 401) return { ok: false, message: 'Bad token: COLLO_SYNC_SECRET does not match APP_SYNC_SECRET.' };
  if (res.status === 400) return { ok: false, message: `Validation error: ${detail}` };
  if (res.status === 404) return { ok: false, message: `Not found (${detail}). The deployment may need updating.` };
  if (res.status === 429) return { ok: false, message: 'Rate limited by the server. Wait a minute and try again.' };
  return { ok: false, message: `Server error (${res.status}): ${detail}` };
}

export function saveCard(config: SyncConfig, card: NewCard, today: string): Promise<SaveResult> {
  return post(config, '/api/cards', { ...card, today });
}

export function saveCards(config: SyncConfig, cards: NewCard[], today: string): Promise<SaveManyResult> {
  return post(config, '/api/cards/bulk', { cards, today });
}
