import type { TodayProgress } from '@collo-pro/core';
import { useSyncExternalStore } from 'react';
import { api } from '../api.ts';

/** Today's goal and streak, shared by the header chip, the review page and the progress page. */
let today: TodayProgress | null = null;
/** Set when the daily goal was just reached in this tab; the celebration toast reads and clears it. */
let celebration: { id: number; streak: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export function setToday(next: TodayProgress) {
  const prev = today;
  today = next;
  if (prev && prev.day === next.day && !prev.met && next.met) {
    celebration = { id: Date.now(), streak: next.streak };
  }
  emit();
}

export function dismissCelebration() {
  celebration = null;
  emit();
}

let inflight: Promise<void> | null = null;
export function refreshToday() {
  inflight ??= api
    .progress()
    .then((r) => setToday(r.today))
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Counts a warm-up card or a speaking take. Never throws: practice shouldn't stop over a lost log. */
export function logPractice(cardId: string, kind: 'warmup' | 'speak') {
  api.activity(cardId, kind).then(setToday, () => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToday() {
  return useSyncExternalStore(subscribe, () => today);
}

export function useCelebration() {
  return useSyncExternalStore(subscribe, () => celebration);
}
