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

  it('create reports an existing phrase instead of overwriting it', async () => {
    const { repo } = await makeTestRepo();
    const first = await repo.create(base, '2026-10-21');
    expect(first.status).toBe('created');
    const again = await repo.create({ ...base, phrase: 'MEAN STREAK', definition: 'Other.' }, '2026-10-21');
    expect(again).toEqual({ status: 'conflict', existingId: first.status === 'created' ? first.id : '' });
    expect((await repo.list())[0]?.definition).toBe(base.definition);
  });

  it('update edits content by id, keeps SRS state and guards phrase clashes', async () => {
    const { repo } = await makeTestRepo();
    const a = await repo.upsert(base, '2026-10-21');
    const b = await repo.upsert({ ...base, phrase: 'digital divide' }, '2026-10-21');
    await repo.saveReview(a.id, {
      repetitionCount: 3,
      intervalDays: 15,
      easeFactor: 2.5,
      nextReviewDate: '2026-11-05',
      lastReviewedAt: '2026-10-21T10:00:00.000Z',
    });

    expect(await repo.update(a.id, { ...base, phrase: 'a mean streak', ieltsTopic: 'Miscellaneous' })).toEqual({
      status: 'updated',
    });
    expect(await repo.get(a.id)).toMatchObject({
      phrase: 'a mean streak',
      ieltsTopic: 'Miscellaneous',
      repetitionCount: 3,
      nextReviewDate: '2026-11-05',
    });
    expect(await repo.update(a.id, { ...base, phrase: 'Digital Divide' })).toEqual({
      status: 'conflict',
      existingId: b.id,
    });
    expect(await repo.update('crd_missing', base)).toEqual({ status: 'not_found' });
  });

  it('remove deletes a card once', async () => {
    const { repo } = await makeTestRepo();
    const { id } = await repo.upsert(base, '2026-10-21');
    expect(await repo.remove(id)).toBe(true);
    expect(await repo.remove(id)).toBe(false);
    expect(await repo.get(id)).toBeNull();
  });

  it('upsertMany creates and updates in input order, keeping SRS state', async () => {
    const { repo } = await makeTestRepo();
    const existing = await repo.upsert(base, '2026-10-01');
    await repo.saveReview(existing.id, {
      repetitionCount: 2,
      intervalDays: 6,
      easeFactor: 2.6,
      nextReviewDate: '2026-10-30',
      lastReviewedAt: '2026-10-24T10:00:00.000Z',
    });

    const many = Array.from({ length: 20 }, (_, i) => ({ ...base, phrase: `phrase ${i}` }));
    const input = [
      ...many.slice(0, 10),
      { ...base, phrase: 'MEAN STREAK', definition: 'Bulk edit.' },
      ...many.slice(10),
    ];
    const results = await repo.upsertMany(input, '2026-10-21');

    expect(results).toHaveLength(21);
    expect(results.filter((r) => r.status === 'created')).toHaveLength(20);
    expect(results[10]).toEqual({ id: existing.id, status: 'updated' });
    expect(await repo.get(existing.id)).toMatchObject({
      phrase: 'MEAN STREAK',
      definition: 'Bulk edit.',
      repetitionCount: 2,
      nextReviewDate: '2026-10-30',
    });
    const created = await repo.get(results[0]?.id ?? '');
    expect(created).toMatchObject({ phrase: 'phrase 0', nextReviewDate: '2026-10-21', repetitionCount: 0 });
    expect(await repo.list()).toHaveLength(21);
    expect(await repo.upsertMany([], '2026-10-21')).toEqual([]);
  });
});
