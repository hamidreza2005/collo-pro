# collo-pro

Turn the vocabulary you discuss with an AI chat into cloze cards and speaking drills, scheduled with spaced repetition. Built for IELTS candidates aiming for Band 7.5–9.0.

You ask a chat app (Claude.ai, ChatGPT, Claude Desktop, Cursor…) about a phrase. The model explains it and calls the `save_ielts_card` tool, which saves a card to **your own** deployment. The web app then quizzes you on it. You can also add and edit cards by hand.

- **Review** — cloze cards with SM-2 scheduling, multi-blank support and keyboard shortcuts
- **Speaking** — 10-second prep, 60-second recording, playback. Audio stays in your browser (IndexedDB, last 3 per card)
- **Warm-up** — go through one IELTS topic outside the schedule, without changing it
- **Library** — add, edit and delete cards by hand, with a live preview of the blanks
- **Streaks** — a daily goal (10 words by default), a 🔥 streak, streak freezes and a 6-month heatmap on the Progress page
- **Daily reminder** — one push notification a day at a random time in your window (1 pm–10 pm by default), skipped once the goal is done
- **Connect** — shows your chat-app connector URL, tests it, and walks you through adding it to Claude, ChatGPT or Claude Code
- **Two ways in for chat apps** — a hosted MCP endpoint for chat-app connectors, and an npm package for desktop apps and coding agents
- **Self-hosted** — one learner per deployment, free tier, no paid AI API

```
Claude.ai / ChatGPT connector ──▶ /api/mcp/<key> ─┐
                                                   ├──▶ Worker (Hono API + SPA) ──▶ D1
Desktop app / agent ──▶ collo-pro-mcp (npx) ──────┤
                                                   │
Browser (review, speaking, library) ──────────────┘      recordings ──▶ IndexedDB
```

## Repository

| Path                       | What it is                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `packages/core`            | SM-2, cloze parser, answer check, Zod schemas, `CardRepo` interface. No platform imports                         |
| `packages/db`              | Drizzle schema, migrations, `makeDrizzleRepo(db)` for D1 and libSQL/Turso                                        |
| `packages/mcp-tool`        | The `save_ielts_card` MCP tool, shared by the hosted endpoint and the npm package                                |
| `apps/api`                 | `makeApp(deps)` Hono app + Cloudflare entry (`src/entry.cloudflare.ts`) and Vercel entry (`src/entry.vercel.ts`) |
| `apps/web`                 | Vite + React + Tailwind SPA                                                                                      |
| `apps/mcp`                 | `collo-pro-mcp`, the stdio MCP server for desktop apps and agents, published to npm                              |
| `scripts/build-vercel.mjs` | Builds a Vercel deployment with the Build Output API                                                             |

## Local development

Needs Node 22+ and pnpm.

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate:local
pnpm dev
```

`pnpm dev` runs `wrangler dev` (API + built SPA on http://localhost:8787) and Vite with hot reload on http://localhost:5173 (proxies `/api` to the Worker). The local secret and MCP key are in `.dev.vars`; the local MCP endpoint is `http://localhost:8787/api/mcp/<MCP_URL_KEY>`. Restart `pnpm dev` after editing `.dev.vars`.

```bash
pnpm test        # unit + API + MCP tests
pnpm typecheck
pnpm lint
```

After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a new migration.

## Deploy to Cloudflare (recommended)

One Worker serves the SPA as static assets and handles `/api/*`. Same origin, so no CORS. The Workers free plan allows commercial use.

Nothing account-specific is committed: `wrangler.jsonc` names the database (`collo-pro`) but has no `database_id`, so wrangler looks it up by name in whichever account you deploy to. Secrets live in Cloudflare, not in the repo.

```bash
cd apps/api
npx wrangler login
npx wrangler d1 create collo-pro --no-update-config      # once; keeps the id out of wrangler.jsonc
npx wrangler d1 migrations apply collo-pro --remote
pnpm --filter @collo-pro/api run deploy                 # builds the web app, then deploys
openssl rand -base64 32                                  # your APP_SYNC_SECRET
npx wrangler secret put APP_SYNC_SECRET
openssl rand -hex 32                                     # your MCP_URL_KEY, for chat-app connectors
npx wrangler secret put MCP_URL_KEY
```

The app answers with errors until both secrets are set. Secrets take effect right away, with no redeploy. To update the app later, run the deploy command again (and `migrations apply` first when a change adds a migration).

