import { utcToday } from '@collo-pro/core';
import { makeTestRepo } from '@collo-pro/db/testing';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { describe, expect, it } from 'vitest';
import { makeApp } from '../src/app.ts';

const KEY = 'k'.repeat(40);
const card = {
  phrase: 'take the plunge',
  definition: 'To commit to a bold decision.',
  clozeSentence: 'She finally decided to {{c1::take the plunge}}.',
  ieltsTopic: 'Miscellaneous',
  speakingPrompt: 'Describe a big decision you made.',
};

/** Pass null for a deployment with no MCP_URL_KEY. */
async function setup(mcpKey: string | null = KEY) {
  const { repo, progress } = await makeTestRepo();
  const app = makeApp({
    repo,
    progress,
    secret: 'secret',
    mcpKey: mcpKey ?? undefined,
    mcpValidator: new CfWorkerJsonSchemaValidator(),
  });
  const connect = async (key: string) => {
    const client = new Client({ name: 'test', version: '1' });
    const transport = new StreamableHTTPClientTransport(new URL(`https://collo.test/api/mcp/${key}`), {
      fetch: async (input, init) => app.request(new Request(input, init)),
    });
    await client.connect(transport);
    return client;
  };
  return { app, repo, connect };
}

describe('hosted MCP endpoint', () => {
  it('saves a card through save_ielts_card, due right away', async () => {
    const { repo, connect } = await setup();
    const client = await connect(KEY);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['save_ielts_card', 'save_ielts_cards']);
    expect(client.getInstructions()).toMatch(/save_ielts_card/);

    const result = await client.callTool({ name: 'save_ielts_card', arguments: card });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: 'created' });

    const due = await repo.due(utcToday());
    expect(due.map((c) => c.phrase)).toEqual(['take the plunge']);

    const again = await client.callTool({ name: 'save_ielts_card', arguments: { ...card, definition: 'New.' } });
    expect(again.structuredContent).toMatchObject({ status: 'updated' });
  });

  it('returns validation errors as tool errors', async () => {
    const { connect } = await setup();
    const client = await connect(KEY);
    const result = await client.callTool({ name: 'save_ielts_card', arguments: { ...card, clozeSentence: 'none' } });
    expect(result.isError).toBe(true);
  });

  it('hides the endpoint for a wrong key, a short key, or no key', async () => {
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
    expect((await (await setup()).app.request(`/api/mcp/${'x'.repeat(40)}`, init)).status).toBe(404);
    expect((await (await setup('short-key')).app.request('/api/mcp/short-key', init)).status).toBe(404);
    expect((await (await setup(null)).app.request('/api/mcp/undefined', init)).status).toBe(404);
  });

  it('does not accept the MCP key as an API token', async () => {
    const { app } = await setup();
    expect((await app.request('/api/cards', { headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(401);
  });

  it('answers GET and DELETE with 405 instead of holding a stream open', async () => {
    const { app } = await setup();
    for (const method of ['GET', 'DELETE']) {
      const res = await app.request(`/api/mcp/${KEY}`, { method, headers: { Accept: 'text/event-stream' } });
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('POST');
    }
  });

  it('saves many cards with save_ielts_cards and reports each item', async () => {
    const { repo, connect } = await setup();
    const client = await connect(KEY);
    const cards = [
      card,
      { ...card, phrase: 'a steep learning curve', clozeSentence: 'It was {{c1::a steep learning curve}}.' },
      { ...card, phrase: 'TAKE THE PLUNGE', definition: 'Repeated, so this one wins.' },
    ];
    const result = await client.callTool({ name: 'save_ielts_cards', arguments: { cards } });
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toMatchObject({ summary: { created: 2, updated: 0, failed: 1 } });
    const text = (result.content as { text: string }[])[0]?.text ?? '';
    expect(text).toMatch(/^Saved 2 card\(s\)/);
    expect(text).toMatch(/#0 "take the plunge": NOT SAVED \(duplicate\)/);

    const due = await repo.due(utcToday());
    expect(due.map((c) => c.phrase).sort()).toEqual(['TAKE THE PLUNGE', 'a steep learning curve']);
  });

  it('rejects a bulk call with a malformed card, naming the item', async () => {
    const { repo, connect } = await setup();
    const client = await connect(KEY);
    const result = await client.callTool({
      name: 'save_ielts_cards',
      arguments: { cards: [card, { ...card, phrase: 'x', clozeSentence: 'no blank' }] },
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toMatch(/cards.*1.*clozeSentence|c1::phrase/);
    expect(await repo.list()).toHaveLength(0);
  });

  it('shows chatbots the card format and an example', async () => {
    const { connect } = await setup();
    const client = await connect(KEY);
    const { tools } = await client.listTools();
    const bulk = tools.find((t) => t.name === 'save_ielts_cards');
    expect(bulk?.description).toMatch(/one card = one phrase with ONE meaning and ONE example sentence/);
    expect(bulk?.description).toMatch(/Example card: \{"phrase":"take the plunge"/);
    const items = (bulk?.inputSchema.properties?.cards as { items?: { required?: string[] } })?.items;
    expect(items?.required).toEqual(
      expect.arrayContaining(['phrase', 'definition', 'clozeSentence', 'ieltsTopic', 'speakingPrompt']),
    );
  });

  it('GET /api/connector gives the owner the full URL, and nobody else', async () => {
    const { app } = await setup();
    const auth = { headers: { Authorization: 'Bearer secret' } };
    const res = await app.request('https://collo.example.com/api/connector', auth);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      success: true,
      enabled: true,
      url: `https://collo.example.com/api/mcp/${KEY}`,
    });
    expect((await app.request('/api/connector')).status).toBe(401);
    expect((await app.request('/api/connector', { headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(401);
  });

  it('GET /api/connector says why the connector is off', async () => {
    const auth = { headers: { Authorization: 'Bearer secret' } };
    const missing = await (await setup(null)).app.request('/api/connector', auth);
    expect(await missing.json()).toEqual({ success: true, enabled: false, reason: 'missing', minLength: 32 });
    const short = await (await setup('too-short')).app.request('/api/connector', auth);
    expect(await short.json()).toMatchObject({ enabled: false, reason: 'too_short' });
  });
});
