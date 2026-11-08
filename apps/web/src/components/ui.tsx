import { motion } from 'motion/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { EASE_OUT, SPRING_POP, SPRING_SOFT } from '../lib/motion.ts';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary:
    'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 hover:shadow-indigo-600/30 disabled:bg-indigo-300 disabled:shadow-none dark:disabled:bg-indigo-900',
  secondary:
    'border border-stone-300 bg-white text-stone-800 hover:border-stone-400 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:border-stone-600 dark:hover:bg-stone-800',
  ghost: 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800',
  danger: 'text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-[color,background-color,border-color,box-shadow,translate,scale] duration-150 ease-out enabled:active:scale-[0.97] disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

export function Notice({ title, icon, children }: { title: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={SPRING_SOFT}
      className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700"
    >
      {icon && <div className="mb-4 flex justify-center">{icon}</div>}
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <div className="mt-2 text-stone-600 dark:text-stone-400">{children}</div>}
    </motion.div>
  );
}

/** A check mark that draws itself, for "all done" moments. */
export function DoneMark() {
  return (
    <motion.svg
      viewBox="0 0 52 52"
      className="size-14 text-emerald-500"
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING_POP}
      aria-hidden="true"
    >
      <motion.circle
        cx="26"
        cy="26"
        r="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.6, ease: EASE_OUT }}
      />
      <motion.path
        d="M15 27 l7 7 l15 -16"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, delay: 0.45, ease: EASE_OUT }}
      />
    </motion.svg>
  );
}

export function ErrorNotice({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
    >
      <p>{error.message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </motion.div>
  );
}

/** Card-shaped skeleton. Fades in late so fast loads don't flash. */
export function Loading() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.15, duration: 0.3 }}
      role="status"
      aria-label="Loading"
      className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="h-5 w-32 animate-pulse rounded-full bg-stone-200 dark:bg-stone-800" />
      <div className="h-7 w-full animate-pulse rounded bg-stone-200 dark:bg-stone-800" />
      <div className="h-7 w-2/3 animate-pulse rounded bg-stone-200 dark:bg-stone-800" />
    </motion.div>
  );
}

/** Thin progress bar that glides to its new value. */
export function ProgressBar({ value, className = 'bg-indigo-500' }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="h-1 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
      <motion.div
        className={`h-full rounded-full ${className}`}
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={SPRING_SOFT}
      />
    </div>
  );
}

/** A number that rolls in when it changes. */
export function Ticker({ value }: { value: number | string }) {
  return (
    <motion.span
      key={value}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_POP}
      className="inline-block tabular-nums"
    >
      {value}
    </motion.span>
  );
}
