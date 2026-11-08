import { localToday } from '@collo-pro/core';
import { createCardServer, SERVER_VERSION } from '@collo-pro/mcp-tool';
import { type SyncConfig, saveCard, saveCards } from './client.ts';

export const VERSION = SERVER_VERSION;

/** stdio server for coding agents and desktop apps. Cards go to the deployment's API. */
export function createServer(config: SyncConfig) {
  // The user's local date, so a new card is due today in their timezone.
  return createCardServer({
    save: async (card) => {
      const result = await saveCard(config, card, localToday());
      return result.ok ? { ok: true, cardId: result.data.cardId, status: result.data.status } : result;
    },
    saveMany: async (cards) => {
      const result = await saveCards(config, cards, localToday());
      return result.ok ? { ok: true, response: result.data } : result;
    },
  });
}
