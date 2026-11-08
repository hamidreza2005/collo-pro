import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { setSecret } from '../auth.ts';
import { Button } from '../components/ui.tsx';
import { riseItem, shake, staggerList } from '../lib/motion.ts';

export function Unlock() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, animate] = useAnimate<HTMLDivElement>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const secret = value.trim();
    if (!secret) return;
    setBusy(true);
    setError(null);
    try {
      await api.verify(secret);
      setSecret(secret);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      if (scope.current) animate(scope.current, { x: shake.x }, shake.transition);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <motion.form
        onSubmit={submit}
        variants={staggerList(0.07, 0.05)}
        initial="initial"
        animate="animate"
        className="w-full max-w-sm"
      >
        <motion.div variants={riseItem} className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-9 rounded-lg shadow-md shadow-indigo-500/20" />
          <h1 className="text-2xl font-semibold tracking-tight">
            collo<span className="text-indigo-600 dark:text-indigo-400">-pro</span>
          </h1>
        </motion.div>
        <motion.p variants={riseItem} className="mt-3 text-sm text-stone-600 dark:text-stone-400">
          Enter your deployment's <code className="font-mono">APP_SYNC_SECRET</code>. It is saved in this browser only.
        </motion.p>
        <motion.div variants={riseItem}>
          <label className="mt-6 block text-sm font-medium" htmlFor="secret">
            Secret
          </label>
          <div ref={scope}>
            <input
              id="secret"
              type="password"
              autoComplete="current-password"
              // biome-ignore lint/a11y/noAutofocus: the only field on the screen
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              className={`mt-1.5 w-full rounded-lg border bg-white px-3 py-2 transition-[border-color,box-shadow] duration-200 focus:ring-4 focus:outline-none dark:bg-stone-900 ${
                error
                  ? 'border-rose-400 focus:ring-rose-500/15 dark:border-rose-700'
                  : 'border-stone-300 focus:border-indigo-500 focus:ring-indigo-500/15 dark:border-stone-700'
              }`}
            />
          </div>
          <AnimatePresence>
            {error && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden text-sm text-rose-600 dark:text-rose-400"
              >
                <span className="block pt-2">{error}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </motion.div>
        <motion.div variants={riseItem}>
          <Button type="submit" className="mt-4 w-full" disabled={busy || !value.trim()}>
            {busy ? 'Checking…' : 'Unlock'}
          </Button>
        </motion.div>
      </motion.form>
    </main>
  );
}
