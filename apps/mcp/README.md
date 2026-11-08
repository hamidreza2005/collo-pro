# collo-pro-mcp

MCP server for [collo-pro](https://github.com/hamidreza2005/collo-pro). It adds one tool, `save_ielts_card`, to an MCP-capable chat client (Claude Desktop, Cursor). When you ask the model about an English phrase for IELTS, it explains it and saves a cloze card and speaking prompt to **your own** collo-pro deployment.

Chat apps with connectors (Claude.ai, ChatGPT) don't need this package: they connect to your deployment's hosted endpoint, `https://<your-domain>/api/mcp/<MCP_URL_KEY>`. See the [main README](https://github.com/hamidreza2005/collo-pro#connect-your-chat-app). Use this package for desktop apps and coding agents that run MCP servers locally.

## Setup

Add this to your client's MCP config (Claude Desktop: `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "collo-pro": {
      "command": "npx",
      "args": ["-y", "collo-pro-mcp"],
      "env": {
        "COLLO_API_URL": "https://collo.yourdomain.com",
        "COLLO_SYNC_SECRET": "<your APP_SYNC_SECRET>"
      }
    }
  }
}
```

Then add this to the client's custom instructions:

> When I ask about an English word, idiom or collocation for IELTS, explain its nuance and usage, then call `save_ielts_card` with all fields.

## Tools

- `save_ielts_card` saves one card.
- `save_ielts_cards` saves up to 50 cards in one call: `{ "cards": [card, card, ...] }`. The result lists each item as created, updated or not saved (with the reason). If a phrase appears twice, the later item wins.

One card = one phrase, with one meaning and one example sentence:

| Field | Required | Notes |
| --- | --- | --- |
| `phrase` | Yes | Word, idiom or collocation in base form. The card's unique key |
| `definition` | Yes | One definition of the one meaning this card teaches |
| `clozeSentence` | Yes | One Band 8+ sentence with the phrase wrapped as `{{c1::phrase}}` (extra blanks: `{{c2::of}}`) |
| `ieltsTopic` | Yes | People & Personality · Work, Business & Leadership · Education & Learning · Environment & Global Issues · Technology & Media · Society & Culture · Miscellaneous |
| `speakingPrompt` | Yes | One-sentence Part 2/3 style prompt |
| `partOfSpeech`, `skeleton`, `collocations`, `clozeHint` | No | Extra detail shown after you answer |

Saving a phrase that already exists (any letter case) updates the card and keeps its review progress. New cards are due the same day, using your computer's local date.

Errors come back as plain text the model can relay: bad token, validation error, network error, or server error.