To deploy without the browser login (for example from CI), set `CLOUDFLARE_API_TOKEN` (a token with Workers and D1 edit rights) and `CLOUDFLARE_ACCOUNT_ID` in the environment instead of running `wrangler login`.

`preview_database_id` in `wrangler.jsonc` is not a Cloudflare id. It only names the local database that `wrangler dev` uses.

Then add a custom domain to the Worker in the Cloudflare dashboard.

### Deploy on every push (Workers Builds)

After the first deploy above (it creates the Worker, the database and the secrets), Cloudflare can build and deploy each push to `main` for you:

1. In the Cloudflare dashboard, open **Workers & Pages → collo-pro → Settings → Build** and click **Connect**. Pick **GitHub**, install the Cloudflare app on your account, and give it access to the `collo-pro` repository (private repos are fine).
2. Use these settings:

   | Setting                 | Value                                         |
   | ----------------------- | --------------------------------------------- |
   | Branch                  | `main`                                        |
   | Root directory          | leave empty (the repo root)                   |
   | Build command           | `pnpm install --frozen-lockfile`              |
   | Deploy command          | `pnpm deploy:ci`                              |
   | Non-production branches | turn builds off                               |

   `pnpm deploy:ci` applies any new database migrations, then builds the web app and deploys the Worker.
3. Save. Cloudflare starts a first build; open it to watch the log. From then on, every push to `main` deploys, and each build shows up as a check on the commit in GitHub.

If the build can't apply migrations (an authentication error from `d1 migrations apply`), the build's API token lacks D1 access. Create a token from the **Edit Cloudflare Workers** template, add **Account → D1 → Edit**, and select it as the build's API token in the same Build settings. Secrets set with `wrangler secret put` stay in place across builds.

Other learners can use this button to copy the repo into their own Cloudflare account (the GitHub repo must be public for it to work):

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/hamidreza2005/collo-pro/tree/main/apps/api)

## Deploy to Vercel (alternate)

The Vercel Hobby plan is for personal, non-commercial use only.

1. Create a Turso database and apply the migrations:

   ```bash
   turso db create collo-pro
   export TURSO_URL=$(turso db show collo-pro --url)
   export TURSO_TOKEN=$(turso db tokens create collo-pro)
   pnpm --filter @collo-pro/db migrate:turso
   ```
2. Import the repo in Vercel with the **repo root** as the root directory. `vercel.json` sets the build command to `pnpm build:vercel`, which writes `.vercel/output` (static SPA + an Edge Function for `/api/*`).
3. Set `TURSO_URL`, `TURSO_TOKEN`, `APP_SYNC_SECRET` and `MCP_URL_KEY` as environment variables and deploy.

Each deployment has its own database. If one database must serve both hosts, use Turso on both.

## Split deployment (frontend and API on different origins)

- Build the web app with `VITE_API_URL=https://api.yourdomain.com` and deploy `apps/web/dist` (for example to Cloudflare Pages). Add the API origin to `connect-src` in `apps/web/public/_headers`.
- Deploy the API Worker and set `ALLOWED_ORIGIN=https://app.yourdomain.com` (a Worker variable), which turns on CORS for that origin only.

## Install on your phone (PWA)

The web app is installable, so it gets its own icon and opens full screen. Open your deployment's URL on your phone (it must be HTTPS, which Cloudflare and Vercel give you), then:

- **Android (Chrome):** menu (⋮) → **Install app** (or **Add to Home screen**).
- **iPhone / iPad (Safari):** Share button → **Add to Home Screen**.

The app shell is cached, so the installed app opens even with no connection. Cards and reviews still need the network, because `/api/*` is never cached. The service worker lives in `apps/web/public/sw.js`; change `VERSION` there to clear old caches.

## Streaks and reminders

**Daily goal.** Each distinct card you practise counts once per day: a graded review, a checked warm-up card or a speaking take. The default goal is 10; change it on the Progress page (tap 🔥 in the header). Changing the goal doesn't rewrite past days, because each practice row stores the goal at the time.

**Streak.** Days in a row with the goal met. Today only counts once it's met, and an unfinished today never breaks the streak. Every 7 goal days in a row earn a **streak freeze** (you can save up to 2). A missed day uses a freeze instead of resetting the streak. The logic is `computeStreak` in `packages/core/src/progress.ts`.

**Reminders** (Cloudflare only). On the Progress page, press **Turn on reminders** and allow notifications. Every day the server picks a random minute inside your window, in your time zone (taken from the browser), and sends one notification then. If the goal is already done, it stays quiet. How it works:

