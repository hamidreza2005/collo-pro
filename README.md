# collo-pro

Turn the vocabulary you discuss with an AI chat into cloze cards and speaking drills, scheduled with spaced repetition. Built for IELTS candidates aiming for Band 7.5–9.0.

You ask an MCP-capable chat client (Claude Desktop, Cursor) about a phrase. The model explains it and calls the local `save_ielts_card` tool, which sends a card to **your own** deployment. The web app then quizzes you on it.

- **Review** — cloze cards with SM-2 scheduling, multi-blank support and keyboard shortcuts
- **Speaking** — 10-second prep, 60-second recording, playback. Audio stays in your browser (IndexedDB, last 3 per card)
- **Warm-up** — go through one IELTS topic outside the schedule, without changing it
- **Self-hosted** — one learner per deployment, free tier, no paid AI API

```
Chat client ──tool call──▶ collo-pro-mcp (local) ──POST /api/cards──▶ Worker (Hono API + SPA) ──▶ D1
                                                                  ▲
                                         Browser (review, speaking)┘     recordings ──▶ IndexedDB
```

## Repository

| Path                       | What it is                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `packages/core`            | SM-2, cloze parser, answer check, Zod schemas, `CardRepo` interface. No platform imports                         |
| `packages/db`              | Drizzle schema, migrations, `makeDrizzleRepo(db)` for D1 and libSQL/Turso                                        |
| `apps/api`                 | `makeApp(deps)` Hono app + Cloudflare entry (`src/entry.cloudflare.ts`) and Vercel entry (`src/entry.vercel.ts`) |
| `apps/web`                 | Vite + React + Tailwind SPA                                                                                      |
| `apps/mcp`                 | `collo-pro-mcp`, the stdio MCP server published to npm                                                           |
| `scripts/build-vercel.mjs` | Builds a Vercel deployment with the Build Output API                                                             |

## Local development

Needs Node 22+ and pnpm.

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate:local
pnpm dev
```

`pnpm dev` runs `wrangler dev` (API + built SPA on http://localhost:8787) and Vite with hot reload on http://localhost:5173 (proxies `/api` to the Worker). The local secret is in `.dev.vars`.

```bash
pnpm test        # unit + API + MCP tests
pnpm typecheck
pnpm lint
```

After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a new migration.

## Deploy to Cloudflare (recommended)

One Worker serves the SPA as static assets and handles `/api/*`. Same origin, so no CORS. The Workers free plan allows commercial use.

```bash
cd apps/api
npx wrangler login
npx wrangler d1 create collo-pro          # copy the database_id into wrangler.jsonc
npx wrangler d1 migrations apply collo-pro --remote
openssl rand -base64 32                   # your APP_SYNC_SECRET
npx wrangler secret put APP_SYNC_SECRET
npx wrangler deploy                       # builds the web app first
```

Then add a custom domain to the Worker in the Cloudflare dashboard. You can also connect the repo with **Workers Builds** (root directory `apps/api`) so each push deploys.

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
3. Set `TURSO_URL`, `TURSO_TOKEN` and `APP_SYNC_SECRET` as environment variables and deploy.

Each deployment has its own database. If one database must serve both hosts, use Turso on both.

## Split deployment (frontend and API on different origins)

- Build the web app with `VITE_API_URL=https://api.yourdomain.com` and deploy `apps/web/dist` (for example to Cloudflare Pages). Add the API origin to `connect-src` in `apps/web/public/_headers`.
- Deploy the API Worker and set `ALLOWED_ORIGIN=https://app.yourdomain.com` (a Worker variable), which turns on CORS for that origin only.

## Connect your chat client

See [apps/mcp/README.md](apps/mcp/README.md) for the MCP config and the suggested custom instruction. Use your deployment URL as `COLLO_API_URL` and your `APP_SYNC_SECRET` as `COLLO_SYNC_SECRET`.

## API

Every route is under `/api` and needs `Authorization: Bearer <APP_SYNC_SECRET>`, except `/api/health`.

| Method | Path                                       | Purpose                                                                                           |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| POST   | `/api/cards`                               | Create a card (201), or update it if the phrase exists, keeping SRS state (200). Optional `today` |
| GET    | `/api/cards/due?today=YYYY-MM-DD[&topic=]` | Cards due on or before `today`, oldest first                                                      |
| GET    | `/api/cards[?topic=]`                      | All cards, optionally one topic                                                                   |
| GET    | `/api/cards/:id`                           | One card                                                                                          |
| POST   | `/api/cards/:id/review`                    | `{ "grade": 0 \| 3 \| 4 \| 5, "today": "YYYY-MM-DD" }` → runs SM-2, returns the new schedule      |
| GET    | `/api/health`                              | Liveness check                                                                                    |

Errors: `{ "success": false, "error": "<code>", "message": "<text>" }` with 400, 401, 404, 429 or 500.

## Security

- One secret, `APP_SYNC_SECRET` (at least 32 random bytes), protects a deployment. Never commit it.
- Tokens are compared in constant time (Hono `bearerAuth`).
- The web app keeps the secret in `localStorage`. A strict Content-Security-Policy (no inline scripts, `connect-src 'self'`) is sent by both hosts.
- On Cloudflare, `/api/*` is rate-limited to 60 requests per minute per IP.
- Recordings never leave the device.

## Access note

Use a custom domain in production. Shared subdomains (`*.workers.dev`, `*.pages.dev`, `*.vercel.app`) are more likely to be blocked by network filtering in some countries.
