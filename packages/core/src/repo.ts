import type { Card, NewCard } from './schema.ts';
import type { SrsUpdate } from './sm2.ts';
import type { IeltsTopic } from './topics.ts';

export interface UpsertResult {
  id: string;
  status: 'created' | 'updated';
}

export interface CardRepo {
  /** Creates the card, or updates its content if the phrase exists (case-insensitive). SRS state is kept. */
  upsert(card: NewCard, today: string): Promise<UpsertResult>;
  due(today: string, topic?: IeltsTopic): Promise<Card[]>;
  list(topic?: IeltsTopic): Promise<Card[]>;
  get(id: string): Promise<Card | null>;
  saveReview(id: string, update: SrsUpdate): Promise<void>;
}