- A Cron Trigger (`*/15 * * * *` in `wrangler.jsonc`) runs `runReminderTick` in `apps/api/src/progress.ts`, so the reminder arrives up to 15 minutes after its planned minute.
- Push is sent with Web Push (VAPID + `aes128gcm`), written with WebCrypto in `apps/api/src/webpush.ts`, with no library and no paid service.
- There is nothing to configure: the VAPID key pair is created on first use and stored in the database. If you reset the database, turn reminders off and on again on each device.
- **iPhone/iPad:** push only works in the installed app (iOS 16.4+). Add it to the Home Screen first, open it from there, then turn reminders on.
- **Vercel:** reminders are off there, because Vercel's free cron runs only once a day. Streaks and the goal still work.

## Connect your chat app

### Chat apps with connectors (Claude.ai, ChatGPT)

Your connector URL is:

```
https://<your-domain>/api/mcp/<MCP_URL_KEY>
```

The easiest way to get it: open your deployed app, unlock it, and go to **Connect**. It shows the full URL with a copy button, a **Test connection** button, and setup steps for each chat app.

- **Claude.ai:** Settings → Connectors → Add custom connector. Paste the URL, leave the OAuth fields empty, and save. Then turn the connector on in a chat (the tools menu under the message box).
- **ChatGPT:** add it as a custom MCP connector (developer mode), with no authentication.
- **Claude Code:** `claude mcp add --transport http collo-pro <url>`.

The key in the URL is the only credential, so treat the whole URL like a password. It can only save cards; it can't read, change or delete anything. To revoke it, set a new `MCP_URL_KEY` and update the connector. The chat app's servers must reach the URL, so `localhost` won't work: deploy first (or use a tunnel such as `cloudflared tunnel --url http://localhost:8787` while testing).

The server sends the model a short instruction to save phrases you ask about. You can make that stronger in your chat app's custom instructions:

> When I ask about an English word, idiom or collocation for IELTS, explain its nuance and usage, then call `save_ielts_card` with all fields.

### Desktop apps and coding agents (stdio)

Claude Desktop, Cursor and similar apps can also run the `collo-pro-mcp` npm package locally. See [apps/mcp/README.md](apps/mcp/README.md). It uses your deployment URL as `COLLO_API_URL` and your `APP_SYNC_SECRET` as `COLLO_SYNC_SECRET`.

## Card structure

**One card = one phrase, with one meaning and one example sentence.** The phrase is the card's unique key: saving the same phrase again (in any letter case) replaces the card's content but keeps its review progress. So if a phrase has two meanings, the card teaches the one you choose.

| Field            | Required | What it holds                                                                                                                          |
| ---------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `phrase`         | Yes      | The word, idiom or collocation in base form, e.g. `take the plunge`. Unique per deployment                                             |
| `definition`     | Yes      | One clear definition of the one meaning this card teaches                                                                              |
| `clozeSentence`  | Yes      | **One** example sentence with the phrase wrapped as `{{c1::...}}`. You type the wrapped words in review. Extra blanks: `{{c2::of}}`     |
| `ieltsTopic`     | Yes      | One of the topics below                                                                                                                |
| `speakingPrompt` | Yes      | One IELTS Speaking Part 2/3 question that invites using the phrase                                                                     |
| `partOfSpeech`   | No       | e.g. `idiom`, `phrasal verb`, `adjective + noun`                                                                                       |
| `skeleton`       | No       | Usage pattern, e.g. `to take the plunge (and do sth)`                                                                                  |
| `collocations`   | No       | List of short word partnerships, e.g. `["finally take the plunge"]`                                                                    |
| `clozeHint`      | No       | Up to 4 words shown inside the first blank                                                                                             |

The app adds the review fields itself (`id`, repetitions, interval, ease, next review date, timestamps); chatbots never send them.

A complete card:

```json
{
  "phrase": "take the plunge",
  "definition": "To finally do something important or risky after thinking about it for a long time.",
  "clozeSentence": "After years of hesitation, she decided to {{c1::take the plunge}} and launch her own business.",
  "ieltsTopic": "Work, Business & Leadership",
  "speakingPrompt": "Describe a time when you made a big decision after hesitating for a long time.",
  "partOfSpeech": "idiom",
  "skeleton": "to take the plunge (and do sth)",
  "collocations": ["finally take the plunge", "take the plunge into business", "decide to take the plunge"],
  "clozeHint": "commit to a risk"
}
```

