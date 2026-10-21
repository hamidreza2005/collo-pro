import { type Card, type CardRepo, type IeltsTopic, newCardId } from '@collo-pro/core';
import { and, asc, eq, lte, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { type CardRow, cards } from './schema.ts';

// Works for both drizzle-orm/d1 and drizzle-orm/libsql.
// biome-ignore lint/suspicious/noExplicitAny: the driver result type differs per platform
export type SqliteDb = BaseSQLiteDatabase<'async', any, Record<string, unknown>>;

function toCard(row: CardRow): Card {
  return { ...row, collocations: row.collocations ?? [] };
}

const now = sql`(datetime('now'))`;

export function makeDrizzleRepo(db: SqliteDb): CardRepo {
  return {
    async upsert(card, today) {
      const content = {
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
      // The phrase column is NOCASE, so this lookup ignores case.
      const [existing] = await db.select({ id: cards.id }).from(cards).where(eq(cards.phrase, card.phrase)).limit(1);
      if (existing) {
        await db
          .update(cards)
          .set({ ...content, updatedAt: now })
          .where(eq(cards.id, existing.id));
        return { id: existing.id, status: 'updated' };
      }
      const id = newCardId();
      await db.insert(cards).values({ id, ...content, nextReviewDate: today });
      return { id, status: 'created' };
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
