import {
  type Card,
  type CardInput,
  CardUpdateSchema,
  IELTS_TOPICS,
  type IeltsTopic,
  parseCloze,
} from '@collo-pro/core';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { riseItem, staggerList } from '../lib/motion.ts';
import { Button, Kbd } from './ui.tsx';

interface Values {
  phrase: string;
  ieltsTopic: IeltsTopic;
  definition: string;
  clozeSentence: string;
  speakingPrompt: string;
  partOfSpeech: string;
  skeleton: string;
  clozeHint: string;
  collocations: string;
}

function toValues(card?: Card): Values {
  return {
    phrase: card?.phrase ?? '',
    ieltsTopic: card?.ieltsTopic ?? 'Miscellaneous',
    definition: card?.definition ?? '',
    clozeSentence: card?.clozeSentence ?? '',
    speakingPrompt: card?.speakingPrompt ?? '',
    partOfSpeech: card?.partOfSpeech ?? '',
    skeleton: card?.skeleton ?? '',
    clozeHint: card?.clozeHint ?? '',
    collocations: card?.collocations.join('\n') ?? '',
  };
}

function toInput(v: Values): CardInput {
  return {
    ...v,
    collocations: v.collocations
      .split(/\n|,/)
      .map((c) => c.trim())
      .filter(Boolean),
  };
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Lowest cN number not used in the sentence yet. */
function nextGroup(sentence: string) {
  const used = new Set(parseCloze(sentence).flatMap((s) => (s.type === 'blank' ? [s.group] : [])));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

interface Props {
  card?: Card;
  submitLabel: string;
  onSubmit: (input: CardInput) => Promise<void>;
  onCancel: () => void;
  /** Shown above the buttons, e.g. a "phrase already exists" message. */
  error?: ReactNode;
}

export function CardForm({ card, submitLabel, onSubmit, onCancel, error }: Props) {
  const [values, setValues] = useState(() => toValues(card));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const sentenceRef = useRef<HTMLTextAreaElement>(null);

  const parsed = useMemo(() => CardUpdateSchema.safeParse(toInput(values)), [values]);
  const errors = useMemo(() => {
    const map: Partial<Record<keyof Values, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Values;
        map[key] ??= issue.message;
      }
    }
    return map;
  }, [parsed]);

  const set = (key: keyof Values) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  /** Wraps the selected text (or the first match of the phrase) in the next free {{cN::…}}. */
  function makeBlank() {
    const el = sentenceRef.current;
    const text = values.clozeSentence;
    let start = el?.selectionStart ?? 0;
    let end = el?.selectionEnd ?? 0;
    if (start === end && values.phrase.trim()) {
      const match = new RegExp(escapeRegExp(values.phrase.trim()), 'i').exec(text);
      if (!match) return;
      start = match.index;
      end = match.index + match[0].length;
    }
    if (start === end) return;
    const wrapped = `{{c${nextGroup(text)}::${text.slice(start, end)}}}`;
    const next = text.slice(0, start) + wrapped + text.slice(end);
    set('clozeSentence')(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + wrapped.length, start + wrapped.length);
    });
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setSubmitted(true);
    if (!parsed.success || busy) return;
    setBusy(true);
    try {
      await onSubmit(toInput(values));
    } finally {
      setBusy(false);
    }
  }

  const show = (key: keyof Values) => (submitted ? errors[key] : undefined);
  const phraseInSentence =
    values.phrase.trim() !== '' && values.clozeSentence.toLowerCase().includes(values.phrase.trim().toLowerCase());

  return (
    <motion.form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
      }}
      variants={staggerList(0.04)}
      initial="initial"
      animate="animate"
      noValidate
      className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="grid gap-5 sm:grid-cols-[1fr_14rem]">
        <Field label="Phrase" required error={show('phrase')}>
          {(id) => (
            <input
              id={id}
              // biome-ignore lint/a11y/noAutofocus: first field of the form
              autoFocus={!card}
              value={values.phrase}
              onChange={(e) => set('phrase')(e.target.value)}
              placeholder="e.g. take the plunge"
              className={inputClass(show('phrase'))}
            />
          )}
        </Field>
        <Field label="Topic" required>
          {(id) => (
            <select
              id={id}
              value={values.ieltsTopic}
              onChange={(e) => set('ieltsTopic')(e.target.value)}
              className={inputClass()}
            >
              {IELTS_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <Field label="Definition" required error={show('definition')}>
        {(id) => (
          <textarea
            id={id}
            rows={2}
            value={values.definition}
            onChange={(e) => set('definition')(e.target.value)}
            className={inputClass(show('definition'))}
          />
        )}
      </Field>

      <Field
        label="Example sentence"
        required
        error={show('clozeSentence')}
        hint={
          <>
            Select words and press <b>Make blank</b>. Blanks look like{' '}
            <code className="font-mono">{'{{c1::phrase}}'}</code>; add <code className="font-mono">{'{{c2::of}}'}</code>{' '}
            for a second blank.
          </>
        }
        action={
          <Button
            variant="secondary"
            className="!px-2.5 !py-1 text-xs"
            onMouseDown={(e) => e.preventDefault()} // keep the textarea selection
            onClick={makeBlank}
            disabled={!values.clozeSentence.trim()}
            title={
              phraseInSentence ? 'Wraps the selection, or the phrase if nothing is selected' : 'Wraps the selection'
            }
          >
            Make blank
          </Button>
        }
      >
        {(id) => (
          <textarea
            id={id}
            ref={sentenceRef}
            rows={3}
            value={values.clozeSentence}
            onChange={(e) => set('clozeSentence')(e.target.value)}
            placeholder="After years of deliberation, she finally decided to {{c1::take the plunge}}."
            className={`${inputClass(show('clozeSentence'))} font-serif text-base`}
          />
        )}
      </Field>
      <ClozePreview sentence={values.clozeSentence} />

      <Field label="Speaking prompt" required error={show('speakingPrompt')}>
        {(id) => (
          <input
            id={id}
            value={values.speakingPrompt}
            onChange={(e) => set('speakingPrompt')(e.target.value)}
            placeholder="Describe a time you made a big decision."
            className={inputClass(show('speakingPrompt'))}
          />
        )}
      </Field>

      <details className="group" open={Boolean(card?.partOfSpeech || card?.skeleton || card?.collocations.length)}>
        <summary className="cursor-pointer list-none text-sm font-medium text-stone-600 select-none dark:text-stone-300">
          <span className="mr-1 inline-block transition-transform duration-200 group-open:rotate-90">›</span> More
          details (optional)
        </summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <Field label="Part of speech">
            {(id) => (
              <input
                id={id}
                value={values.partOfSpeech}
                onChange={(e) => set('partOfSpeech')(e.target.value)}
                placeholder="idiom, compound noun…"
                className={inputClass()}
              />
            )}
          </Field>
          <Field label="Blank hint">
            {(id) => (
              <input
                id={id}
                value={values.clozeHint}
                onChange={(e) => set('clozeHint')(e.target.value)}
                placeholder="shown inside the first blank"
                className={inputClass()}
              />
            )}
          </Field>
          <Field label="Usage pattern" className="sm:col-span-2">
            {(id) => (
              <input
                id={id}
                value={values.skeleton}
                onChange={(e) => set('skeleton')(e.target.value)}
                placeholder="to take the plunge (into sth)"
                className={`${inputClass()} font-mono text-sm`}
              />
            )}
          </Field>
          <Field label="Collocations" hint="One per line, or separated by commas." className="sm:col-span-2">
            {(id) => (
              <textarea
                id={id}
                rows={3}
                value={values.collocations}
                onChange={(e) => set('collocations')(e.target.value)}
                className={inputClass()}
              />
            )}
          </Field>
        </div>
      </details>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {error}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div variants={riseItem} className="flex items-center justify-between gap-3 pt-1">
        <p className="hidden text-xs text-stone-500 sm:block">
          <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd> to save
        </p>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || (submitted && !parsed.success)}>
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </motion.div>
    </motion.form>
  );
}

