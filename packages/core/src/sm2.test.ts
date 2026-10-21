import { describe, expect, it } from 'vitest';
import { applySm2, MIN_EASE, nextEase, type SrsState } from './sm2.ts';

const fresh: SrsState = { repetitionCount: 0, intervalDays: 0, easeFactor: 2.5 };
const today = '2026-10-21';

describe('nextEase', () => {
  it('follows the SM-2 formula for each grade', () => {
    expect(nextEase(2.5, 5)).toBe(2.6);
    expect(nextEase(2.5, 4)).toBe(2.5);
    expect(nextEase(2.5, 3)).toBe(2.36);
    expect(nextEase(2.5, 0)).toBe(1.7);
  });

  it('never goes below 1.3', () => {
    expect(nextEase(1.3, 0)).toBe(MIN_EASE);
    expect(nextEase(1.35, 3)).toBe(MIN_EASE);
  });
});

describe('applySm2', () => {
  it('schedules 1 day, then 6 days, then interval x ease', () => {
    const r1 = applySm2(fresh, 4, today);
    expect(r1).toMatchObject({ repetitionCount: 1, intervalDays: 1, nextReviewDate: '2026-10-22' });
    const r2 = applySm2(r1, 4, '2026-10-22');
    expect(r2).toMatchObject({ repetitionCount: 2, intervalDays: 6, nextReviewDate: '2026-10-28' });
    const r3 = applySm2(r2, 4, '2026-10-28');
    expect(r3).toMatchObject({ repetitionCount: 3, intervalDays: 15, nextReviewDate: '2026-11-12' });
  });

  it('uses the updated ease factor for the multiplier', () => {
    const state: SrsState = { repetitionCount: 2, intervalDays: 6, easeFactor: 2.5 };
    expect(applySm2(state, 5, today).intervalDays).toBe(Math.round(6 * 2.6));
    expect(applySm2(state, 3, today).intervalDays).toBe(Math.round(6 * 2.36));
  });

  it('resets on Again but keeps the lowered ease', () => {
    const state: SrsState = { repetitionCount: 5, intervalDays: 40, easeFactor: 2.5 };
    const r = applySm2(state, 0, today);
    expect(r).toMatchObject({ repetitionCount: 0, intervalDays: 1, easeFactor: 1.7, nextReviewDate: '2026-10-22' });
  });

  it('records when the review happened', () => {
    const now = new Date('2026-10-21T09:30:00Z');
    expect(applySm2(fresh, 5, today, now).lastReviewedAt).toBe('2026-10-21T09:30:00.000Z');
  });
});
