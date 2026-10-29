# collo-pro-mcp

MCP server for [collo-pro](https://github.com/hamidreza2005/collo-pro). It adds one tool, `save_ielts_card`, to an MCP-capable chat client (Claude Desktop, Cursor). When you ask the model about an English phrase for IELTS, it explains it and saves a cloze card and speaking prompt to **your own** collo-pro deployment.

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

## Tool: `save_ielts_card`

| Field                                                   | Required | Notes                                                                                                                                            |
| ------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `phrase`                                                | Yes      | Target phrase or collocation                                                                                                                     |
| `definition`                                            | Yes      | Precise, academic definition                                                                                                                     |
| `clozeSentence`                                         | Yes      | Band 8+ sentence with the target wrapped as `{{c1::phrase}}` (extra blanks: `{{c2::of}}`)                                                        |
| `ieltsTopic`                                            | Yes      | People & Personality · Work, Business & Leadership · Education & Learning · Environment & Global Issues · Technology & Media · Society & Culture |
| `speakingPrompt`                                        | Yes      | One-sentence Part 2/3 style prompt                                                                                                               |
| `partOfSpeech`, `skeleton`, `collocations`, `clozeHint` | No       | Extra detail shown after you answer                                                                                                              |

Saving a phrase that already exists (any letter case) updates the card and keeps its review progress. New cards are due the same day, using your computer's local date.

Errors come back as plain text the model can relay: bad token, validation error, network error, or server error.
