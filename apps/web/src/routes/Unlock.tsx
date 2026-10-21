import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { setSecret } from '../auth.ts';
import { Button } from '../components/ui.tsx';

export function Unlock() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">collo-pro</h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Enter your deployment's <code className="font-mono">APP_SYNC_SECRET</code>. It is saved in this browser only.
        </p>
        <label className="mt-6 block text-sm font-medium" htmlFor="secret">
          Secret
        </label>
        <input
          id="secret"
          type="password"
          autoComplete="current-password"
          // biome-ignore lint/a11y/noAutofocus: the only field on the screen
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-900"
        />
        {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <Button type="submit" className="mt-4 w-full" disabled={busy || !value.trim()}>
          {busy ? 'Checking…' : 'Unlock'}
        </Button>
      </form>
    </main>
  );
}
