# mudae-watcher

<p align="center">
  <img src="assets/logo.png" alt="mudae-watcher logo" width="200">
</p>

A Discord bot + website that gives our server a friendlier way to browse everyone's
[Mudae](https://mudae.fandom.com/wiki/Mudae_Wiki) collections, instead of scrolling through `$mm`,
`$im` and friends in Discord.

> Status: early scaffold. The bot records Mudae claims and registers the guilds it is in with the
> worker. The website lets you log in with Discord and lists your servers; a server's page shows your claimed characters there.

## Goals

- **See collections at a glance**: browse each member's claimed characters, with images, series and
  kakera value, in a searchable, sortable web UI.
- **Compare and discover**: who owns which character, wishlist overlaps, server-wide stats.
- **Zero extra effort for players**: the bot passively watches Mudae's messages in the server, so
  people keep playing normally and the website stays up to date.
- **Cheap and low-maintenance**: a single small Node process for the bot, everything else on
  Cloudflare's free tier.

### Non-goals

- Replacing or automating Mudae itself (no auto-rolling, claiming or anything against Mudae/Discord
  rules).
- Supporting servers other than ours (for now).

## Architecture

```
            Discord gateway                       HTTPS (authenticated)                     /api + SPA
 Mudae  ──────────────────────►  apps/bot  ───────────────────────────►  apps/worker  ◄────────────  Browser
 (posts claims, $mm, ...)        Node.js 26                  /api/bot    Cloudflare Worker             (apps/web,
                                 discord.js                              API + static assets            React)
                                 parses Mudae embeds                     Durable Objects (SQLite)
```

- **`apps/bot`**: a long-running Node.js process using [discord.js](https://discord.js.org). It needs a
  persistent gateway connection, so it can't live on Workers. It will parse Mudae messages/embeds and
  send structured updates to the worker.
- **`apps/worker`**: a [Cloudflare Worker](https://developers.cloudflare.com/workers/) managed with
  the `cf` CLI. It exposes the API the bot writes to (`/api/bot`), the API the website reads from (`/api`),
  and serves the website's build as [static assets](https://developers.cloudflare.com/workers/static-assets/)
  in single-page-application mode.
- **`apps/web`**: the website, a React single-page app built with Vite. Users log in with Discord
  (OAuth2, `identify` + `guilds` scopes) and see the servers they are in. Visitors first get a short
  animated intro: character rolls fill the background and a magnifying glass finds a claim, a wish
  and some kakera before the login button appears.
- **`packages/*`**: shared, runtime-agnostic TypeScript (Mudae data types, parsers, validation
  schemas, API contracts). `@mudae-watcher/service-contract` holds the zod schemas for the
  bot ↔ worker API, `@mudae-watcher/api-contract` the ones for the website ↔ worker API.

## Repository layout

```
mudae-watcher/
├── apps/
│   ├── bot/                  # @mudae-watcher/bot    — Discord bot (Node.js + discord.js)
│   │   └── src/index.ts
│   ├── web/                  # @mudae-watcher/web    — website (React SPA, Vite), served by the worker
│   │   ├── src/main.tsx
│   │   └── vite.config.ts
│   └── worker/               # @mudae-watcher/worker — Cloudflare Worker (Vite + Cloudflare plugin)
│       ├── src/index.ts
│       ├── vite.config.ts
│       └── cloudflare.config.ts        # worker config: bindings, Durable Objects, environments
├── packages/
│   ├── api-contract/         # @mudae-watcher/api-contract     — zod schemas for the website ↔ worker API
│   ├── mudae-commands/       # @mudae-watcher/mudae-commands   — writes the Mudae commands people copy or get sent
│   ├── service-contract/     # @mudae-watcher/service-contract — zod schemas for the bot ↔ worker API
│   └── tools/                # @mudae-watcher/tools            — Node.js maintenance scripts (seed-ndjson-generator, upload-catalog)
├── assets/                   # logo.png (bot avatar / site icon)
├── vite.config.ts            # Vite+ config: oxfmt, oxlint, task runner
├── tsconfig.base.json        # shared strict compiler options
├── pnpm-workspace.yaml       # workspaces + dependency catalog
├── AGENTS.md                 # instructions for AI coding agents
└── README.md
```

## Tech stack

- **TypeScript 7** in strict mode (plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, ...).
- **[Vite+](https://viteplus.dev)** (`vp`) as the unified toolchain: Oxfmt (format), Oxlint
  (type-aware lint + type checking via tsrs), Vitest (tests), Vite Task (monorepo task runner with
  caching).
- **pnpm 12** workspaces with a dependency catalog.
- **Node.js 26** for the bot, running `.ts` directly via Node's built-in type stripping.
- **discord.js 14** and the **[Cloudflare CLI](https://developers.cloudflare.com/cf/)** (`cf`).
- **React 19**, **TanStack Router** (file-based routing) and **TanStack Query 5** for the website.

## Getting started

Prerequisites: the [Vite+ CLI](https://viteplus.dev/guide/) (`vp`). It installs the pinned Node.js and
pnpm versions for you.

```bash
vp install            # install dependencies
vp run ready          # format check, lint, type-check, tests, builds
```

### Bot

```bash
vp run @mudae-watcher/bot#dev          # .env.local, node --watch (restarts on changes)
vp run @mudae-watcher/bot#start:local  # .env.local: against the local worker (`vp dev`)
vp run @mudae-watcher/bot#start:dev    # .env.dev: against the remote dev worker
vp run @mudae-watcher/bot#start        # .env (optional) / process environment: production
```

Each script reads its own git-ignored env file in `apps/bot`. Copy `apps/bot/.env.example` to
`.env.local` and/or `.env.dev` and set `DISCORD_TOKEN`, `SERVICE_URL` and `SERVICE_API_TOKEN` for that
target; `MUDAE_BOT_ID` is already filled in with Mudae's user ID.

On startup the bot fetches the worker's guild registrations and reconciles them with the guilds it is
in (registering new ones, removing ones it left), then keeps them up to date as it joins and leaves
guilds.

In the Discord developer portal, enable the **Message Content** privileged intent for the bot
application. The bot watches Mudae's roll messages and, when one is claimed, finds the guild member
whose username Mudae shows in "Belongs to …" and stores the claim in the worker. A character missing from the worker's
catalog is not recorded. The bot stays silent about what it recorded and only replies to Mudae's message when
it could not record it, so it needs the **Embed Links** permission in the channels Mudae is used in.

It also follows characters that change hands: a `$divorce` removes the
character from its owner's collection, a `$give` moves the characters to the recipient and a `$trade`
swaps both sides. Mudae names characters only by name, so only characters the bot has already seen
claimed are tracked; the bot replies with the names it could not match.

#### Docker

`vp run @mudae-watcher/bot#build` bundles the bot with `vp pack` into `apps/bot/dist/index.mjs` (the
workspace packages are inlined; npm dependencies stay external). `apps/bot/Dockerfile` builds that bundle
with the Vite+ image and runs it on the project's pinned Node.js in a slim Debian image, next to the
production dependencies only: `vp run @mudae-watcher/bot#docker:build` tags it `mudae-watcher-bot:latest`
(or run `docker build -f apps/bot/Dockerfile .` from the repository root). Pass the configuration as environment variables, e.g.
`docker run --init --env-file apps/bot/.env mudae-watcher-bot`.

`vp run @mudae-watcher/bot#deploy` builds that image, copies it to a server over SSH (`docker save | ssh … docker load`)
and replaces the bot's container there (`--restart unless-stopped`). The server needs Docker, and your SSH
user runs it with `sudo`: the script asks for the sudo password once, unless sudo needs none. The bot's env
file is streamed to `docker run` over SSH, so the server keeps no copy of it. Set:

| Variable           | Default                    | Meaning                                                         |
| ------------------ | -------------------------- | --------------------------------------------------------------- |
| `DEPLOY_HOST`      | (required)                 | SSH destination, e.g. `pi@192.168.1.10` or `ssh://pi@host:2222` |
| `DEPLOY_PLATFORM`  | `linux/arm64`              | Image platform, e.g. `linux/amd64` for an x86 server            |
| `DEPLOY_IMAGE`     | `mudae-watcher-bot:latest` | Image name and tag                                              |
| `DEPLOY_CONTAINER` | `mudae-watcher-bot`        | Container name on the server                                    |
| `DEPLOY_ENV_FILE`  | `apps/bot/.env`            | Local bot env file passed to the container                      |

```bash
DEPLOY_HOST=pi@192.168.1.10 vp run @mudae-watcher/bot#deploy
ssh pi@192.168.1.10 sudo docker logs --follow mudae-watcher-bot
```

### Worker

```bash
vp run @mudae-watcher/worker#dev         # builds the website, then the local worker on http://localhost:8787
vp run @mudae-watcher/worker#deploy:dev  # build the website, deploy the dev environment (requires `vp exec cf auth login` in apps/worker)
vp run @mudae-watcher/worker#deploy      # build the website, deploy the production environment
vp run cf-typegen                        # generate the worker's types (`vp run ready` does it too)
```

The worker's environments are defined in `apps/worker/cloudflare.config.ts` and exposed to the code as the
`ENVIRONMENT` var. Each deployed environment is a separate Worker with its own Durable Object storage
and secrets:

| `ENVIRONMENT` | Mode         | Worker name         | Run / deploy                              | API token               | Discord OAuth2                |
| ------------- | ------------ | ------------------- | ----------------------------------------- | ----------------------- | ----------------------------- |
| `local`       | any other    | (not deployed)      | `vp run @mudae-watcher/worker#dev`        | the literal `undefined` | `apps/worker/.dev.vars`       |
| `dev`         | `dev`        | `mudae-watcher-dev` | `vp run @mudae-watcher/worker#deploy:dev` | `API_TOKEN` secret      | `DISCORD_CLIENT_ID`/`_SECRET` |
| `production`  | `production` | `mudae-watcher`     | `vp run @mudae-watcher/worker#deploy`     | `API_TOKEN` secret      | `DISCORD_CLIENT_ID`/`_SECRET` |

Locally no secrets are needed: the bot authenticates with `SERVICE_API_TOKEN=undefined`. For deployed
environments, put the token (e.g. `openssl rand -hex 32`) as `API_TOKEN` in `apps/worker/.dev.vars.dev`
or `apps/worker/.dev.vars.production` (git-ignored), which `deploy:dev` and `deploy` upload as secrets. To point a local bot at the remote dev environment, set `SERVICE_URL` to its
`workers.dev` URL and `SERVICE_API_TOKEN` to the dev token in `apps/bot/.env.dev`, then run
`vp run @mudae-watcher/bot#start:dev`.

The bot service API lives under `/api/bot`; every route there requires
`Authorization: Bearer <API_TOKEN>`:

| Route                                      | Description                                          |
| ------------------------------------------ | ---------------------------------------------------- |
| `GET /api/bot/registrations`               | List the guilds the bot is registered in             |
| `POST /api/bot/registrations`              | Register `{ "guildId": "..." }` (idempotent)         |
| `DELETE /api/bot/registrations/:guildId`   | Unregister a guild (`{ "removed": false }` if not)   |
| `POST /api/bot/guilds/:guildId/claims`     | Store a claim of a character the catalog has         |
| `POST /api/bot/guilds/:guildId/divorces`   | Remove a divorced character from its owner           |
| `POST /api/bot/guilds/:guildId/gifts`      | Move the given characters to the recipient           |
| `POST /api/bot/guilds/:guildId/page-gifts` | Move whole `$mm` pages of the giver to the recipient |
| `POST /api/bot/guilds/:guildId/trades`     | Swap the characters of a trade's two sides           |
| `POST /api/bot/guilds/:guildId/rolls`      | Log a batch of rolls                                 |

Registrations live in the `Registrations` Durable Object's SQLite storage. Mudae's characters live
once, for every guild, in the `characters` table of the global `Catalog` Durable Object's SQLite
storage, which the other Durable Objects read through its RPC methods (`getCharacter`,
`getCharacters`, `findByUniqueNames`): `character_id`, `name` (the character's name, e.g. `Rem`),
`unique_name` (Mudae's unique name, with the series tag in braces when characters share a name, e.g.
`Rem {DN}`; it is unique and what every name from Mudae is matched by), `series`, `gender` (`female`, `male` or `other`; null until
the character is imported again) and `image_url`. The data comes from a mudae.net scrape, which
`vp run @mudae-watcher/tools#seed-ndjson-generator -- --characters <characters.json> --series <series.json> --out <characters.ndjson>`
turns into NDJSON, one character per line, which the admin's `POST /api/admin/catalog/characters` loads
into the `Catalog` (see below). Each guild
also gets its own `Guild` Durable Object (named after the guild ID) that stores in SQLite `users` (the
members who play Mudae) and `claims` (which member claimed which character of the catalog).

### Website

The website is `apps/web`. In production the worker serves its build (`apps/web/dist`) and the API from
the same origin. In development, Vite serves the site with hot reload on http://localhost:5173 and
proxies `/api` to the local worker on port 8787:

```bash
vp run dev                              # everything, then open http://localhost:5173
vp run @mudae-watcher/web#dev           # only the Vite dev server (needs the worker running)
```

Logging in needs a Discord application (the bot's one works):

1. In the [developer portal](https://discord.com/developers/applications), open the application's
   **OAuth2** page and add the redirect URIs you use: `http://localhost:5173/api/auth/callback` for
   local development, `https://<worker domain>/api/auth/callback` for each deployed environment.
2. Locally, copy `apps/worker/.dev.vars.example` to `apps/worker/.dev.vars` and fill in the client ID
   and secret. For deployed environments, put them in `apps/worker/.dev.vars.dev` and
   `apps/worker/.dev.vars.production`, which the deploy scripts upload.
3. Adding members the bot hasn't seen play asks the running bot for the server's members: turn on
   **Bot > Privileged Gateway Intents > Server Members Intent** for its application.
4. Announcing trades needs the bot to have View Channel, Send Messages and Embed Links in the channel a
   server's admin chooses in the Server Config tab. For a thread, it needs Send Messages in Threads in
   place of Send Messages.

After login the worker keeps the Discord tokens in a server-side session (the `Sessions` Durable
Object) and gives the browser only an `HttpOnly` session cookie; it refreshes the access token before
it expires and uses it to read the user's profile and server list from Discord. The website API lives
under `/api`:

| Route                                              | Description                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /api/auth/login`                              | Redirects to Discord, or to the dashboard while logged in         |
| `GET /api/auth/callback`                           | Discord redirects back here; starts a session, opens `/dashboard` |
| `POST /api/auth/logout`                            | Ends the session and clears its cookie                            |
| `GET /api/me`                                      | The logged-in user (`401` when logged out)                        |
| `GET /api/guilds`                                  | The user's servers, registered (watched) ones first, then by name |
| `GET /api/guilds/:guildId/collection`              | The user's claimed characters in a registered server              |
| `GET /api/guilds/:guildId/addable-members`         | The server's members the bot hasn't seen play (admins only)       |
| `POST /api/guilds/:guildId/members`                | Adds one of them (`{ userId }`, admins only)                      |
| `GET /api/guilds/:guildId/trades`                  | The user's trades and open trading rooms, and the trade channel   |
| `POST /api/guilds/:guildId/trades`                 | Creates a trade offer (`{ partnerId, gives, wants }`)             |
| `GET /api/guilds/:guildId/trades/:tradeId`         | A trade, for anyone in the server                                 |
| `POST /api/guilds/:guildId/trades/:tradeId/cancel` | Cancels an open trade, for either of its two members              |
| `POST /api/guilds/:guildId/trading-rooms`          | Opens a trading room (`{ partnerId }`)                            |
| `GET /api/guilds/:guildId/trading-rooms/:roomId`   | A room, for its two members; `/socket` follows it live            |
| `GET /api/guilds/:guildId/trade-channels`          | The channels and threads the bot can post in (admins only)        |
| `GET /api/guilds/:guildId/trade-channel`           | The channel trades are announced in (admins only)                 |
| `PUT /api/guilds/:guildId/trade-channel`           | Chooses where trades are announced (`{ channelId }`, admins only) |
| `GET /api/health`                                  | Liveness check                                                    |

The admin API answers only the hardcoded admin's Discord account (`ADMIN_USER_ID` in
`apps/worker/src/routes/admin.ts`) and is a 404 for everyone else. `POST /api/admin/catalog/characters`
streams an `application/x-ndjson` body of catalog characters into the `Catalog` (upserted 500 at a
time) and answers `{ imported, total }`. It authenticates with the website's session cookie, so copy
it from the browser after logging in (`__Host-session` when deployed, `session` on localhost):

```bash
curl -X POST https://<worker domain>/api/admin/catalog/characters \
  -H 'content-type: application/x-ndjson' \
  -H 'cookie: __Host-session=<session id>' \
  --data-binary @characters.ndjson
```

or, for a whole seed, with the session in `MUDAE_WATCHER_SESSION` (or `--session`), 5000 lines per
request (`--batch-size` changes it) so none runs out of CPU time:

```bash
vp run @mudae-watcher/tools#upload-catalog -- --file characters.ndjson --url https://<worker domain>
```

Page navigations to any other path that is not a file of the build get `index.html`, so client-side
routes such as `/dashboard` and `/servers/:guildId` work on reload.

### Everything at once

```bash
vp run dev        # runs every app's dev script in parallel
```

## Development workflow

| Command          | What it does                                                        |
| ---------------- | ------------------------------------------------------------------- |
| `vp check`       | Format check + lint + type-check the whole repo                     |
| `vp check --fix` | Same, applying formatter and safe lint fixes                        |
| `vp run -r test` | Run tests in every package                                          |
| `vp run ready`   | Everything CI would run; must pass before committing / opening a PR |

## Roadmap

- [ ] Shared package with Mudae domain types (character, series, kakera, owner)
- [x] Bot: record claimed rolls in the worker
- [x] Bot: follow divorces, gifts and trades
- [x] Bot + worker: log every roll, claim, gift, trade and divorce per server
- [x] Bot + website: sync a collection from the user's `$mmkm`, names matched in the catalog (partial
      syncs list the names not found; the collection fills up live)
- [x] Bot + website: each character's kakera value per server, from claims and `$mmkm` syncs, with when
      it was seen; sort and filter collections by it
- [ ] Bot: check the `$mmkm` parser against real harems; parse `$im` embeds
- [x] Worker: authenticated API + guild registrations (Durable Object SQLite)
- [x] Worker: per-guild storage for users and claims (Durable Object SQLite)
- [x] Worker: one catalog of Mudae's characters for every guild (Durable Object SQLite)
- [ ] Worker: ingest API for Mudae data
- [x] Website: Discord login and server list
- [x] Website: your own collection on each server's page (placeholder card art)
- [x] Website: each server's logs of rolls, claims, gifts, trades and divorces
- [x] Website: browse the whole catalog, with what each server has claimed
- [x] Website + bot: trade offers and live trading, announced on Discord and completed once
      Mudae makes them
- [ ] Bot: check the `$trade` commands it writes against real Mudae replies
- [ ] Website: other members' collections, search, filters, server stats
- [ ] Deploy the bot (small VPS / container) and the worker (Cloudflare)
