import type { Card, CardInput } from '@collo-pro/core';
import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, RequestError } from '../api.ts';
import { CardForm } from '../components/CardForm.tsx';
import { ErrorNotice, Loading } from '../components/ui.tsx';
import { useAsync } from '../lib/useAsync.ts';

export interface LibraryFlash {
  flash: string;
  cardId: string;
}

function conflictMessage(err: unknown): ReactNode | null {
  if (!(err instanceof RequestError)) return null;
  if (err.status === 409 && err.existingId) {
    return (
      <>
        This phrase is already in your library.{' '}
        <Link to={`/cards/${err.existingId}/edit`} className="font-medium underline">
          Edit the existing card
        </Link>{' '}
        instead.
      </>
    );
  }
  return err.message;
}

export function NewCardPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<ReactNode>(null);

  async function save(input: CardInput) {
    setError(null);
    try {
      const cardId = await api.create(input);
      navigate('/cards', { state: { flash: `Added “${input.phrase}”`, cardId } satisfies LibraryFlash });
    } catch (err) {
      setError(conflictMessage(err) ?? String(err));
    }
  }

  return (
    <div className="space-y-5">
      <Header title="Add a card" />
      <CardForm submitLabel="Add card" onSubmit={save} onCancel={() => navigate(-1)} error={error} />
    </div>
  );
}

export function EditCardPage() {
  const { id = '' } = useParams();
  const [state, reload] = useAsync(() => api.get(id), [id]);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;
  return <EditForm card={state.data} />;
}

function EditForm({ card }: { card: Card }) {
  const navigate = useNavigate();
  const [error, setError] = useState<ReactNode>(null);

  async function save(input: CardInput) {
    setError(null);
    try {
      await api.update(card.id, input);
      navigate('/cards', { state: { flash: `Saved “${input.phrase}”`, cardId: card.id } satisfies LibraryFlash });
    } catch (err) {
      const message = conflictMessage(err);
      setError(
        err instanceof RequestError && err.status === 409
          ? 'Another card already uses this phrase.'
          : (message ?? String(err)),
      );
    }
  }

  return (
    <div className="space-y-5">
      <Header title="Edit card" subtitle="Your review progress is kept." />
      <CardForm card={card} submitLabel="Save changes" onSubmit={save} onCancel={() => navigate(-1)} error={error} />
    </div>
  );
}

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <Link
        to="/cards"
        className="group text-sm text-stone-500 transition-colors hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      >
        <span className="inline-block transition-[translate] duration-200 group-hover:-translate-x-0.5">←</span> Library
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{subtitle}</p>}
    </div>
  );
}
