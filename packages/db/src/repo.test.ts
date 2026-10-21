import type { NewCard } from '@collo-pro/core';
import { describe, expect, it } from 'vitest';
import { makeTestRepo } from './testing.ts';

const base: NewCard = {
  phrase: 'mean streak',
  definition: 'A tendency to be unkind.',
  clozeSentence: 'He harboured a {{c1::mean streak}}.',
  ieltsTopic: 'People & Personality',
  speakingPrompt: 'Describe someone who surprised you.',
  collocations: ['harbour a mean streak'],
};

describe('makeDrizzleRepo', () => {
  it('creates a card that is due on the day it is saved', async () => {
    const { repo } = await makeTestRepo();
    const result = await repo.upsert(base, '2026-10-21');
    expect(result.status).toBe('created');
    expect(result.id).toMatch(/^crd_[0-9a-f]{12}$/);

    const card = await repo.get(result.id);
    expect(card).toMatchObject({
      phrase: 'mean streak',
      collocations: ['harbour a mean streak'],
      partOfSpeech: null,
      repetitionCount: 0,
      easeFactor: 2.5,
      nextReviewDate: '2026-10-21',
    });
    expect(await repo.due('2026-10-20')).toHaveLength(0);
    expect(await repo.due('2026-10-21')).toHaveLength(1);
  });

  it('updates content case-insensitively and keeps SRS progress', async () => {
    const { repo } = await makeTestRepo();
    const { id } = await repo.upsert(base, '2026-10-21');
    await repo.saveReview(id, {
      repetitionCount: 2,
      intervalDays: 6,
      easeFactor: 2.6,
      nextReviewDate: '2026-10-27',
      lastReviewedAt: '2026-10-21T10:00:00.000Z',
    });

    const again = await repo.upsert({ ...base, phrase: 'Mean Streak', definition: 'Updated.' }, '2026-10-22');
    expect(again).toEqual({ id, status: 'updated' });

    const card = await repo.get(id);
    expect(card).toMatchObject({
      phrase: 'Mean Streak',
      definition: 'Updated.',
      repetitionCount: 2,
      intervalDays: 6,
      easeFactor: 2.6,
      nextReviewDate: '2026-10-27',
    });
    expect(await repo.list()).toHaveLength(1);
  });

  it('orders due cards oldest first and filters by topic', async () => {
    const { repo } = await makeTestRepo();
    const a = await repo.upsert({ ...base, phrase: 'a' }, '2026-10-20');
    const b = await repo.upsert({ ...base, phrase: 'b', ieltsTopic: 'Technology & Media' }, '2026-10-18');
    await repo.upsert({ ...base, phrase: 'c' }, '2026-10-25');

    expect((await repo.due('2026-10-21')).map((c) => c.id)).toEqual([b.id, a.id]);
    expect((await repo.due('2026-10-21', 'Technology & Media')).map((c) => c.id)).toEqual([b.id]);
    expect(await repo.list('People & Personality')).toHaveLength(2);
  });

  it('returns null for an unknown id', async () => {
    const { repo } = await makeTestRepo();
    expect(await repo.get('crd_missing')).toBeNull();
  });
});
