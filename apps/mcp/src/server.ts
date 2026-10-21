import { CardInputSchema, cardContentShape, IELTS_TOPICS, localToday } from '@collo-pro/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { type SyncConfig, saveCard } from './client.ts';

export const VERSION = '0.1.0';

export function createServer(config: SyncConfig) {
  const server = new McpServer({ name: 'collo-pro', version: VERSION });

  server.registerTool(
    'save_ielts_card',
    {
      title: 'Save IELTS card',
      description:
        'Save an English phrase, idiom or collocation as a spaced-repetition cloze card and speaking drill in the ' +
        "user's collo-pro app. Call this after explaining a phrase the user asked about for IELTS. Saving a phrase " +
        `that already exists updates its content and keeps its review progress. Topics: ${IELTS_TOPICS.join(' | ')}.`,
      inputSchema: cardContentShape,
    },
    async (input) => {
      const parsed = CardInputSchema.safeParse(input);
      if (!parsed.success) {
        const message = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
        return { isError: true, content: [{ type: 'text', text: `Validation error: ${message}` }] };
      }
      const { today: _ignored, ...card } = parsed.data;
      const result = await saveCard(config, card, localToday());
      if (!result.ok) return { isError: true, content: [{ type: 'text', text: result.message }] };

      const verb = result.data.status === 'created' ? 'Created' : 'Updated';
      const note = result.data.status === 'updated' ? ' (review progress kept)' : ' (due for review today)';
      return {
        content: [{ type: 'text', text: `${verb} card ${result.data.cardId} for "${card.phrase}"${note}.` }],
        structuredContent: { cardId: result.data.cardId, status: result.data.status },
      };
    },
  );

  return server;
}
