import type { ActivityKind, IeltsTopic } from '@collo-pro/core';
import { sql } from 'drizzle-orm';
import { customType, index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** TEXT with NOCASE collation, so the UNIQUE index on phrase ignores case. */
const nocaseText = customType<{ data: string; driverData: string }>({
  dataType: () => 'text COLLATE NOCASE',
});

export const cards = sqliteTable(
  'cards',
  {
    id: text('id').primaryKey(),
    phrase: nocaseText('phrase').notNull().unique(),
    partOfSpeech: text('part_of_speech'),
    skeleton: text('skeleton'),
    definition: text('definition').notNull(),
    collocations: text('collocations', { mode: 'json' }).$type<string[]>(),
    clozeSentence: text('cloze_sentence').notNull(),
    clozeHint: text('cloze_hint'),
    ieltsTopic: text('ielts_topic').$type<IeltsTopic>().notNull(),
    speakingPrompt: text('speaking_prompt').notNull(),

    repetitionCount: integer('repetition_count').notNull().default(0),
    intervalDays: integer('interval_days').notNull().default(0),
    easeFactor: real('ease_factor').notNull().default(2.5),
    nextReviewDate: text('next_review_date').notNull(),
    lastReviewedAt: text('last_reviewed_at'),

    createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
    updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
  },
  (t) => [index('idx_cards_review_date').on(t.nextReviewDate), index('idx_cards_topic').on(t.ieltsTopic)],
);

export type CardRow = typeof cards.$inferSelect;

/**
 * One row per practice event: a graded review, a warm-up card or a speaking take.
 * No foreign key on purpose: deleting a card keeps the days it was practised.
 */
export const activity = sqliteTable(
  'activity',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    cardId: text('card_id').notNull(),
    kind: text('kind').$type<ActivityKind>().notNull(),
    grade: integer('grade'),
    /** The learner's local date, sent by the client. */
    day: text('day').notNull(),
    /** The daily goal at the time, so changing the goal later doesn't rewrite past days. */
    goal: integer('goal').notNull(),
    createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  },
  (t) => [index('idx_activity_day').on(t.day)],
);

/** Small JSON values by key: settings, reminder plan, VAPID keys. */
export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
});

export const pushSubscriptions = sqliteTable('push_subscriptions', {
  endpoint: text('endpoint').primaryKey(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
});
