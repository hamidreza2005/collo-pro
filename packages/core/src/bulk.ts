import type { UpsertResult } from './repo.ts';
import { type BulkItemResult, type BulkSaveResponse, CardUpdateSchema, type NewCard, phraseKey } from './schema.ts';

export interface PreparedBulk {
  /** Valid, de-duplicated cards to save, in input order. */
  toSave: { index: number; card: NewCard }[];
  /** Results for items that won't be saved (invalid, or repeated later in the batch). */
  rejected: BulkItemResult[];
}

/**
 * Validates each item on its own, so one bad item doesn't block the rest.
 * If a phrase appears twice (any letter case), the later item wins and the earlier one is reported as a duplicate.
 */
export function prepareBulk(items: unknown[]): PreparedBulk {
  const rejected: BulkItemResult[] = [];
  const valid: { index: number; card: NewCard }[] = [];
  for (const [index, item] of items.entries()) {
    const parsed = CardUpdateSchema.safeParse(item);
    if (parsed.success) {
      valid.push({ index, card: parsed.data });
      continue;
    }
    const phrase =
      item && typeof item === 'object' && typeof (item as { phrase?: unknown }).phrase === 'string'
        ? (item as { phrase: string }).phrase
        : undefined;
    rejected.push({
      index,
      ...(phrase ? { phrase } : {}),
      status: 'invalid',
      error: parsed.error.issues.map((i) => `${i.path.join('.') || 'card'}: ${i.message}`).join('; '),
    });
  }

  const lastIndexByKey = new Map<string, number>();
  for (const { index, card } of valid) lastIndexByKey.set(phraseKey(card.phrase), index);
  const toSave = valid.filter(({ index, card }) => {
    const last = lastIndexByKey.get(phraseKey(card.phrase));
    if (last === index) return true;
    rejected.push({
      index,
      phrase: card.phrase,
      status: 'duplicate',
      error: `Same phrase as item ${last}, which was saved instead`,
    });
    return false;
  });
  return { toSave, rejected };
}

/** Merges saved and rejected items into one response, ordered by input index. */
export function bulkResponse(prepared: PreparedBulk, saved: UpsertResult[]): BulkSaveResponse {
  const results: BulkItemResult[] = [
    ...prepared.rejected,
    ...prepared.toSave.map(({ index, card }, i) => {
      const r = saved[i];
      if (!r) throw new Error(`Missing save result for item ${index}`);
      return { index, phrase: card.phrase, status: r.status, cardId: r.id };
    }),
  ].sort((a, b) => a.index - b.index);
  return {
    success: true,
    summary: {
      created: results.filter((r) => r.status === 'created').length,
      updated: results.filter((r) => r.status === 'updated').length,
      failed: results.filter((r) => r.status === 'invalid' || r.status === 'duplicate').length,
    },
    results,
  };
}

/** One line per item, for a chatbot to read back to the user. */
export function describeBulk(res: BulkSaveResponse): string {
  const { created, updated, failed } = res.summary;
  const head = `Saved ${created + updated} card(s): ${created} created, ${updated} updated${failed ? `, ${failed} not saved` : ''}.`;
  const lines = res.results.map((r) => {
    const label = `#${r.index}${r.phrase ? ` "${r.phrase}"` : ''}`;
    if (r.status === 'invalid' || r.status === 'duplicate') return `${label}: NOT SAVED (${r.status}) - ${r.error}`;
    return `${label}: ${r.status} (${r.cardId})`;
  });
  return [head, ...lines].join('\n');
}
