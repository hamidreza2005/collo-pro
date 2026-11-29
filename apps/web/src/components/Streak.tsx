import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { NavLink } from 'react-router';
import { SPRING_POP } from '../lib/motion.ts';
import { dismissCelebration, refreshToday, useCelebration, useToday } from '../lib/today.ts';

/** 🔥 streak in the header. Grey until today's goal is done, so you can see at a glance what's left. */
export function StreakChip() {
  const today = useToday();

  useEffect(() => {
    refreshToday();
    // Coming back to the app (maybe on a new day): fetch fresh numbers.
    const onVisible = () => document.visibilityState === 'visible' && refreshToday();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const streak = today?.streak ?? 0;
  const label = today
    ? `${streak}-day streak. Today: ${today.cards} of ${today.goal} words${today.met ? ', goal done' : ''}. Open progress.`
    : 'Progress';

  return (
    <NavLink
      to="/progress"
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        `flex items-center gap-1 rounded-full px-1.5 py-1 text-sm font-semibold tabular-nums transition-colors ${
          isActive ? 'bg-stone-200/80 dark:bg-stone-800' : 'hover:bg-stone-100 dark:hover:bg-stone-800/60'
        } ${today?.met ? 'text-orange-600 dark:text-orange-400' : 'text-stone-500 dark:text-stone-400'}`
      }
    >
      <span className={today?.met ? '' : 'grayscale'} aria-hidden="true">
        🔥
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={streak}
          initial={{ y: -10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 8, opacity: 0, transition: { duration: 0.12 } }}
          transition={SPRING_POP}
        >
          {streak}
        </motion.span>
      </AnimatePresence>
    </NavLink>
  );
}

/** Pops up when the daily goal is reached in this session. */
export function GoalToast() {
  const celebration = useCelebration();

  useEffect(() => {
    if (!celebration) return;
    const t = setTimeout(dismissCelebration, 4500);
    return () => clearTimeout(t);
  }, [celebration]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <AnimatePresence>
        {celebration && (
          <motion.button
            type="button"
            key={celebration.id}
            onClick={dismissCelebration}
            initial={{ y: 40, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={SPRING_POP}
            role="status"
            className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-stone-900 px-5 py-3 text-left text-white shadow-xl dark:bg-white dark:text-stone-900"
          >
            <motion.span
              className="text-3xl"
              aria-hidden="true"
              animate={{ scale: [1, 1.35, 1], rotate: [0, -12, 12, 0] }}
              transition={{ duration: 0.7, delay: 0.15 }}
            >
              🔥
            </motion.span>
            <span>
              <span className="block font-semibold">Daily goal done!</span>
              <span className="block text-sm opacity-80">
                {celebration.streak === 1 ? 'Day 1 of a new streak.' : `${celebration.streak}-day streak. Keep it up!`}
              </span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
