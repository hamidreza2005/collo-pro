import { describe, expect, it } from 'vitest';
import { bulkResponse, describeBulk, prepareBulk } from './bulk.ts';
import { EXAMPLE_CARD, phraseKey } from './schema.ts';

const card = (phrase: string, extra: object = {}) => ({ ...EXAMPLE_CARD, phrase, ...extra });

describe('prepareBulk', () => {
  it('keeps valid items and reports invalid ones by index', () => {
    const { toSave, rejected } = prepareBulk([card('a'), { phrase: 'b' }, 'not an object', card('c')]);
    expect(toSave.map((t) => t.index)).toEqual([0, 3]);
    expect(rejected.map((r) => [r.index, r.status, r.phrase])).toEqual([
      [1, 'invalid', 'b'],
      [2, 'invalid', undefined],
    ]);
    expect(rejected[0]?.status === 'invalid' && rejected[0].error).toMatch(/definition: /);
  });

  it('lets the last copy of a repeated phrase win', () => {
    const { toSave, rejected } = prepareBulk([card('Mean Streak'), card('other'), card('mean streak')]);
    expect(toSave.map((t) => t.index)).toEqual([1, 2]);
    expect(rejected).toEqual([
      { index: 0, phrase: 'Mean Streak', status: 'duplicate', error: 'Same phrase as item 2, which was saved instead' },
    ]);
  });
});

describe('bulkResponse', () => {
  it('merges results in input order with a summary', () => {
    const prepared = prepareBulk([card('a'), { phrase: 'bad' }, card('c')]);
    const res = bulkResponse(prepared, [
      { id: 'crd_1', status: 'created' },
      { id: 'crd_3', status: 'updated' },
    ]);
    expect(res.summary).toEqual({ created: 1, updated: 1, failed: 1 });
    expect(res.results.map((r) => r.status)).toEqual(['created', 'invalid', 'updated']);
    expect(describeBulk(res)).toMatch(/^Saved 2 card\(s\): 1 created, 1 updated, 1 not saved\.\n#0 "a": created/);
  });
});

describe('phraseKey', () => {
  it('folds ASCII case only, like SQLite NOCASE', () => {
    expect(phraseKey(' Take The PLUNGE ')).toBe('take the plunge');
    expect(phraseKey('ÉCOLE')).toBe('École');
  });
});
