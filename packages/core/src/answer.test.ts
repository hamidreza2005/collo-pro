import { describe, expect, it } from 'vitest';
import { checkAnswer, normalizeAnswer } from './answer.ts';

describe('normalizeAnswer', () => {
  it('ignores case, extra spaces and curly apostrophes', () => {
    expect(normalizeAnswer('  Couldn’t   CARE less ')).toBe("couldn't care less");
  });
});

describe('checkAnswer', () => {
  it('matches equivalent answers', () => {
    expect(checkAnswer('Mean  Streak', 'mean streak')).toBe(true);
    expect(checkAnswer("people's", 'people’s')).toBe(true);
  });

  it('rejects different words', () => {
    expect(checkAnswer('mean stroke', 'mean streak')).toBe(false);
  });
});
