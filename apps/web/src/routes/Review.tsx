import { type Card, GRADES, type Grade } from '@collo-pro/core';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.ts';
import { ClozeCard } from '../components/ClozeCard.tsx';
import { Button, ErrorNotice, Kbd, Loading, Notice } from '../components/ui.tsx';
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

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;

  const queue = state.data.slice(done);
  const card = queue[0];
  if (!card) {
    return (
      <Notice title={done > 0 ? `All done — ${done} reviewed` : 'Nothing due today'}>
        <p>
          Ask your AI chat about a phrase to add cards, or practise a topic in{' '}
          <Link className="text-indigo-600 underline dark:text-indigo-400" to="/warmup">
            warm-up
          </Link>
          .
        </p>
      </Notice>
    );
  }

  return (
    <div>
      <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">
        {queue.length} due{done > 0 && ` · ${done} reviewed`}
      </p>
      <ReviewItem key={card.id} card={card} onGraded={() => setDone((d) => d + 1)} />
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
      await api.review(card.id, g);
      onGraded();
    } catch (err) {
      setError(err as Error);
      setSaving(false);
    }
  }

  const speak = () => navigate(`/speak/${card.id}`);

  useHotkeys(
    cloze.revealed
      ? {
          ...Object.fromEntries(GRADE_BUTTONS.map((b) => [b.key, () => grade(b.grade)])),
          s: speak,
        }
      : { Space: cloze.reveal },
  );

  return (
    <div className="space-y-5">
      <ClozeCard card={card} cloze={cloze} />
      {error && <ErrorNotice error={error} />}
      {!cloze.revealed ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-stone-500 dark:text-stone-400">
            <Kbd>Enter</Kbd> in a blank or <Kbd>Space</Kbd> to check
          </p>
          <Button onClick={cloze.reveal}>{cloze.attempted ? 'Check' : 'Reveal'}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {GRADE_BUTTONS.map((b) => (
              <Button
                key={b.key}
                variant="secondary"
                disabled={saving}
                onClick={() => grade(b.grade)}
                className="flex-col !gap-1 py-3"
              >
                <span className={`font-semibold ${b.className}`}>{b.label}</span>
                <Kbd>{b.key}</Kbd>
              </Button>
            ))}
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" onClick={speak}>
              Practise speaking <Kbd>S</Kbd>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
