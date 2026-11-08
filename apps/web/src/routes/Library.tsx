import { IELTS_TOPICS, type IeltsTopic, localToday } from '@collo-pro/core';
import { motion } from 'motion/react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { ErrorNotice, Loading, Notice } from '../components/ui.tsx';
import { riseItem, staggerList } from '../lib/motion.ts';
import { useAsync } from '../lib/useAsync.ts';

export function Library() {
  const [params, setParams] = useSearchParams();
  const topicParam = params.get('topic');
  const topic = IELTS_TOPICS.find((t) => t === topicParam);
  const [state, reload] = useAsync(() => api.list(topic), [topic]);
  const today = localToday();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Library</h1>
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
      </div>

      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <ErrorNotice error={state.error} onRetry={reload} />}
      {state.status === 'ready' && state.data.length === 0 && (
        <Notice title="No cards yet">Cards saved from your AI chat show up here.</Notice>
      )}
      {state.status === 'ready' && state.data.length > 0 && (
        <motion.ul
          variants={staggerList(0.03)}
          initial="initial"
          animate="animate"
          className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900"
        >
          {state.data.map((card) => {
            const due = card.nextReviewDate <= today;
            return (
              <motion.li
                key={card.id}
                variants={riseItem}
                className="flex flex-col gap-2 px-5 py-4 transition-colors duration-150 hover:bg-stone-50 sm:flex-row sm:items-center sm:gap-6 dark:hover:bg-stone-800/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{card.phrase}</p>
                  <p className="truncate text-sm text-stone-600 dark:text-stone-400">{card.definition}</p>
                </div>
                <div className="flex shrink-0 items-center gap-4 text-sm">
                  <span className="hidden text-stone-500 md:inline dark:text-stone-400">{card.ieltsTopic}</span>
                  <span
                    className={due ? 'font-medium text-indigo-700 dark:text-indigo-300' : 'text-stone-500'}
                    title={`Interval ${card.intervalDays} d · ease ${card.easeFactor}`}
                  >
                    {due ? 'Due' : card.nextReviewDate}
                  </span>
                  <Link
                    to={`/speak/${card.id}`}
                    className="rounded-md px-2 py-1 text-indigo-700 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950"
                  >
                    Speak
                  </Link>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </div>
  );
}
