import { type Card, IELTS_TOPICS, topicFromSlug, topicSlug } from '@collo-pro/core';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { ClozeCard } from '../components/ClozeCard.tsx';
import { Button, ErrorNotice, Kbd, Loading, Notice } from '../components/ui.tsx';
import { useAsync } from '../lib/useAsync.ts';
import { useCloze } from '../lib/useCloze.ts';
import { useHotkeys } from '../lib/useHotkeys.ts';

/** Topic picker. Warm-up never writes to the SRS schedule. */
export function WarmupTopics() {
  const [state, reload] = useAsync(() => api.list(), []);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;

  const counts = new Map<string, number>();
  for (const c of state.data) counts.set(c.ieltsTopic, (counts.get(c.ieltsTopic) ?? 0) + 1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Topic warm-up</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Go through every card in one topic before a mock test. Your review schedule is not changed.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {IELTS_TOPICS.map((topic) => {
          const count = counts.get(topic) ?? 0;
          return (
            <Link
              key={topic}
              to={`/warmup/${topicSlug(topic)}`}
              aria-disabled={count === 0}
              className={`rounded-xl border border-stone-200 bg-white p-4 transition-colors dark:border-stone-800 dark:bg-stone-900 ${
                count === 0 ? 'pointer-events-none opacity-50' : 'hover:border-indigo-400 dark:hover:border-indigo-600'
              }`}
            >
              <p className="font-medium">{topic}</p>
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                {count} card{count === 1 ? '' : 's'}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function WarmupSession() {
  const { slug = '' } = useParams();
  const topic = topicFromSlug(slug);
  const [state, reload] = useAsync(() => (topic ? api.list(topic) : Promise.resolve([])), [topic]);
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0);

  if (!topic) return <Notice title="Unknown topic" />;
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;

  const cards = state.data;
  const card = cards[index];
  if (!card) {
    return (
      <Notice title={cards.length ? `Warm-up done — ${cards.length} cards` : 'No cards in this topic'}>
        <div className="mt-4 flex justify-center gap-2">
          {cards.length > 0 && (
            <Button
              onClick={() => {
                setIndex(0);
                setRound((r) => r + 1);
              }}
            >
              Go again
            </Button>
          )}
          <Link
            to="/warmup"
            className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            Other topics
          </Link>
        </div>
      </Notice>
    );
  }

  return (
    <div>
      <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">
        Warm-up · {topic} · {index + 1} of {cards.length}
      </p>
      <WarmupItem key={`${round}-${card.id}`} card={card} onNext={() => setIndex((i) => i + 1)} />
    </div>
  );
}

function WarmupItem({ card, onNext }: { card: Card; onNext: () => void }) {
  const cloze = useCloze(card);
  const navigate = useNavigate();
  useHotkeys(
    cloze.revealed
      ? { Space: onNext, Enter: onNext, ArrowRight: onNext, s: () => navigate(`/speak/${card.id}`) }
      : { Space: cloze.reveal },
  );

  return (
    <div className="space-y-5">
      <ClozeCard card={card} cloze={cloze} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {cloze.revealed ? (
            <>
              <Kbd>Space</Kbd> next · <Kbd>S</Kbd> speak
            </>
          ) : (
            <>
              <Kbd>Enter</Kbd> or <Kbd>Space</Kbd> to check
            </>
          )}
        </p>
        {cloze.revealed ? (
          <Button onClick={onNext}>Next</Button>
        ) : (
          <Button onClick={cloze.reveal}>{cloze.attempted ? 'Check' : 'Reveal'}</Button>
        )}
      </div>
    </div>
  );
}
