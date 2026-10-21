export type ClozeSegment =
  | { type: 'text'; text: string }
  | { type: 'blank'; group: number; answer: string; hint?: string };

export interface ClozeGroup {
  group: number;
  /** The answer as it appears in the sentence. Repeated cN blanks share one answer. */
  answer: string;
  hint?: string;
}

const CLOZE_RE = /\{\{c(\d+)::(.+?)(?:::(.*?))?\}\}/g;

/**
 * Splits "a man {{c2::of}} medium build" into text and blank segments.
 * Supports {{cN::answer}} and {{cN::answer::hint}}.
 */
export function parseCloze(sentence: string): ClozeSegment[] {
  const segments: ClozeSegment[] = [];
  let last = 0;
  for (const match of sentence.matchAll(CLOZE_RE)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ type: 'text', text: sentence.slice(last, index) });
    const hint = match[3]?.trim();
    segments.push({
      type: 'blank',
      group: Number(match[1]),
      answer: (match[2] ?? '').trim(),
      ...(hint ? { hint } : {}),
    });
    last = index + match[0].length;
  }
  if (last < sentence.length) segments.push({ type: 'text', text: sentence.slice(last) });
  return segments;
}

/** One entry per cN group, ordered by group number. `fallbackHint` fills c1 when it has no inline hint. */
export function clozeGroups(segments: ClozeSegment[], fallbackHint?: string | null): ClozeGroup[] {
  const groups = new Map<number, ClozeGroup>();
  for (const s of segments) {
    if (s.type !== 'blank') continue;
    const existing = groups.get(s.group);
    if (!existing) groups.set(s.group, { group: s.group, answer: s.answer, hint: s.hint });
    else if (!existing.hint && s.hint) existing.hint = s.hint;
  }
  const c1 = groups.get(1);
  if (c1 && !c1.hint && fallbackHint) c1.hint = fallbackHint;
  return [...groups.values()].sort((a, b) => a.group - b.group);
}

/** The sentence with every blank filled in. */
export function clozeToPlain(sentence: string): string {
  return sentence.replace(CLOZE_RE, (_, _n, answer: string) => answer.trim());
}

export function hasCloze(sentence: string, group = 1): boolean {
  return parseCloze(sentence).some((s) => s.type === 'blank' && s.group === group);
}
