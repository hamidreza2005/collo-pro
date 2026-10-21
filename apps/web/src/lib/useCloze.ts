import { type Card, checkAnswer, clozeGroups, parseCloze } from '@collo-pro/core';
import { useCallback, useMemo, useState } from 'react';

export interface BlankResult {
  group: number;
  typed: string;
  answer: string;
  correct: boolean;
}

/** Answer state for one card. Mount it in a component keyed by card id so it resets per card. */
export function useCloze(card: Card) {
  const segments = useMemo(() => parseCloze(card.clozeSentence), [card.clozeSentence]);
  const groups = useMemo(() => clozeGroups(segments, card.clozeHint), [segments, card.clozeHint]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [revealed, setRevealed] = useState(false);

  const setAnswer = useCallback((group: number, value: string) => {
    setAnswers((a) => ({ ...a, [group]: value }));
  }, []);

  const reveal = useCallback(() => {
    setRevealed(true);
    // Move focus off the inputs so the grade shortcuts work right away.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  const results: BlankResult[] = groups.map((g) => {
    const typed = answers[g.group] ?? '';
    return { group: g.group, typed, answer: g.answer, correct: checkAnswer(typed, g.answer) };
  });
  const attempted = results.some((r) => r.typed.trim() !== '');

  return { segments, groups, answers, setAnswer, revealed, reveal, results, attempted };
}

export type ClozeState = ReturnType<typeof useCloze>;
