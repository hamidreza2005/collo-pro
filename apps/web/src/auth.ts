import { useSyncExternalStore } from 'react';

const KEY = 'collo-pro:secret';
const listeners = new Set<() => void>();
let memory: string | null = null;

function read(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function getSecret(): string | null {
  return read();
}

export function setSecret(secret: string | null) {
  memory = secret;
  try {
    if (secret) localStorage.setItem(KEY, secret);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private window): keep the secret in memory for this tab only.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSecret() {
  return useSyncExternalStore(subscribe, read);
}
