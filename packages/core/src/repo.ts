import type { DayActivity, NewActivity } from './progress.ts';
import type { Card, NewCard } from './schema.ts';
import type { SrsUpdate } from './sm2.ts';
import type { IeltsTopic } from './topics.ts';

export interface UpsertResult {
  id: string;
  status: 'created' | 'updated';
}

export type CreateResult = { status: 'created'; id: string } | { status: 'conflict'; existingId: string };

export type UpdateResult = { status: 'updated' } | { status: 'not_found' } | { status: 'conflict'; existingId: string };

export interface CardRepo {
  /** Creates the card, or updates its content if the phrase exists (case-insensitive). SRS state is kept. */
  upsert(card: NewCard, today: string): Promise<UpsertResult>;
  /**
   * upsert for many cards in a few queries. Phrases must be unique (see prepareBulk).
   * Results are in input order.
   */
  upsertMany(cards: NewCard[], today: string): Promise<UpsertResult[]>;
  /** Creates the card, or reports the existing card with the same phrase. */
  create(card: NewCard, today: string): Promise<CreateResult>;
  /** Replaces a card's content by id. SRS state is kept. Fails if another card already has the new phrase. */
  update(id: string, card: NewCard): Promise<UpdateResult>;
  /** Returns false when there was no such card. */
  remove(id: string): Promise<boolean>;
  due(today: string, topic?: IeltsTopic): Promise<Card[]>;
  list(topic?: IeltsTopic): Promise<Card[]>;
  get(id: string): Promise<Card | null>;
  saveReview(id: string, update: SrsUpdate): Promise<void>;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Practice history, settings and push subscriptions. One learner per deployment, so no user ids. */
export interface ProgressRepo {
  logActivity(activity: NewActivity): Promise<void>;
  /** Every day with practice, any order. */
  activityByDay(): Promise<DayActivity[]>;
  /** Cards for one day, without loading the whole history. */
  cardsOnDay(day: string): Promise<number>;
  totalCards(): Promise<number>;
  /** Small JSON values by key: settings, reminder plan, VAPID keys. */
  getValue<T>(key: string): Promise<T | null>;
  setValue(key: string, value: unknown): Promise<void>;
  listSubscriptions(): Promise<PushSubscriptionRecord[]>;
  addSubscription(sub: PushSubscriptionRecord): Promise<void>;
  removeSubscription(endpoint: string): Promise<void>;
}
