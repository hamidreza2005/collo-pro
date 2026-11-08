import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

export interface Recording {
  id: string;
  cardId: string;
  createdAt: number;
  mimeType: string;
  durationMs: number;
  blob: Blob;
}

interface RecordingsDb extends DBSchema {
  recordings: { key: string; value: Recording; indexes: { byCard: string } };
}

/** Only the newest recordings per card are kept, to limit browser storage. */
export const MAX_PER_CARD = 3;

let dbPromise: Promise<IDBPDatabase<RecordingsDb>> | undefined;

function db() {
  dbPromise ??= openDB<RecordingsDb>('collo-pro', 1, {
    upgrade(database) {
      const store = database.createObjectStore('recordings', { keyPath: 'id' });
      store.createIndex('byCard', 'cardId');
    },
  });
  return dbPromise;
}

/** Newest first. */
export async function listRecordings(cardId: string): Promise<Recording[]> {
  const all = await (await db()).getAllFromIndex('recordings', 'byCard', cardId);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveRecording(input: Omit<Recording, 'id' | 'createdAt'>): Promise<Recording> {
  const recording: Recording = { ...input, id: crypto.randomUUID(), createdAt: Date.now() };
  const database = await db();
  const tx = database.transaction('recordings', 'readwrite');
  await tx.store.put(recording);
  const existing = await tx.store.index('byCard').getAll(input.cardId);
  existing.sort((a, b) => b.createdAt - a.createdAt);
  for (const old of existing.slice(MAX_PER_CARD)) await tx.store.delete(old.id);
  await tx.done;
  return recording;
}

export async function deleteRecording(id: string) {
  await (await db()).delete('recordings', id);
}

/** WebM/Opus on Chrome and Firefox, MP4/AAC on Safari. */
export function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ].find((t) => MediaRecorder.isTypeSupported(t));
}

/** Removes every recording of a card, e.g. after the card is deleted. */
export async function deleteRecordingsForCard(cardId: string) {
  const database = await db();
  const tx = database.transaction('recordings', 'readwrite');
  for (const key of await tx.store.index('byCard').getAllKeys(cardId)) await tx.store.delete(key);
  await tx.done;
}
