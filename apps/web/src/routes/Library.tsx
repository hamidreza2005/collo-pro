import { type Card, IELTS_TOPICS, type IeltsTopic, localToday } from '@collo-pro/core';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { Button, ErrorNotice, Kbd, Loading, Notice } from '../components/ui.tsx';
import { riseItem, SPRING, staggerList } from '../lib/motion.ts';
import { deleteRecordingsForCard } from '../lib/recordings.ts';
import { useAsync } from '../lib/useAsync.ts';
import { useHotkeys } from '../lib/useHotkeys.ts';
import type { LibraryFlash } from './CardEditor.tsx';

const PAGE_SIZE = 20;

export function Library() {
  const [params, setParams] = useSearchParams();
  const topicParam = params.get('topic');
  const topic = IELTS_TOPICS.find((t) => t === topicParam);
  const requestedPage = Number.parseInt(params.get('page') ?? '', 10);
  const [state, reload] = useAsync(() => api.list(topic), [topic]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const navigate = useNavigate();
  const location = useLocation();
  const [flash, setFlash] = useState(() => location.state as LibraryFlash | null);
  const today = localToday();

  useHotkeys({ n: () => navigate('/cards/new') });

  // Show the "Added/Saved" note once, then drop it from history so a refresh doesn't repeat it.
  useEffect(() => {
    if (!flash) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    const t = window.setTimeout(() => setFlash(null), 3500);
    return () => window.clearTimeout(t);
  }, [flash, navigate, location.pathname, location.search]);

  async function remove(card: Card) {
    await api.remove(card.id);
    deleteRecordingsForCard(card.id).catch(() => {});
    setRemoved((r) => new Set(r).add(card.id));
  }

  const allCards = state.status === 'ready' ? state.data.filter((c) => !removed.has(c.id)) : [];
  const pageCount = Math.max(1, Math.ceil(allCards.length / PAGE_SIZE));
  // Clamp so a stale ?page=9 or deleting the last row of the last page still lands somewhere valid.
  const page = Math.min(Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1), pageCount);
  const cards = allCards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function goToPage(next: number) {
    const q: Record<string, string> = {};
    if (topic) q.topic = topic;
    if (next > 1) q.page = String(next);
    setParams(q);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Library</h1>
        <select
          aria-label="Filter by topic"
          value={topic ?? ''}
          onChange={(e) => setParams(e.target.value ? { topic: e.target.value } : {})}
          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-900"
        >
          <option value="">All topics</option>
          {IELTS_TOPICS.map((t: IeltsTopic) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <Link
          to="/cards/new"
          title="Add a card (N)"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 transition-[background-color,scale] duration-150 hover:bg-indigo-700 active:scale-[0.97]"
        >
          <span aria-hidden="true" className="text-base leading-none">
            +
          </span>{' '}
          Add card
        </Link>
      </div>

      <AnimatePresence>
        {flash && (
          <motion.p
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SPRING}
            role="status"
            className="overflow-hidden"
          >
            <span className="block rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
              ✓ {flash.flash}
            </span>
          </motion.p>
        )}
      </AnimatePresence>

      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <ErrorNotice error={state.error} onRetry={reload} />}
      {state.status === 'ready' && allCards.length === 0 && (
        <Notice title={topic ? `No cards in ${topic}` : 'No cards yet'}>
          <p>
            Save phrases from your AI chat, or{' '}
            <Link to="/cards/new" className="text-indigo-600 underline dark:text-indigo-400">
              add one by hand
            </Link>{' '}
            (<Kbd>N</Kbd>).
          </p>
        </Notice>
      )}
      {cards.length > 0 && (
        <motion.ul
          key={`${topic ?? 'all'}-${page}`}
          variants={staggerList(0.03)}
          initial="initial"
          animate="animate"
          className="overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"
        >
          <AnimatePresence>
            {cards.map((card) => (
              <Row
                key={card.id}
                card={card}
                due={card.nextReviewDate <= today}
                highlight={flash?.cardId === card.id}
                onDelete={() => remove(card)}
              />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
      {pageCount > 1 && <Pagination page={page} pageCount={pageCount} total={allCards.length} onChange={goToPage} />}
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  total,
  onChange,
}: {
  page: number;
  pageCount: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
      <p className="text-sm text-stone-500 dark:text-stone-400">
        {first}–{last} of {total}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <span className="text-sm text-stone-600 tabular-nums dark:text-stone-400">
          {page} / {pageCount}
        </span>
        <Button variant="secondary" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

function Row({
  card,
  due,
  highlight,
  onDelete,
}: {
  card: Card;
  due: boolean;
  highlight: boolean;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The confirm button resets itself if the user walks away.
  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => setConfirming(false), 5000);
    return () => window.clearTimeout(t);
  }, [confirming]);

  async function del() {
    if (!confirming) return setConfirming(true);
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      setConfirming(false);
    }
  }

  const action =
    'rounded-md px-2 py-1 transition-colors text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950';

  return (
    <motion.li
      layout
      variants={riseItem}
      exit={{ opacity: 0, x: 40, height: 0, transition: { duration: 0.22 } }}
      className="border-b border-stone-200 last:border-b-0 dark:border-stone-800"
    >
      <div
        className={`flex flex-col gap-2 px-5 py-4 transition-colors duration-700 sm:flex-row sm:items-center sm:gap-4 ${
          highlight ? 'bg-indigo-50 dark:bg-indigo-950/50' : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="font-medium">{card.phrase}</p>
          <p className="truncate text-sm text-stone-600 dark:text-stone-400">{card.definition}</p>
          {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1 text-sm">
          <span className="mr-2 hidden text-stone-500 md:inline dark:text-stone-400">{card.ieltsTopic}</span>
          <span
            className={`mr-2 ${due ? 'font-medium text-indigo-700 dark:text-indigo-300' : 'text-stone-500'}`}
            title={`Interval ${card.intervalDays} d · ease ${card.easeFactor}`}
          >
            {due ? 'Due' : card.nextReviewDate}
          </span>
          <Link to={`/speak/${card.id}`} className={action}>
            Speak
          </Link>
          <Link to={`/cards/${card.id}/edit`} className={action}>
            Edit
          </Link>
          <Button
            variant="danger"
            onClick={del}
            disabled={busy}
            aria-label={confirming ? `Confirm deleting ${card.phrase}` : `Delete ${card.phrase}`}
            className={`!px-2 !py-1 !text-sm !font-normal ${confirming ? '!bg-rose-600 !text-white hover:!bg-rose-700' : ''}`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={confirming ? 'confirm' : 'delete'}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12 }}
              >
                {busy ? 'Deleting…' : confirming ? 'Sure?' : 'Delete'}
              </motion.span>
            </AnimatePresence>
          </Button>
        </div>
      </div>
    </motion.li>
  );
}
