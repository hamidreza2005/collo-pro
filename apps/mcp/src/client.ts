import type { ApiError, NewCard, SaveCardResponse } from '@collo-pro/core';

export interface SyncConfig {
  apiUrl: string;
  secret: string;
}

export type SaveResult = { ok: true; data: SaveCardResponse } | { ok: false; message: string };

/** Posts a card to the user's deployment and turns every failure into a message the model can relay. */
export async function saveCard(config: SyncConfig, card: NewCard, today: string): Promise<SaveResult> {
  const url = new URL('/api/cards', config.apiUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...card, today }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Network error: could not reach ${url.origin} (${reason}). Check COLLO_API_URL.` };
  }

  const body = (await res.json().catch(() => null)) as SaveCardResponse | ApiError | null;
  if (res.ok && body?.success) return { ok: true, data: body };

  const detail = body && !body.success ? body.message : `HTTP ${res.status}`;
  if (res.status === 401) return { ok: false, message: 'Bad token: COLLO_SYNC_SECRET does not match APP_SYNC_SECRET.' };
  if (res.status === 400) return { ok: false, message: `Validation error: ${detail}` };
  if (res.status === 429) return { ok: false, message: 'Rate limited by the server. Wait a minute and try again.' };
  return { ok: false, message: `Server error (${res.status}): ${detail}` };
}
