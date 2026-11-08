import {
  type BulkSaveResponse,
  CardInputSchema,
  cardContentShape,
  describeBulk,
  EXAMPLE_CARD,
  IELTS_TOPICS,
  MAX_BULK_CARDS,
  type NewCard,
} from '@collo-pro/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { jsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/types.js';
import { z } from 'zod';

export const SERVER_VERSION = '0.3.0';

export type SaveResult = { ok: true; cardId: string; status: 'created' | 'updated' } | { ok: false; message: string };

export type SaveManyResult = { ok: true; response: BulkSaveResponse } | { ok: false; message: string };

export interface CardServerOptions {
  /** Stores one card. The local npm server posts it to the API; the hosted endpoint writes to the database. */
  save: (card: NewCard) => Promise<SaveResult>;
  /** Stores many cards. Repeated phrases are handled by the receiver (see prepareBulk in core). */
  saveMany: (cards: NewCard[]) => Promise<SaveManyResult>;
  /** Cloudflare Workers can't run the SDK's default validator (it compiles code at runtime). */
  jsonSchemaValidator?: jsonSchemaValidator;
}

/** How a card is shaped, in words a model can follow. Shared by both tool descriptions. */
const CARD_FORMAT =
  'Card format: one card = one phrase with ONE meaning and ONE example sentence. ' +
  'Required: phrase, definition, clozeSentence (one sentence with the phrase wrapped as {{c1::...}}), ' +
  'ieltsTopic, speakingPrompt. Optional: partOfSpeech, skeleton, collocations (array of short phrases), clozeHint. ' +
  `Topics: ${IELTS_TOPICS.join(' | ')}. ` +
  'The phrase is the unique key: saving an existing phrase (any letter case) replaces its content and keeps its ' +
  'review progress, so for a phrase with two meanings, choose the one most useful for IELTS. ' +
  `Example card: ${JSON.stringify(EXAMPLE_CARD)}`;

const INSTRUCTIONS =
  "collo-pro is the user's IELTS vocabulary trainer. When the user asks about an English word, idiom or " +
  'collocation, explain its nuance and usage first, then save it with save_ielts_card (one phrase) or ' +
  'save_ielts_cards (several phrases, e.g. a list or a topic set), with every field filled in, unless the user ' +
  'says not to save it. ' +
  CARD_FORMAT;

/** The MCP server with the card tools. Shared by the npm package and the hosted /api/mcp endpoint. */
export function createCardServer({ save, saveMany, jsonSchemaValidator }: CardServerOptions) {
  const server = new McpServer(
    { name: 'collo-pro', version: SERVER_VERSION },
    { instructions: INSTRUCTIONS, ...(jsonSchemaValidator ? { jsonSchemaValidator } : {}) },
  );

  server.registerTool(
    'save_ielts_card',
    {
      title: 'Save IELTS card',
      description:
        "Save ONE English phrase, idiom or collocation as a spaced-repetition cloze card and speaking drill in the user's " +
        'collo-pro app. Call this after explaining a phrase the user asked about. For several phrases at once, use ' +
        `save_ielts_cards instead. ${CARD_FORMAT}`,
      inputSchema: cardContentShape,
      annotations: { title: 'Save IELTS card', readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) => {
      const parsed = CardInputSchema.safeParse(input);
      if (!parsed.success) {
        const message = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
        return { isError: true, content: [{ type: 'text', text: `Validation error: ${message}` }] };
      }
      const { today: _ignored, ...card } = parsed.data;
      let result: SaveResult;
      try {
        result = await save(card);
      } catch (err) {
        result = { ok: false, message: `Could not save the card: ${errorText(err)}` };
      }
      if (!result.ok) return { isError: true, content: [{ type: 'text', text: result.message }] };

      const verb = result.status === 'created' ? 'Created' : 'Updated';
      const note = result.status === 'updated' ? ' (review progress kept)' : ' (due for review today)';
      return {
        content: [{ type: 'text', text: `${verb} card ${result.cardId} for "${card.phrase}"${note}.` }],
        structuredContent: { cardId: result.cardId, status: result.status },
      };
    },
  );

  server.registerTool(
    'save_ielts_cards',
    {
      title: 'Save several IELTS cards',
      description:
        `Save up to ${MAX_BULK_CARDS} phrases in one call, e.g. when the user shares a word list or asks for a set of ` +
        'collocations on a topic. Each item has exactly the same fields as save_ielts_card. Each card is saved on its ' +
        'own: the result lists, per item index, whether it was created, updated or not saved and why. If a phrase ' +
        `appears twice in the list, the later item wins. For more than ${MAX_BULK_CARDS} cards, call it again with ` +
        `the next batch. ${CARD_FORMAT}`,
      inputSchema: {
        cards: z
          .array(z.object(cardContentShape))
          .min(1)
          .max(MAX_BULK_CARDS)
          .describe(`1 to ${MAX_BULK_CARDS} cards, each in the card format described above.`),
      },
      annotations: {
        title: 'Save several IELTS cards',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ cards }) => {
      let result: SaveManyResult;
      try {
        result = await saveMany(cards);
      } catch (err) {
        result = { ok: false, message: `Could not save the cards: ${errorText(err)}` };
      }
      if (!result.ok) return { isError: true, content: [{ type: 'text', text: result.message }] };
      const { summary, results } = result.response;
      return {
        // Only a full failure is an error; a partial save is a normal result the model should report.
        isError: summary.created + summary.updated === 0,
        content: [{ type: 'text', text: describeBulk(result.response) }],
        structuredContent: { summary, results },
      };
    },
  );

  return server;
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
