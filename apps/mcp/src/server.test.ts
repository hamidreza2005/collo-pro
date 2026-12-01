import { makeApp } from '@collo-pro/api';
import { makeTestRepo } from '@collo-pro/db/testing';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from './server.ts';

const card = {
  phrase: 'mean streak',
  definition: 'A tendency to be unkind.',
  clozeSentence: 'He harboured a {{c1::mean streak}}.',
  ieltsTopic: 'People & Personality',
  speakingPrompt: 'Describe someone who surprised you.',
};

async function connect(secret: string) {
  const { repo, progress } = await makeTestRepo();
  const app = makeApp({ repo, progress, secret: 'right' });
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => app.request(new Request(input, init)));

  const server = createServer({ apiUrl: 'https://collo.test', secret });
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, repo };
}

function text(result: Awaited<ReturnType<Client['callTool']>>) {
  return (result.content as { type: string; text: string }[])[0]?.text ?? '';
}

afterEach(() => vi.unstubAllGlobals());

describe('save_ielts_card', () => {
  it('lists the tool with a JSON schema for every field', async () => {
    const { client } = await connect('right');
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['save_ielts_card', 'save_ielts_cards']);
    const schema = tools[0]?.inputSchema;
    expect(schema?.required).toEqual(
      expect.arrayContaining(['phrase', 'definition', 'clozeSentence', 'ieltsTopic', 'speakingPrompt']),
    );
    expect(Object.keys(schema?.properties ?? {})).toContain('collocations');
  });

  it('creates and then updates a card', async () => {
    const { client, repo } = await connect('right');
    const first = await client.callTool({ name: 'save_ielts_card', arguments: card });
    expect(first.isError).toBeFalsy();
    expect(text(first)).toMatch(/^Created card crd_\w+ for "mean streak"/);

    const second = await client.callTool({ name: 'save_ielts_card', arguments: { ...card, definition: 'New.' } });
    expect(text(second)).toMatch(/^Updated card/);
    expect(second.structuredContent).toMatchObject({ status: 'updated' });
    expect(await repo.list()).toHaveLength(1);
  });

  it('explains a bad token', async () => {
    const { client } = await connect('wrong');
    const result = await client.callTool({ name: 'save_ielts_card', arguments: card });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/Bad token/);
  });

  it('explains a missing cloze blank', async () => {
    const { client } = await connect('right');
    const result = await client.callTool({
      name: 'save_ielts_card',
      arguments: { ...card, clozeSentence: 'no blank' },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/c1::phrase/);
  });

  it('explains a network failure', async () => {
    const { client } = await connect('right');
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    const result = await client.callTool({ name: 'save_ielts_card', arguments: card });
    expect(text(result)).toMatch(/^Network error: could not reach https:\/\/collo.test/);
  });

  it('saves a batch through the bulk API', async () => {
    const { client, repo } = await connect('right');
    const result = await client.callTool({
      name: 'save_ielts_cards',
      arguments: { cards: [card, { ...card, phrase: 'digital divide', ieltsTopic: 'Technology & Media' }] },
    });
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toMatchObject({ summary: { created: 2, updated: 0, failed: 0 } });
    expect(await repo.list()).toHaveLength(2);
  });

  it('explains a bad token on a batch', async () => {
    const { client } = await connect('wrong');
    const result = await client.callTool({ name: 'save_ielts_cards', arguments: { cards: [card] } });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/Bad token/);
  });
});
