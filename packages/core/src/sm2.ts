import { addDays } from './dates.ts';

export const GRADES = { again: 0, hard: 3, good: 4, easy: 5 } as const;
export type Grade = (typeof GRADES)[keyof typeof GRADES];

export interface SrsState {
  repetitionCount: number;
  intervalDays: number;
  easeFactor: number;
}

export interface SrsUpdate extends SrsState {
  nextReviewDate: string;
  lastReviewedAt: string;
}

export const MIN_EASE = 1.3;

export function nextEase(ease: number, grade: Grade): number {
  const d = 5 - grade;
  const updated = ease + 0.1 - d * (0.08 + 0.02 * d);
  return Math.max(MIN_EASE, Math.round(updated * 1000) / 1000);
}

/**
 * SM-2. A grade below 3 resets the card to a 1-day interval. Otherwise the
 * first success is 1 day, the second is 6, and later ones multiply the
 * previous interval by the new ease factor.
 */
export function applySm2(state: SrsState, grade: Grade, today: string, now = new Date()): SrsUpdate {
  const easeFactor = nextEase(state.easeFactor, grade);
  let repetitionCount: number;
  let intervalDays: number;
  if (grade < 3) {
    repetitionCount = 0;
    intervalDays = 1;
  } else {
    repetitionCount = state.repetitionCount + 1;
    if (repetitionCount === 1) intervalDays = 1;
    else if (repetitionCount === 2) intervalDays = 6;
    else intervalDays = Math.max(1, Math.round(state.intervalDays * easeFactor));
  }
  return {
    repetitionCount,
    intervalDays,
    easeFactor,
    nextReviewDate: addDays(today, intervalDays),
    lastReviewedAt: now.toISOString(),
  };
}
