import { describe, expect, it } from 'vitest';
import { addDays, isValidDate } from './dates.ts';
import { CardInputSchema, ReviewInputSchema } from './schema.ts';
import { topicFromSlug, topicSlug } from './topics.ts';

const valid = {
  phrase: 'mean streak',
  definition: 'A tendency to be unkind or cruel.',
  clozeSentence: 'Beneath his charm, he harboured a {{c1::mean streak}}.',
  ieltsTopic: 'People & Personality',
  speakingPrompt: 'Describe a person whose behaviour surprised you.',
};

describe('CardInputSchema', () => {
  it('accepts a minimal card and trims strings', () => {
    const card = CardInputSchema.parse({ ...valid, phrase: '  mean streak ', skeleton: '  ' });
    expect(card.phrase).toBe('mean streak');
    expect(card.skeleton).toBeUndefined();
  });

  it('requires a c1 blank', () => {
    const r = CardInputSchema.safeParse({ ...valid, clozeSentence: 'He has a {{c2::mean streak}}.' });
    expect(r.success).toBe(false);
  });

  it('rejects unknown topics and bad dates', () => {
    expect(CardInputSchema.safeParse({ ...valid, ieltsTopic: 'Sports' }).success).toBe(false);
    expect(CardInputSchema.safeParse({ ...valid, today: '2026-02-30' }).success).toBe(false);
  });
});

describe('ReviewInputSchema', () => {
  it('only accepts the four grades', () => {
    expect(ReviewInputSchema.safeParse({ grade: 4, today: '2026-10-21' }).success).toBe(true);
    expect(ReviewInputSchema.safeParse({ grade: 2, today: '2026-10-21' }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('round-trips topic slugs', () => {
    expect(topicSlug('Work, Business & Leadership')).toBe('work-business-leadership');
    expect(topicFromSlug('environment-global-issues')).toBe('Environment & Global Issues');
    expect(topicFromSlug('miscellaneous')).toBe('Miscellaneous');
  });

  it('handles dates across month and leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(isValidDate('2026-13-01')).toBe(false);
  });
});
