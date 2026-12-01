import { type Card, GRADES, type Grade } from '@collo-pro/core';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.ts';
import { ClozeCard } from '../components/ClozeCard.tsx';
import { Button, DoneMark, ErrorNotice, Kbd, Loading, Notice, ProgressBar, Ticker } from '../components/ui.tsx';
import { deckCard, fadeSwap, riseItem, staggerList } from '../lib/motion.ts';
import { setToday, useToday } from '../lib/today.ts';
import { useAsync } from '../lib/useAsync.ts';
import { useCloze } from '../lib/useCloze.ts';
import { useHotkeys } from '../lib/useHotkeys.ts';

const GRADE_BUTTONS: { key: string; label: string; grade: Grade; className: string }[] = [
  { key: '1', label: 'Again', grade: GRADES.again, className: 'text-rose-700 dark:text-rose-400' },
  { key: '2', label: 'Hard', grade: GRADES.hard, className: 'text-amber-700 dark:text-amber-400' },
  { key: '3', label: 'Good', grade: GRADES.good, className: 'text-emerald-700 dark:text-emerald-400' },
  { key: '4', label: 'Easy', grade: GRADES.easy, className: 'text-sky-700 dark:text-sky-400' },
];

export function Review() {
  const [state, reload] = useAsync(() => api.due(), []);
  const [done, setDone] = useState(0);
  const today = useToday();

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;

  const queue = state.data.slice(done);
  const card = queue[0];
  if (!card) {
    return (
      <Notice
        title={done > 0 ? `All done — ${done} reviewed` : 'Nothing due today'}
        icon={done > 0 ? <DoneMark /> : undefined}
      >
        {today && !today.met && (
          <p className="mb-3 font-medium text-stone-800 dark:text-stone-200">
            {today.goal - today.cards} more word{today.goal - today.cards === 1 ? '' : 's'} for today's goal. A{' '}
            <Link className="text-indigo-600 underline dark:text-indigo-400" to="/warmup">
              warm-up
            </Link>{' '}
            counts too.
          </p>
        )}
        <p>
          Ask your AI chat about a phrase,{' '}
          <Link className="text-indigo-600 underline dark:text-indigo-400" to="/cards/new">
            add a card by hand
          </Link>
          , or practise a topic in{' '}
          <Link className="text-indigo-600 underline dark:text-indigo-400" to="/warmup">
            warm-up
          </Link>
          .
        </p>
      </Notice>
    );
  }

  return (
    <div className="min-w-0">
      <div className="mb-4 space-y-2">
        <p className="flex justify-between gap-2 text-sm text-stone-500 dark:text-stone-400">
          <span>
            <Ticker value={queue.length} /> due
            {done > 0 && (
              <>
                {' · '}
                <Ticker value={done} /> reviewed
              </>
            )}
          </span>
          {today && (
            <Link to="/progress" className={today.met ? 'text-emerald-700 dark:text-emerald-400' : 'hover:underline'}>
              {today.met ? '✓ Goal done' : `Goal ${today.cards}/${today.goal}`}
            </Link>
          )}
        </p>
        <ProgressBar value={done / state.data.length} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={card.id} variants={deckCard} initial="initial" animate="animate" exit="exit">
          <ReviewItem card={card} onGraded={() => setDone((d) => d + 1)} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function ReviewItem({ card, onGraded }: { card: Card; onGraded: () => void }) {
  const cloze = useCloze(card);
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  async function grade(g: Grade) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.review(card.id, g);
      setToday(res.today);
      onGraded();
    } catch (err) {
      setError(err as Error);
      setSaving(false);
    }
  }

  const speak = () => navigate(`/speak/${card.id}`);
  // Off while the card animates out, so a double key press can't act twice.
  const isPresent = useIsPresent();

  useHotkeys(
    cloze.revealed
      ? {
          ...Object.fromEntries(GRADE_BUTTONS.map((b) => [b.key, () => grade(b.grade)])),
          s: speak,
        }
      : { Space: cloze.reveal },
    isPresent,
  );

  return (
    <div className="space-y-5">
      <ClozeCard card={card} cloze={cloze} />
      {error && <ErrorNotice error={error} />}
      <AnimatePresence mode="wait" initial={false}>
        {!cloze.revealed ? (
          <motion.div
            key="check"
            variants={fadeSwap}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex items-center justify-between gap-3"
          >
            <p className="hidden text-sm text-stone-500 sm:block dark:text-stone-400">
              <Kbd>Enter</Kbd> in a blank or <Kbd>Space</Kbd> to check
            </p>
            <Button onClick={cloze.reveal} className="max-sm:w-full">
              {cloze.attempted ? 'Check' : 'Reveal'}
            </Button>
          </motion.div>
        ) : (
          <motion.div
            key="grade"
            initial="initial"
            animate="animate"
            exit="exit"
            variants={fadeSwap}
            className="space-y-3"
          >
            <motion.div variants={staggerList(0.045)} className="grid grid-cols-4 gap-2">
              {GRADE_BUTTONS.map((b) => (
                <motion.div key={b.key} variants={riseItem}>
                  <Button
                    variant="secondary"
                    disabled={saving}
                    onClick={() => grade(b.grade)}
                    className="w-full flex-col !gap-1 !px-1 py-3 sm:!px-4 hover:-translate-y-0.5 hover:shadow-md motion-reduce:hover:translate-y-0"
                  >
                    <span className={`font-semibold ${b.className}`}>{b.label}</span>
                    <Kbd>{b.key}</Kbd>
                  </Button>
                </motion.div>
              ))}
            </motion.div>
            <div className="flex justify-end">
              <Button variant="ghost" onClick={speak} className="max-sm:w-full">
                Practise speaking <Kbd>S</Kbd>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
