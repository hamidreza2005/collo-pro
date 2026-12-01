import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { Button, ErrorNotice, Kbd, Loading } from '../components/ui.tsx';
import { fadeSwap, SPRING, SPRING_POP } from '../lib/motion.ts';
import { deleteRecording, listRecordings, MAX_PER_CARD, type Recording, saveRecording } from '../lib/recordings.ts';
import { logPractice } from '../lib/today.ts';
import { useAsync } from '../lib/useAsync.ts';
import { useHotkeys } from '../lib/useHotkeys.ts';
import { MAX_RECORD_SECONDS, PREP_SECONDS, useRecorder } from '../lib/useRecorder.ts';

export function Speak() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [cardState, reload] = useAsync(() => api.get(id), [id]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    listRecordings(id).then(setRecordings, () =>
      setStorageError('Saved recordings are not available in this browser.'),
    );
  }, [id]);

  const recorder = useRecorder(async (take) => {
    logPractice(id, 'speak');
    try {
      await saveRecording({ cardId: id, ...take });
      setRecordings(await listRecordings(id));
    } catch {
      setStorageError('Could not save the recording in this browser.');
    }
  });

  const back = () => navigate(-1);
  const busy = recorder.phase === 'prep' || recorder.phase === 'recording' || recorder.phase === 'requesting';
  useHotkeys(
    recorder.phase === 'prep'
      ? { Space: recorder.skipPrep, Escape: recorder.cancel }
      : recorder.phase === 'recording'
        ? { Space: recorder.stop, Escape: recorder.cancel }
        : busy
          ? {}
          : { Space: recorder.start, Escape: back },
  );

  if (cardState.status === 'loading') return <Loading />;
  if (cardState.status === 'error') return <ErrorNotice error={cardState.error} onRetry={reload} />;
  const card = cardState.data;

  async function remove(recordingId: string) {
    await deleteRecording(recordingId);
    setRecordings(await listRecordings(id));
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="group text-sm text-stone-500 transition-colors hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
      >
        <span className="inline-block transition-[translate] duration-200 group-hover:-translate-x-0.5">←</span> Back
      </button>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
        <p className="text-xs font-medium tracking-wide text-indigo-700 uppercase dark:text-indigo-300">
          Speaking · {card.ieltsTopic}
        </p>
        <p className="mt-3 font-serif text-2xl leading-snug">{card.speakingPrompt}</p>
        <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">
          Use <span className="font-semibold text-stone-900 dark:text-stone-100">{card.phrase}</span> naturally.
          {card.skeleton && <span className="font-mono"> · {card.skeleton}</span>}
        </p>

        <div className="mt-8 flex flex-col items-center gap-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={recorder.phase === 'prep' || recorder.phase === 'recording' ? recorder.phase : 'idle'}
              variants={fadeSwap}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex flex-col items-center gap-4"
            >
              <Timer phase={recorder.phase} secondsLeft={recorder.secondsLeft} />
              {recorder.phase === 'prep' && (
                <div className="flex gap-2">
                  <Button onClick={recorder.skipPrep}>
                    Start now <Kbd>Space</Kbd>
                  </Button>
                  <Button variant="ghost" onClick={recorder.cancel}>
                    Cancel
                  </Button>
                </div>
              )}
              {recorder.phase === 'recording' && (
                <Button
                  variant="danger"
                  className="border border-rose-300 dark:border-rose-800"
                  onClick={recorder.stop}
                >
                  Stop <Kbd>Space</Kbd>
                </Button>
              )}
              {(recorder.phase === 'idle' || recorder.phase === 'error' || recorder.phase === 'requesting') && (
                <Button onClick={recorder.start} disabled={recorder.phase === 'requesting'}>
                  {recordings.length ? 'Record again' : 'Start'} <Kbd>Space</Kbd>
                </Button>
              )}
            </motion.div>
          </AnimatePresence>
          <AnimatePresence>
            {recorder.error && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="max-w-md text-center text-sm text-rose-600 dark:text-rose-400"
              >
                {recorder.error}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-medium text-stone-500 dark:text-stone-400">
          Your recordings <span className="font-normal">(last {MAX_PER_CARD}, stored only in this browser)</span>
        </h2>
        {storageError && <p className="mb-3 text-sm text-rose-600 dark:text-rose-400">{storageError}</p>}
        {recordings.length === 0 ? (
          <p className="text-sm text-stone-500">
            None yet. Listen back for fluency and whether the phrase sounded natural.
          </p>
        ) : (
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {recordings.map((r) => (
                <RecordingRow key={r.id} recording={r} onDelete={() => remove(r.id)} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </div>
  );
}

function Timer({ phase, secondsLeft }: { phase: string; secondsLeft: number }) {
  if (phase === 'prep') {
    return (
      <div className="text-center" aria-live="polite">
        <p className="text-sm text-stone-500">Prepare</p>
        {/* Each second pops in. */}
        <motion.p
          key={secondsLeft}
          initial={{ scale: 1.35, opacity: 0.3 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING_POP}
          className="text-5xl font-semibold tabular-nums"
        >
          {secondsLeft}
        </motion.p>
        <Progress key="prep" value={secondsLeft / PREP_SECONDS} className="bg-indigo-500" />
      </div>
    );
  }
  if (phase === 'recording') {
    const elapsed = MAX_RECORD_SECONDS - secondsLeft;
    return (
      <div className="text-center" aria-live="polite">
        <p className="flex items-center justify-center gap-2 text-sm text-rose-600 dark:text-rose-400">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-400 opacity-75 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-rose-500" />
          </span>
          Recording
        </p>
        <p className="text-5xl font-semibold tabular-nums">0:{String(elapsed).padStart(2, '0')}</p>
        <Progress key="recording" value={elapsed / MAX_RECORD_SECONDS} className="bg-rose-500" />
      </div>
    );
  }
  return (
    <p className="text-sm text-stone-500">
      {PREP_SECONDS} s to prepare, then up to {MAX_RECORD_SECONDS} s to speak.
    </p>
  );
}

function Progress({ value, className }: { value: number; className: string }) {
  return (
    <div className="mt-3 h-1.5 w-56 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
      <motion.div
        className={`h-full rounded-full ${className}`}
        initial={false}
        animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        transition={{ duration: 0.25, ease: 'linear' }}
      />
    </div>
  );
}

function RecordingRow({ recording, onDelete }: { recording: Recording; onDelete: () => void }) {
  const url = useMemo(() => URL.createObjectURL(recording.blob), [recording.blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const when = new Date(recording.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 32, transition: { duration: 0.18 } }}
      transition={SPRING}
      className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-3 sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="shrink-0 text-sm sm:w-44">
        <p>{when}</p>
        <p className="text-stone-500">{Math.round(recording.durationMs / 1000)} s</p>
      </div>
      {/* biome-ignore lint/a11y/useMediaCaption: the user's own speech, there is nothing to caption */}
      <audio controls src={url} className="h-10 w-full" />
      <Button variant="danger" onClick={onDelete} className="shrink-0">
        Delete
      </Button>
    </motion.li>
  );
}