function inputClass(error?: string) {
  return `w-full rounded-lg border bg-white px-3 py-2 transition-[border-color,box-shadow] duration-200 focus:ring-4 focus:outline-none dark:bg-stone-950 ${
    error
      ? 'border-rose-400 focus:ring-rose-500/15 dark:border-rose-700'
      : 'border-stone-300 focus:border-indigo-500 focus:ring-indigo-500/15 dark:border-stone-700'
  }`;
}

function Field({
  label,
  required,
  error,
  hint,
  action,
  className = '',
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <motion.div variants={riseItem} className={className}>
      <div className="mb-1.5 flex items-end justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
          {required && <span className="text-rose-500"> *</span>}
        </label>
        {action}
      </div>
      {children(id)}
      <AnimatePresence initial={false} mode="wait">
        {error ? (
          <motion.p
            key="error"
            initial={{ opacity: 0, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-1.5 text-xs text-rose-600 dark:text-rose-400"
          >
            {error}
          </motion.p>
        ) : hint ? (
          <p key="hint" className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
            {hint}
          </p>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}

/** Shows the sentence the way it will look in review, with blanks drawn as gaps. */
function ClozePreview({ sentence }: { sentence: string }) {
  const segments = parseCloze(sentence);
  const hasBlank = segments.some((s) => s.type === 'blank');
  if (!sentence.trim()) return null;
  return (
    <motion.div
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="-mt-2 rounded-lg bg-stone-50 px-4 py-3 dark:bg-stone-950/60"
    >
      <p className="mb-1 text-xs font-medium tracking-wide text-stone-500 uppercase">Preview</p>
      {hasBlank ? (
        <p className="font-serif text-lg leading-8">
          {segments.map((s, i) =>
            s.type === 'text' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: segments have no stable id
              <span key={i}>{s.text}</span>
            ) : (
              <motion.span
                // biome-ignore lint/suspicious/noArrayIndexKey: segments have no stable id
                key={`${i}-${s.answer}`}
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="mx-0.5 inline-block rounded border-b-2 border-indigo-400 bg-indigo-50 px-2 font-sans text-sm text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300"
                title={s.answer}
              >
                {s.hint ?? `c${s.group}`} · {s.answer}
              </motion.span>
            ),
          )}
        </p>
      ) : (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          No blank yet. Select the target words above and press Make blank.
        </p>
      )}
    </motion.div>
  );
}
