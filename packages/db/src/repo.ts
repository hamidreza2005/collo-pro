import { type Card, type CardRepo, type IeltsTopic, type NewCard, newCardId, phraseKey } from '@collo-pro/core';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { type CardRow, cards } from './schema.ts';

// Works for both drizzle-orm/d1 and drizzle-orm/libsql.
// biome-ignore lint/suspicious/noExplicitAny: the driver result type differs per platform
export type SqliteDb = BaseSQLiteDatabase<'async', any, Record<string, unknown>>;

function toCard(row: CardRow): Card {
  return { ...row, collocations: row.collocations ?? [] };
}

const now = sql`(datetime('now'))`;

/**
 * D1 allows 100 bound parameters per query and a card row uses 14, so bulk inserts go 6 rows at a time.
 * Each chunk is one query, which keeps a 50-card batch at about 11 queries.
 */
const INSERT_CHUNK = 6;

/** On a phrase clash, take the new content but keep id, review progress and created_at. */
const updateContentFromExcluded = Object.fromEntries(
  (
    [
      'phrase',
      'partOfSpeech',
      'skeleton',
      'definition',
      'collocations',
      'clozeSentence',
      'clozeHint',
      'ieltsTopic',
      'speakingPrompt',
    ] as const
  ).map((key) => [key, sql.raw(`excluded."${cards[key].name}"`)]),
);

function contentOf(card: NewCard) {
  return {
    phrase: card.phrase,
    partOfSpeech: card.partOfSpeech ?? null,
    skeleton: card.skeleton ?? null,
    definition: card.definition,
    collocations: card.collocations ?? null,
    clozeSentence: card.clozeSentence,
    clozeHint: card.clozeHint ?? null,
    ieltsTopic: card.ieltsTopic,
    speakingPrompt: card.speakingPrompt,
  };
}

export function makeDrizzleRepo(db: SqliteDb): CardRepo {
  // The phrase column is NOCASE, so this lookup ignores case.
  async function findByPhrase(phrase: string) {
    const [row] = await db.select({ id: cards.id }).from(cards).where(eq(cards.phrase, phrase)).limit(1);
    return row?.id ?? null;
  }

  return {
    async upsert(card, today) {
      const content = contentOf(card);
      const existing = await findByPhrase(card.phrase);
      if (existing) {
        await db
          .update(cards)
          .set({ ...content, updatedAt: now })
          .where(eq(cards.id, existing));
        return { id: existing, status: 'updated' };
      }
      const id = newCardId();
      await db.insert(cards).values({ id, ...content, nextReviewDate: today });
      return { id, status: 'created' };
    },

    async upsertMany(list, today) {
      if (list.length === 0) return [];
      const phrases = list.map((c) => c.phrase);
      const before = await db.select({ phrase: cards.phrase }).from(cards).where(inArray(cards.phrase, phrases));
      const existed = new Set(before.map((r) => phraseKey(r.phrase)));

      for (let i = 0; i < list.length; i += INSERT_CHUNK) {
        const rows = list
          .slice(i, i + INSERT_CHUNK)
          .map((card) => ({ id: newCardId(), ...contentOf(card), nextReviewDate: today }));
        await db
          .insert(cards)
          .values(rows)
          .onConflictDoUpdate({ target: cards.phrase, set: { ...updateContentFromExcluded, updatedAt: now } });
      }

      const after = await db
        .select({ id: cards.id, phrase: cards.phrase })
        .from(cards)
        .where(inArray(cards.phrase, phrases));
      const idByKey = new Map(after.map((r) => [phraseKey(r.phrase), r.id]));
      return list.map((card) => {
        const key = phraseKey(card.phrase);
        const id = idByKey.get(key);
        if (!id) throw new Error(`Card "${card.phrase}" was not saved`);
        return { id, status: existed.has(key) ? 'updated' : 'created' };
      });
    },

    async create(card, today) {
      const existingId = await findByPhrase(card.phrase);
      if (existingId) return { status: 'conflict', existingId };
      const id = newCardId();
      await db.insert(cards).values({ id, ...contentOf(card), nextReviewDate: today });
      return { status: 'created', id };
    },

    async update(id, card) {
      const [current] = await db.select({ id: cards.id }).from(cards).where(eq(cards.id, id)).limit(1);
      if (!current) return { status: 'not_found' };
      const existingId = await findByPhrase(card.phrase);
      if (existingId && existingId !== id) return { status: 'conflict', existingId };
      await db
        .update(cards)
        .set({ ...contentOf(card), updatedAt: now })
        .where(eq(cards.id, id));
      return { status: 'updated' };
    },

    async remove(id) {
      const deleted = await db.delete(cards).where(eq(cards.id, id)).returning({ id: cards.id });
      return deleted.length > 0;
    },

    async due(today, topic?: IeltsTopic) {
      const rows = await db
        .select()
        .from(cards)
        .where(and(lte(cards.nextReviewDate, today), topic ? eq(cards.ieltsTopic, topic) : undefined))
        .orderBy(asc(cards.nextReviewDate), asc(cards.createdAt), asc(cards.id));
      return rows.map(toCard);
    },

    async list(topic?: IeltsTopic) {
      const rows = await db
        .select()
        .from(cards)
        .where(topic ? eq(cards.ieltsTopic, topic) : undefined)
        .orderBy(asc(cards.createdAt), asc(cards.id));
      return rows.map(toCard);
    },

    async get(id) {
      const [row] = await db.select().from(cards).where(eq(cards.id, id)).limit(1);
      return row ? toCard(row) : null;
    },

    async saveReview(id, update) {
      await db.update(cards).set(update).where(eq(cards.id, id));
    },
  };
}
