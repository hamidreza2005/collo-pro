import type { Card } from '@collo-pro/core';
import { clozeToPlain } from '@collo-pro/core';
import { AnimatePresence, motion } from 'motion/react';
import { expand, riseItem, SPRING_POP, shake, staggerList } from '../lib/motion.ts';
import type { ClozeState } from '../lib/useCloze.ts';

/** Longer hints are cut off inside the blank and shown in full below the sentence. */
const MAX_HINT_CH = 14;

interface Props {
  card: Card;
  cloze: ClozeState;
}

export function ClozeCard({ card, cloze }: Props) {
  const { segments, groups, answers, setAnswer, revealed, reveal, results } = cloze;
  const firstBlank = segments.findIndex((s) => s.type === 'blank');
  const longHints = revealed ? [] : groups.filter((g) => (g.hint?.length ?? 0) > MAX_HINT_CH);

  return (
    <article className="min-w-0 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
      <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          {card.ieltsTopic}
        </span>
        {card.partOfSpeech && <span>{card.partOfSpeech}</span>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          reveal();
        }}
      >
        <p className="font-serif text-2xl leading-[2.4rem] break-words sm:text-[1.7rem] sm:leading-[2.8rem]">
          {segments.map((s, i) => {
            const key = `${i}-${s.type}`;
            if (s.type === 'text') return <span key={key}>{s.text}</span>;
            const result = results.find((r) => r.group === s.group);
            if (revealed && result) {
              // Blanks resolve one after another in reading order.
              const delay = 0.06 * segments.slice(0, i).filter((x) => x.type === 'blank').length;
              const wrongTyped = !result.correct && result.typed.trim() !== '';
              return (
                <span key={key} className="inline-flex flex-wrap items-baseline gap-1.5">
                  {wrongTyped && (
                    <motion.span
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1, ...shake }}
                      className="text-rose-600 line-through decoration-2 dark:text-rose-400"
                    >
                      {result.typed}
                    </motion.span>
                  )}
                  <motion.span
                    initial={{ opacity: 0, scale: 0.7, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ ...SPRING_POP, delay: wrongTyped ? delay + 0.18 : delay }}
                    className={`inline-block ${
                      result.correct
                        ? 'rounded bg-emerald-100 px-1 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'rounded bg-amber-100 px-1 font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                    }`}
                  >
                    {s.answer}
                  </motion.span>
                </span>
              );
            }
            const hint = groups.find((g) => g.group === s.group)?.hint;
            return (
              <input
                key={key}
                // biome-ignore lint/a11y/noAutofocus: the first blank should take typing right away
                autoFocus={i === firstBlank}
                aria-label={`Blank ${s.group}${hint ? `, hint: ${hint}` : ''}`}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={answers[s.group] ?? ''}
                placeholder={hint ?? '…'}
                onChange={(e) => setAnswer(s.group, e.target.value)}
                style={{ width: `${Math.max(s.answer.length, Math.min(hint?.length ?? 0, MAX_HINT_CH), 4) + 2}ch` }}
                className="mx-0.5 max-w-full min-w-0 border-b-2 border-indigo-400 transition-[border-color,background-color] duration-200 bg-indigo-50/60 px-1.5 text-center font-sans text-xl text-indigo-900 outline-none placeholder:text-sm placeholder:text-indigo-300 focus:border-indigo-600 focus:bg-indigo-50 dark:border-indigo-500 dark:focus:bg-indigo-950/80 dark:bg-indigo-950/40 dark:text-indigo-100 dark:placeholder:text-indigo-700"
              />
            );
          })}
        </p>
        {longHints.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm break-words text-stone-500 dark:text-stone-400">
            {longHints.map((g) => (
              <li key={g.group}>
                <span className="font-medium">Hint{groups.length > 1 ? ` ${g.group}` : ''}:</span> {g.hint}
              </li>
            ))}
          </ul>
        )}
        {/* Lets Enter submit from any blank. */}
        <button type="submit" hidden />
      </form>

      <AnimatePresence initial={false}>
        {revealed && (
          <motion.div variants={expand} initial="initial" animate="animate" exit="exit" className="overflow-hidden">
            <motion.div
              variants={staggerList(0.06, 0.1)}
              initial="initial"
              animate="animate"
              className="mt-7 space-y-4 border-t border-stone-200 pt-6 dark:border-stone-800"
            >
              <motion.div variants={riseItem}>
                <h2 className="text-xl font-semibold break-words">{card.phrase}</h2>
                <p className="mt-1 break-words text-stone-700 dark:text-stone-300">{card.definition}</p>
              </motion.div>
              {card.skeleton && (
                <motion.p variants={riseItem} className="text-sm">
                  <span className="font-medium text-stone-500 dark:text-stone-400">Pattern </span>
                  <span className="font-mono break-words">{card.skeleton}</span>
                </motion.p>
              )}
              {card.collocations.length > 0 && (
                <motion.ul variants={staggerList(0.04)} className="flex flex-wrap gap-1.5">
                  {card.collocations.map((c) => (
                    <motion.li
                      key={c}
                      variants={riseItem}
                      className="rounded-md bg-stone-100 px-2 py-0.5 text-sm break-words text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    >
                      {c}
                    </motion.li>
                  ))}
                </motion.ul>
              )}
              <p className="sr-only">Full sentence: {clozeToPlain(card.clozeSentence)}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}
