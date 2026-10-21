import { useCallback, useEffect, useRef, useState } from 'react';
import { pickMimeType } from './recordings.ts';

export const PREP_SECONDS = 10;
export const MAX_RECORD_SECONDS = 60;

export type RecorderPhase = 'idle' | 'requesting' | 'prep' | 'recording' | 'error';

export interface FinishedTake {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}

/**
 * Prep countdown, then a recording that stops itself at 60 seconds.
 * The microphone is requested before the countdown so the permission prompt doesn't eat prep time.
 */
export function useRecorder(onFinished: (take: FinishedTake) => void) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const clearTimer = useCallback(() => window.clearInterval(timerRef.current), []);

  const releaseMic = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
  }, []);

  const countdown = useCallback(
    (seconds: number, onZero: () => void) => {
      clearTimer();
      const end = Date.now() + seconds * 1000;
      setSecondsLeft(seconds);
      timerRef.current = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        setSecondsLeft(left);
        if (left === 0) {
          clearTimer();
          onZero();
        }
      }, 200);
    },
    [clearTimer],
  );

  const stop = useCallback(() => {
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }, [clearTimer]);

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      releaseMic();
      recorderRef.current = null;
      setPhase('idle');
      const type = recorder.mimeType || mimeType || 'audio/webm';
      if (chunks.length > 0) {
        onFinishedRef.current({
          blob: new Blob(chunks, { type }),
          mimeType: type,
          durationMs: Date.now() - startedAt,
        });
      }
    };
    recorderRef.current = recorder;
    recorder.start(1000);
    setPhase('recording');
    countdown(MAX_RECORD_SECONDS, stop);
  }, [releaseMic, stop, countdown]);

  const start = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPhase('error');
      setError('This browser cannot record audio. Try a recent Chrome, Firefox or Safari over HTTPS.');
      return;
    }
    setPhase('requesting');
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setPhase('error');
      setError(
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in the browser’s site settings, then try again.'
          : 'Could not open the microphone.',
      );
      return;
    }
    setPhase('prep');
    countdown(PREP_SECONDS, startRecording);
  }, [startRecording, countdown]);

  const skipPrep = useCallback(() => {
    clearTimer();
    startRecording();
  }, [startRecording, clearTimer]);

  const cancel = useCallback(() => {
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.stop();
    }
    recorderRef.current = null;
    releaseMic();
    setPhase('idle');
  }, [releaseMic, clearTimer]);

  // Release the mic if the user leaves mid-recording.
  useEffect(() => cancel, [cancel]);

  return { phase, secondsLeft, error, start, skipPrep, stop, cancel };
}
