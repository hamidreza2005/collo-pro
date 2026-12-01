import type { ProgressRepo } from '@collo-pro/core';
import { countDistinct, eq, sql } from 'drizzle-orm';
import type { SqliteDb } from './repo.ts';
import { activity, kv, pushSubscriptions } from './schema.ts';

export function makeProgressRepo(db: SqliteDb): ProgressRepo {
  return {
    async logActivity(a) {
      await db
        .insert(activity)
        .values({ cardId: a.cardId, kind: a.kind, grade: a.grade ?? null, day: a.day, goal: a.goal });
    },

    async activityByDay() {
      // MIN(goal): if the goal was lowered partway through a day, the lower one counts.
      return db
        .select({ day: activity.day, cards: countDistinct(activity.cardId), goal: sql<number>`min(${activity.goal})` })
        .from(activity)
        .groupBy(activity.day);
    },

    async cardsOnDay(day) {
      const [row] = await db
        .select({ cards: countDistinct(activity.cardId) })
        .from(activity)
        .where(eq(activity.day, day));
      return row?.cards ?? 0;
    },

    async totalCards() {
      const [row] = await db.select({ cards: countDistinct(activity.cardId) }).from(activity);
      return row?.cards ?? 0;
    },

    async getValue<T>(key: string) {
      const [row] = await db.select({ value: kv.value }).from(kv).where(eq(kv.key, key)).limit(1);
      return row ? (row.value as T) : null;
    },

    async setValue(key, value) {
      await db
        .insert(kv)
        .values({ key, value })
        .onConflictDoUpdate({ target: kv.key, set: { value, updatedAt: sql`(datetime('now'))` } });
    },

    async listSubscriptions() {
      return db
        .select({
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
        })
        .from(pushSubscriptions);
    },

    async addSubscription(sub) {
      await db
        .insert(pushSubscriptions)
        .values(sub)
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: sub.p256dh, auth: sub.auth } });
    },

    async removeSubscription(endpoint) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    },
  };
}