Chatbots learn this format from the MCP server itself: every field has a description with rules, and both tool descriptions include this example. The rules live in `packages/core/src/schema.ts` (`cardContentShape` and `EXAMPLE_CARD`), so the API, the web form and the MCP tools always agree.

### MCP tools

| Tool               | What it does                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_ielts_card`  | Saves one card                                                                                                                                  |
| `save_ielts_cards` | Saves up to 50 cards in one call (`{ "cards": [card, card, …] }`). Reports each item as created, updated or not saved; a repeated phrase keeps the later item |

## Topics

People & Personality · Work, Business & Leadership · Education & Learning · Environment & Global Issues · Technology & Media · Society & Culture · Miscellaneous

## API

Every route is under `/api` and needs `Authorization: Bearer <APP_SYNC_SECRET>`, except `/api/health`.

| Method | Path                                       | Purpose                                                                                           |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| POST   | `/api/cards`                               | Create a card (201), or update it if the phrase exists, keeping SRS state (200). Optional `today` |
| POST   | `/api/cards/bulk`                          | `{ "cards": [...up to 50], "today"? }`. Saves each valid card; returns a per-item result and a summary |
| POST   | `/api/cards?ifExists=fail`                 | Create only; 409 with `existingId` if the phrase exists (used by the Add form)                    |
| PUT    | `/api/cards/:id`                           | Replace a card's content, keeping SRS state. 409 if another card has the new phrase               |
| DELETE | `/api/cards/:id`                           | Delete a card                                                                                     |
| GET    | `/api/cards/due?today=YYYY-MM-DD[&topic=]` | Cards due on or before `today`, oldest first                                                      |
| GET    | `/api/cards[?topic=]`                      | All cards, optionally one topic                                                                   |
| GET    | `/api/cards/:id`                           | One card                                                                                          |
| POST   | `/api/cards/:id/review`                    | `{ "grade": 0 \| 3 \| 4 \| 5, "today": "YYYY-MM-DD" }` → runs SM-2, returns the new schedule and today's progress |
| POST   | `/api/activity`                            | `{ "cardId", "kind": "warmup" \| "speak", "today" }`: counts practice toward the daily goal          |
| GET    | `/api/progress?today=YYYY-MM-DD`           | Today's goal and streak, longest streak, freezes and a 182-day calendar                           |
| GET    | `/api/settings`                            | Daily goal, time zone and reminder window, plus whether reminders work on this host                |
| PUT    | `/api/settings`                            | Replace those settings                                                                            |
| GET    | `/api/push/key`                            | The VAPID public key (created on first call)                                                      |
| POST   | `/api/push/subscriptions`                  | Register a device: the browser's `PushSubscription.toJSON()`                                      |
| DELETE | `/api/push/subscriptions`                  | `{ "endpoint" }`: forget a device                                                                 |
| POST   | `/api/push/test`                           | Send a test notification to every registered device                                               |
| GET    | `/api/connector`                           | The connector URL for the Connect page (or why it's off). Needs the bearer token                  |
| GET    | `/api/health`                              | Liveness check                                                                                    |
| POST   | `/api/mcp/<MCP_URL_KEY>`                   | MCP Streamable HTTP endpoint (stateless) for chat-app connectors. No bearer token; 404 if off     |

Errors: `{ "success": false, "error": "<code>", "message": "<text>" }` with 400, 401, 404, 409, 429 or 500.

## Security

- One secret, `APP_SYNC_SECRET` (at least 32 random bytes), protects a deployment. Never commit it.
- A separate key, `MCP_URL_KEY` (at least 32 characters), turns on the connector endpoint. It only allows saving cards (one or in bulk), so a leaked connector URL can't read or delete your library. URLs show up in request logs, so rotate the key if you share logs.
- Tokens and the MCP key are compared in constant time.
- The web app keeps the secret in `localStorage`. A strict Content-Security-Policy (no inline scripts, `connect-src 'self'`) is sent by both hosts.
- On Cloudflare, `/api/*` is rate-limited to 60 requests per minute per IP.
- Recordings never leave the device.
- The VAPID private key for push lives in the database next to your cards. Notifications are end-to-end encrypted to each device, so the push services (Google, Apple, Mozilla) can't read them.

## Access note

Use a custom domain in production. Shared subdomains (`*.workers.dev`, `*.pages.dev`, `*.vercel.app`) are more likely to be blocked by network filtering in some countries.
