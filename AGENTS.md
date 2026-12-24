# AGENTS.md

Instructions for AI coding agents (and humans) working in this repository.

## Project

**mudae-watcher** gives our Discord server a friendlier way to browse each member's
[Mudae](https://mudae.fandom.com/wiki/Mudae_Wiki) collection (claimed characters, kakera, wishlists, ...)
than running Mudae commands in Discord.

It has two deployables:

| App         | Path               | Runtime                     | Role                                                                                                                       |
| ----------- | ------------------ | --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Discord bot | `apps/bot`         | Node.js 26 (long-running)   | Connects to the Discord gateway, observes Mudae messages/embeds, pushes data to the worker                                 |
| Worker      | `apps/worker`      | Cloudflare Workers (Vite)   | HTTP APIs (`/api`, `/api/bot`) + serves the website's build as static assets                                               |
| Website     | `apps/web`         | Browser (React SPA, Vite)   | Discord login, the user's servers, (later) collections; built into `apps/web/dist`                                         |
| Shared code | `packages/*`       | Runtime-agnostic TypeScript | Types, schemas and parsers shared by the apps (`*-contract`: worker API zod schemas; `character-search`; `mudae-commands`) |
| Tools       | `packages/tools`   | Node.js 26 (CLI)            | Maintenance scripts run with `vp run @mudae-watcher/tools#<script>`; never imported by the apps                            |
| Scraper     | `packages/scraper` | Node.js 26 (CLI, Puppeteer) | Scrapes mudae.net's characters and series (`vp run @mudae-watcher/scraper#scrape`); never imported by the apps             |

The bot runs its `.ts` sources directly in development (`dev`, `start*`); for production, `vp pack`
(`apps/bot/vite.config.ts`) bundles it with the workspace packages into `dist/index.mjs`, which
`apps/bot/Dockerfile` runs on the pinned Node.js with only the production dependencies
(`scripts/deploy.sh` ships that image to a server over SSH, with `--restart unless-stopped`).
The bot relies on that restart: what it cannot recover from ends the process (`exitForRestart` in
`src/bot.ts`). Requests to the worker time out after 15s and retry transient failures (unreachable,
timed out, 5xx, 408, 429) with backoff (`src/retry.ts`, policies in `src/api-service.ts`):
registrations for about two minutes and then exit, a Mudae message's request or a batch of rolls a few times and then
only log, and a trade or a gift of `$mm` pages never, since one applied twice swaps the characters back
or gives the next page too. The sync socket
exits after ten reconnects in a row that never opened, and an unrecoverable gateway close
(`ShardDisconnect`) exits too; discord.js reconnects the gateway on its own otherwise.

The bot cannot run on Workers because it needs a persistent gateway WebSocket; the worker is stateless
HTTP. Anything both sides need (Mudae data types, validation schemas, API contracts) belongs in a
`packages/*` workspace package, never copy-pasted between apps.

Current state: the bot records Mudae claims and syncs the guilds it is in to the worker, which stores
them in the `Registrations` Durable Object (SQLite). Mudae's characters (ID, name, Mudae's unique
name, series, gender, image URL) live once, for every guild, in the `characters` table of the global `Catalog`
Durable Object's SQLite storage (`src/catalog/catalog.ts`, addressed through its `catalog()`).
Other Durable Objects read it through its RPC methods (`getCharacter`, `getCharacters`,
`findByUniqueNames`); its schema changes are append-only `MIGRATIONS` like `Guild`'s.
`@mudae-watcher/scraper#scrape` scrapes mudae.net in a headless Chrome (its `README.md` explains the
rate limit, resuming and the output shape); it skips adult characters and series unless
`--session` gives it a mudae.net session with adult content enabled, saved by
`@mudae-watcher/scraper#login` (a browser window to log in by hand, since mudae.net only shows those
to such users).
`@mudae-watcher/tools#seed-ndjson-generator` turns a mudae.net scrape (`--characters`, `--series`)
into `characters.ndjson`, one character per line with the table's fields (`id`, `name`,
`uniqueName`, `series`, `gender`, `imageUrl`; the import maps `id` to the catalog's `characterId`). The tool
is a single file (`src/seed-ndjson-generator/index.ts`) that prints errors in red and warnings in
yellow; `--strict` treats warnings as errors. Every character has an image (its first on mudae.net): the
tool skips one without any, the import requires it and `image_url` is `NOT NULL`. The
same goes for its `gender` (`female`, `male` or `other`; the tool lowercases mudae.net's), except that the column
is null for characters not imported since it was added. Every character
must also carry Mudae's unique name (`uniqueName`) in the scrape: the tool never infers one, and a
character without it is an error, so nothing is written. The admin API's `POST /api/admin/catalog/characters` takes that
file as an `application/x-ndjson` body and reads it as a stream (`src/catalog/import.ts`, pure and
tested): it checks each line with `ImportedCharacter` and upserts 500 at a time with the
Catalog's `upsertCharacters` (rows that did not change are not rewritten, and one whose gender or image changed
leaves the indexes alone, since writing too much at once hits the storage timeout), waiting for each batch
before reading on, so memory stays at about one batch. It stops at the first invalid line or failed
batch, keeping the batches before it, and the error names the line(s).
`@mudae-watcher/tools#upload-catalog` uploads that file (`--file`) to the worker at `--url`, 5000 lines per request (`--batch-size`)
(a request that saved the whole file ran out of CPU time; `limits` in `cloudflare.config.ts` also allows the most, 5 minutes),
with the admin's session cookie value from `--session` or `MUDAE_WATCHER_SESSION`. Upserts never remove a
character, and a unique name another character already has fails its batch. The admin API is its
own router in `src/routes/admin.ts`, mounted under `/api/admin` in `src/index.ts`, with the website's
login (`requireLogin`) and its own check that the user is `ADMIN_USER_ID` there (a hardcoded Discord
user ID); anyone else gets a 404. `name` is the character's name, shown on the website; `unique_name` is
Mudae's unique name, where characters that share a name carry their series tag in braces ("Rem {DN}").
Every name from Mudae (claims aside, which carry the ID) is matched by `unique_name`, which is unique
and whose `NOCASE` collation makes lookups ignore ASCII case.
The website's Catalog tab reads the whole catalog a page at a time
(`GET /api/guilds/:guildId/catalog`): `Guild.browseCatalog` asks `Catalog.browse` for the page and adds
what the guild claimed of it. Only the guild knows its claims, so to filter by them (`claimed`) it sends
their IDs along (`CharacterFilter`), and to sort by kakera or owner the values it knows (`SortValues`: the
kakera, or the owner's place in the members by name); the characters without one come last, by name. A search first takes at most 10,000 candidates from `character_search`, an
FTS5 trigram index that triggers keep in step with `characters` (any three letters in common, so
typos pass; shorter searches use `LIKE`), then picks and ranks them with the fuzzy search collections use
(`searchCharacters` in `packages/character-search`). `GET /api/catalog/series` finds the series to
filter by, from counts the DO keeps in memory until the next upsert (`src/catalog/browse.ts`, pure and tested).
Until then it also remembers the last searches' matches and each series filter's total (`src/catalog/recent.ts`),
but nothing that depends on a guild's claims, and stores the count of every gender's characters in its KV storage,
since counting reads (and bills) every row.
A SQLite statement binds at most 100 parameters, so many IDs or names travel as one JSON array read
with `json_each`. Each guild's own data lives in its `Guild` Durable Object
(`src/guilds/guild.ts`, addressed by guild ID through its `guild()`): a `users` table of the
members who play Mudae and a `claims` table (character ID, owner, claim time, kakera value and when
it was seen) saying who claimed which character. A guild never copies character details; it joins its
claims with the catalog when it reads them. A character's kakera value differs between guilds and
changes all the time, so a guild only stores the value Mudae last showed and when (`kakera`,
`last_updated_at`, null until seen): a claim stores the roll's value, a sync each `$mmkm` line's
(a line without one keeps the stored value), and divorces, gifts and trades leave it alone. A claimed character the catalog no longer has is left out of the collection. Its schema changes
are append-only entries of `MIGRATIONS`, applied once per guild on startup by `migrate`
(`src/migrations.ts`, which the constructor runs in `blockConcurrencyWhile`, tracked in `schema_migrations`), like the
`Sessions` and `Syncs` tables; never edit an applied one. When the bot sees a claim, it resolves the "Belongs
to" username to a guild member (`src/members.ts`) and posts the character ID and the roll's kakera
value to `POST /api/bot/guilds/:guildId/claims`. A character the catalog has is saved with its member in one
transaction (`status: "claimed"`); one it lacks is not recorded (`status: "unknown-character"`), and
the bot replies that the claim was not watched.
A claim is Mudae editing a roll it posted unclaimed to add the "Belongs to" footer
(`src/roll-tracker.ts`): a roll of a character someone already has carries that footer from the start,
so its later edits (its kakera button) are not claims, and nor are edits of rolls the bot never saw.
The bot also follows characters changing hands (`src/mudae/ownership.ts`): a divorce ("… and
<username> are now divorced.") removes the character from that member, a gift ("… given to
<@id>") moves the characters to the recipient and a trade ("The exchange is over: … vs …") swaps
the two sides. A gift of whole `$mm` pages ("Harem page(s) n°1, 2 given to <@id>") names neither the
characters nor the giver: `src/page-gift-tracker.ts` takes the giver from the confirmation Mudae
asked for just before ("<@id>, <username> wants to give you …"), and `planPageGift` takes the
characters by position from the giver's claims in claim order, 15 to a page (`HAREM_PAGE_SIZE`).
That is only as right as the giver's stored collection: a character missing from it, or a harem
reordered since the last sync, shifts the pages. A gift whose giver the bot cannot tell (it missed the
confirmation, or two members offered the same pages) moves nothing, and the bot's reply asks for a sync.
Characters that change hands are dated after their new owner's last claim, in the order given
(`Guild.moveClaim`), since Mudae adds them to the end of that harem.
Every roll, claim, gift, trade and divorce is also kept for good in the `Guild`'s `events` table
(`src/guilds/events.ts`), one row per character: `kind`, `at`, `user_id` (who rolled, claimed, divorced or gave it),
`target_id` (who received it), `character_id` and `kakera` (rolls and claims only). The worker logs a change of hands or a claim in the
transaction that applies it, since only the guild knows the previous owners; names the catalog has count even when
the guild never saw the character claimed, and a member it cannot tell is null. The characters of one trade share
its `at`. Every record request carries `at`, when Mudae said it (`happenedAt` in the bot), and an event is unique by character, `at` and
kind, so a request sent again adds nothing. `GET /api/guilds/:guildId/logs` lists them for the server's members, newest first
(`EventLog.page`): about `EVENTS_PAGE` rows at a time, plus the rest of the oldest moment, so a page never splits a trade
or a gift, and `before` continues from there. `groupEvents` then puts the characters of one trade or gift in one entry. `events_kind` is
a partial index without rolls (most of the rows), so filtering by another kind must also say `kind <> 'roll'`.
`search` keeps the events where every word is in the name of a member, or in the name or series of a character: `searchWords` and
`matchesWord` (`packages/character-search`) say what a match is, for the worker and for the website's live events alike, and a word
of one or two letters only matches the start of a name. The guild asks the catalog for each word's character IDs (`Catalog.findIdsByWords`).
A trade or gift with one matching character is listed whole.
`GET /api/guilds/:guildId/logs/socket` is a hibernating WebSocket to the `Guild`, for the server's members on this website only:
after recording events, `Guild.broadcastEvents` sends them as one `entries` message (`LogEvent`), in the shape the list has.
Whoever rolls is saved in `users`, so they have a name in the logs and appear in the member picker.
Rolls have no request of their own: `src/roll-batcher.ts` sends each guild's together
(`POST /api/bot/guilds/:guildId/rolls`), 5 seconds after the first or once 100 wait, and SIGTERM sends the rest before the
bot exits. Mudae's embed does not say who rolled: a slash command's message does (`interactionMetadata`), and otherwise
`src/roller-tracker.ts` takes the oldest unanswered roll command of that channel, dropping the one Mudae refuses for lack of rolls.
The commands and that refusal's wording (`src/mudae/roll-command.ts`) are not checked against real samples yet.
Otherwise Mudae names characters, only by their unique name, so the guild looks the names up in the catalog,
keeps the characters someone in the guild claimed, and the worker's `planDivorce`/`planGift`/
`planTrade` (`src/guilds/ownership.ts`, pure and tested) match those by name and leave a name that matches
none, or several, alone, reporting it as `unknown`. A trade side's characters go to the owner of the
other side's; when that owner is unknown (kakera, or characters never seen claimed), they only leave
their owner. The bot replies only when names were left `unknown`, and logs any Mudae message that looks like one
of them but does not parse. The divorce, page gift, gift and trade wordings come from real samples.
Names are matched against `unique_name` by `src/catalog/character-names.ts` (pure, tested), ignoring case
and spacing: a series tag that `$mmkm` writes in parentheses ("Kokoro (OP)") is tried as Mudae's braced
unique name ("Kokoro {OP}") first, then as written, and then without the emoji Mudae may flag it
with ("💞 Rem"), one at a time, since names can start with emoji too ("🪨 {BAPBAP}"). The bot's
`$mmkm` line parser only takes off markup standing apart from the name (bold around it, a spaced
separator, the kakera value, keys, image link and a `|` note), so names holding `*`, `-` or `♂`
stay whole. A name must match exactly one character. The
characters the bot API reports as changed carry `uniqueName`.
Collections are also filled in bulk, through syncs that the global `Syncs` Durable Object
(`src/syncs/syncs.ts`) coordinates. Its pure, tested logic is `src/syncs/state.ts` (each sync's phases and
deadlines). A sync's record stays small in the DO's KV storage; the `$mmkm` pages and the names it
could not match, which grow with the harem, are in its SQL tables (`src/syncs/tables.ts`, append-only `MIGRATIONS` through
`src/migrations.ts`, like `Guild`). Nothing lives in memory, so the DO can hibernate between events.
A "Sync with Mudae" of a member's collection (`POST /api/guilds/:guildId/members/:userId/syncs`) is
the only thing that makes the bot listen. Any member of the guild can sync anyone's collection the bot
has seen play (Mudae's reply is the only thing trusted): the sync's `requesterId` sends a bare `$mmkm`
for their own harem or `$mmkm @owner` for someone else's (`haremCommandOwner` in `src/mudae/harem.ts`),
and the bot matches that exact pair. The bot keeps a hibernating WebSocket to the DO (`GET /api/bot/syncs/socket`, `src/sync-link.ts`;
its pings are auto-answered without waking the DO), which pushes the syncs waiting for or reading a
`$mmkm` after every change. A sync waits five minutes for a bare `$mmkm` (then fails as `not-sent`, and
the bot is told at once), and three minutes between pages. The bot matches Mudae's reply to the
oldest pending `$mmkm` in that channel from a requester still listened for (`src/harem-tracker.ts`) and posts
each page as the user turns it (`POST /api/bot/syncs/:syncId/pages`; Mudae edits one message), with
the embed's thumbnail (`imageUrl`), which the website shows on its stack of `$mmkm` pages. Once the
worker takes the first page, the bot reacts to the user's `$mmkm` with 🔍 (it needs the Add Reactions
and Read Message History permissions; a failed reaction is only logged). Once every page is in, the
sync is `saving`: the guild matches the names in the catalog and saves them a batch of 25 at a time
(`Guild.saveHaremBatch`), and every batch's new characters are pushed to the website at once.
Syncs are partial: a name that matches no character, or several, is left out and listed in the
finished sync's `missing`; only when not one name matches does the sync fail as `not-found`, without
changing anything. After the last batch, `Guild.finishHarem` takes away the characters the `$mmkm`
did not list and dates the claims in its order, which is Mudae's claim order (oldest first;
`orderClaimDates` in `src/guilds/claim-order.ts`, pure and tested): a character the member already had keeps
its claim date unless it is out of that order (only the fewest such dates change), and the new ones
(batches give them the time they were saved) are placed between their neighbours, those at the end
just before now. A save that stops for over five minutes (an evicted DO) fails as `error`, having saved the
batches before it, and only a sync still waiting or reading can be cancelled. Syncs are private to
their requester: each member has at most one active sync per collection (member and guild),
independent of anyone else's sync of it, which only they see and cancel (`isRequesterSync` in
`src/syncs/state.ts`). The website follows the viewer's syncs of the collection it shows over
`GET /api/guilds/:guildId/members/:userId/syncs/socket`, which only accepts its own origin (cookies
come with any site's WebSocket): a `syncs` event with the viewer's syncs of that collection after
every change, and a `characters` event with the characters each batch of any sync added to it. The `$mmkm` parser (`src/mudae/harem.ts`), names and kakera values, is not checked against a real harem yet:
the bot logs the first page of every `$mmkm` it reads, so take samples from those logs and turn them
into tests.
The worker's Hono app is defined in
`apps/worker/src/index.ts`; the bot service API is the router in `src/routes/bot.ts`, mounted under
`/api/bot` (before the website router, which holds the rest of `/api`) behind a bearer-token middleware. The website API is the router in `src/routes/web.ts`, mounted
under `/api` (its login middleware and session cookie helpers are in `src/routes/web-login.ts`, which the
admin router shares): Discord OAuth2 login, the current user and their guilds (`src/auth/discord.ts` talks to
Discord), and per guild its members (`/members`, the `Guild`'s users) and each member's collection
and syncs (`/members/:userId/...`). Seeing one's own collection only needs the guild registered;
anything about another member needs the session user in the guild, which `isGuildMember`
(`src/auth/session.ts`) answers from the guild IDs the `Sessions` DO caches for five minutes, since
Discord rate limits `/users/@me/guilds` tightly (`GET /api/guilds` refreshes the cache). Logins are server-side sessions (`src/auth/session.ts`): the `HttpOnly` cookie (`__Host-session`
over https) holds only a random session ID, and the `Sessions` Durable Object stores its SHA-256 hash
with the user's Discord access and refresh tokens. `requireLogin` refreshes a token that expires within
a day and extends the session (30 days since the last refresh); logout deletes the session and clears
the cookie, leaving the Discord grant in place. Login skips Discord while the session is still valid.
Tokens never reach the browser.
Members the bot has not seen play yet can be added by the guild's admins (owner, Administrator or
Manage Server, from the permissions `/users/@me/guilds` gives; the `Sessions` DO caches them with
the guild IDs): `GET /api/guilds/:guildId/addable-members` lists the guild's Discord members, bots
and known users aside, and `POST /api/guilds/:guildId/members` (`{ userId }`) saves one in the
`Guild`'s users. Only the bot can see a guild's members, so both ask it over its socket to the
`Syncs` DO (`askBot`: a `request` message with an ID, which the bot's `reply` repeats;
`src/syncs/bot-questions.ts` waits for it, up to 20 seconds, and the waiting call keeps the DO awake).
The bot lists members through Discord's REST API (`listGuildUsers` in its `src/members.ts`,
bots left out), which needs the Server Members privileged intent turned on for its application.
While the bot is not connected, both answer 503.
Trades (`src/trades/`, routes in `src/routes/trades.ts`) are put together on the website and made with
Mudae. A trade offer (kind `offline`) is written by its proposer alone; live trading (`online`) happens in a trading room, where each
member only changes their own offer. Each trade is its own `Trade` Durable Object (`tradeObject()`),
which keeps the characters as they were and deletes itself 30 days after it was made. Each room is a
`TradingRoom` Durable Object (`tradingRoom()`): hibernating WebSockets tagged with the user ID give each
side's online status, commands run one at a time, and an `accept` names the offers' `revision`, so no
one accepts an offer that changed meanwhile. Once both accept, a 3-second countdown (`TRADE_COUNTDOWN_MS`, on the
object's alarm; the website shows it over the page) lets either take it back, or change their offer, before it creates the trade, under the room's
own ID, and deletes itself; without a trade it does after an hour, or when its proposer cancels it (`cancel`). The chat lives only in the room and is
deleted with it, never copied to the trade. The website sends an old room link to the trade with its ID. The
`Guild` indexes both (`TradeIndex` in `src/trades/trade-index.ts`: who, when, completed), so an ID that never
was one is refused without creating its object, and two members share one open room at a time. A
trade's page is open to anyone in the server, a room only to its two members.
When the bot records a Mudae trade, `Guild.recordTrade` completes, in the same transaction, the open trades
that match it (`tradesMadeBy` in `src/trades/completion.ts`, pure and tested): exactly the same characters on both
sides, whoever started it.
Either member can cancel an open trade (`src/trades/cancel.ts`): the `Guild` marks it, so Mudae's trades no
longer complete it, and it is deleted 7 days later.
The worker asks the bot to announce rooms and trades (`announce-room`, `announce-trade` through `askBot`;
wording in the bot's `src/trade-announcements.ts`) in the channel the guild's admins chose in the Server
Config tab (kept in the `Guild`'s KV storage; only admins can read or set it, `/trade-channel`). Without a
channel, or a connected bot, the trade is still made and its `announcement` says so. The commands come from
`tradeCommands` in `packages/mudae-commands` and are only in the bot's message, never on the website.
Their syntax is not checked against real Mudae replies yet.
That channel can be a thread (`parentName` says in which channel): the bot lists the active threads it can
post in (`src/trade-channels.ts`), and fetches the chosen one to post, since a quiet thread is archived and
leaves discord.js's cache until a message reopens it.
Besides these announcements, the bot only sends failures: it replies to Mudae when it could not record a claim
or a change of hands (`src/failure-replies.ts`), and only logs the ones it did. Every message is an embed, so it
needs the Embed Links permission wherever it posts. Only an announcement's ping stays outside its
embed, since a mention inside one notifies nobody.
Every worker response carries `X-Content-Type-Options: nosniff` and a `Referrer-Policy`
(`src/routes/security-headers.ts`), which `apps/web/public/_headers` sets for the static assets.
Requests are validated manually with the contract schemas (`safeParse`), not with validator
middleware. Middleware answers errors by returning a response, not by throwing `HTTPException`: the
app's `onError` turns every thrown error into a 500. See `README.md` for the roadmap.

The worker's `src/` is split by domain, each Durable Object next to the logic it owns:
`routes/` (the Hono routers and the login middleware), `auth/` (Discord OAuth2, sessions and the
`Sessions` DO), `catalog/` (the `Catalog` DO, its NDJSON import and name matching), `guilds/` (the
`Guild` and `Registrations` DOs, ownership changes and claim order), `syncs/` (the `Syncs` DO,
its state, tables and bot questions) and `trades/` (the `Trade` and `TradingRoom` DOs, their index in
the guild, completion and announcements). Each DO's module also exports the function that addresses it
(`catalog(env)`, `guild(env, guildId)`, ...), so the instance names live in one place. Only
`index.ts`, `migrations.ts` and `sockets.ts`, which the domains share, stay at the top. Put a new file in the
domain it belongs to, and its tests in the matching `tests/` directory.

The worker is configured in `apps/worker/cloudflare.config.ts` and run with the `cf` CLI, which hands
the work to Vite and the Cloudflare plugin (`apps/worker/vite.config.ts`): `cf dev` runs it in workerd
on port 8787 and `cf build` bundles it. The website's build (`../web/dist`) is its
`publicDir`, which the plugin publishes as static assets; `cloudflare.config.ts` serves them
in single-page-application mode, and `/api/*`
always runs the worker first. The worker's `dev`/`deploy*` scripts build the website first, and the
worker devDepends on `@mudae-watcher/web` so `vp run -r build` builds it before the worker. The
environment is the Vite mode (`--mode dev`, `--mode production`; anything else is the local one), and
without `--mode`, `cf build` and `cf deploy` use `production`. Every build replaces the last one in
`apps/worker/.cloudflare/output` (`build` makes both, to check them), and `cf deploy` always builds
first. `.cloudflare/` is git-ignored; it also holds the generated types and the local Durable
Objects' data (`.cloudflare/state`).

### API contracts (`packages/service-contract`, `packages/api-contract`)

Every request/response the worker serves is a zod schema in a contract package: bot ↔ worker in
`@mudae-watcher/service-contract`, website ↔ worker in `@mudae-watcher/api-contract`. The worker
validates requests with them and the bot/website parse responses with them.

Wrap each exported schema in `z.compile()` **at module top level**: compilation uses
`new Function`, which Workers allow only during startup (global scope), not while handling a request.
Derived schemas (`.extend()` etc.) are not compiled, so compile the final schema. Each package's tests
assert every schema compiles (`z.compile` silently falls back to the runtime parser otherwise). The
website loads `api-contract` too, so its CSP allows `'unsafe-eval'` in `script-src` (`public/_headers`)
for zod's compiled parsers and its JIT object parser; never turn on zod's `jitless` there.

## Commands

Always use `vp` (Vite+), run from the repository root unless noted. Do not call `pnpm`, `npx`, `tsc`,
`eslint` or `prettier` directly.

| Task                                                      | Command                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| Install dependencies                                      | `vp install`                                                     |
| Format + lint + type-check everything                     | `vp check` (`vp check --fix` to autofix)                         |
| **Full verification (definition of done)**                | `vp run ready`                                                   |
| Run all tests                                             | `vp run -r test`                                                 |
| Run all apps in dev mode (website: http://localhost:5173) | `vp run dev`                                                     |
| Run one app's script                                      | `vp run @mudae-watcher/bot#dev`, `vp run @mudae-watcher/web#dev` |
| Add a dependency to an app                                | `vp add <pkg> --filter @mudae-watcher/<app>` (`-D` for dev)      |
| Generate the worker's types (needed before `vp check`)    | `vp run cf-typegen`                                              |
| Scrape mudae.net's characters or series                   | `vp run @mudae-watcher/scraper#scrape -- --help`                 |
| Turn a mudae.net scrape into catalog NDJSON               | `vp run @mudae-watcher/tools#seed-ndjson-generator -- --help`    |
| Upload catalog NDJSON to the worker                       | `vp run @mudae-watcher/tools#upload-catalog -- --help`           |

## Definition of done

Before you consider a change finished, `vp run ready` must pass. It runs, in order:

1. `vp run cf-typegen` - generates the worker's types, which are not committed.
2. `vp check` - oxfmt formatting, oxlint (type-aware) and full TypeScript type checking (tsrs / TS 7).
3. `vp run -r test` - Vitest (via `vp test`) in every package that has tests.
4. `vp run -r build` - production builds (the worker's for both deployed environments).

Never silence a failure to make it pass: no `// oxlint-disable`, `@ts-expect-error`, `@ts-ignore`, `any`,
non-null assertions (`!`) or `as` casts to paper over real type problems. Unused disable directives are
themselves errors. If a rule is genuinely wrong for a case, change it in the root `vite.config.ts`
with a comment explaining why, and call it out in your summary.

## Tooling layout

- `vite.config.ts` (root) is the **single** source of truth for `fmt`, `lint` and `run`.
  Package-level `lint`/`fmt` blocks are ignored by `vp check`; use `lint.overrides` /
  `fmt.overrides` with workspace globs (e.g. `apps/bot/**`) instead.
- Lint preset: `@cloudflare/oxlint-config` (built on `@nkzw/oxlint-config`) plus extra rules in the
  root config. Type-aware rules and type checking are both enabled.
- `tsconfig.base.json` holds the shared strict compiler options. Each app has its own `tsconfig.json`
  that extends it and sets its runtime environment:
  - `apps/bot`: Node types only (no DOM).
  - `apps/web`: DOM libs, `react-jsx`, and `vite-plus/client` types (asset imports). Its own
    `vite.config.ts` holds the Vite build/dev/test settings (React plugin, `/api` proxy, happy-dom).
  - `apps/worker`: Workers runtime types from the generated `.cloudflare/types/index.d.ts` (no Node, no
    DOM; git-ignored). Do not install `@cloudflare/workers-types`; run `vp run cf-typegen` instead. `Env`
    is inferred from `cloudflare.config.ts`, so it follows edits to it on its own.
- Dependency versions live in the pnpm **catalog** in `pnpm-workspace.yaml`; package manifests use
  `"catalog:"`. Packages that need install scripts must be listed under `allowBuilds`.
- Node.js and pnpm versions are pinned via `devEngines` in the root `package.json` and managed by `vp env`.

## TypeScript conventions

The compiler and linter are configured to be as strict as practical. Write code that passes them
rather than code that fights them:

- ESM only. Relative imports include the `.ts` extension (`import { x } from "./x.ts"`).
- Type-only imports use `import type { ... }` (top-level, not inline). Enforced.
- Only erasable syntax (`erasableSyntaxOnly`): no `enum`, `namespace`, or constructor parameter
  properties. Use `as const` objects + union types instead of enums. The bot runs `.ts` files directly
  with Node's type stripping, so this is a hard requirement there.
- `noUncheckedIndexedAccess`: indexing arrays/records yields `T | undefined`; handle it.
- `exactOptionalPropertyTypes`: `foo?: string` does not accept `undefined`; write
  `foo?: string | undefined` if you mean it.
- `noPropertyAccessFromIndexSignature`: use `process.env["DISCORD_TOKEN"]`, not `process.env.DISCORD_TOKEN`.
- Use `Array<T>` rather than `T[]`.
- Avoid `instanceof` (lint error); narrow with type guards, discriminated unions or schema validation.
- Every promise must be awaited, returned, or explicitly handled; prefer top-level `await` over
  floating async calls.
- Throw `Error` objects only; catch variables are `unknown` and must be narrowed.
- Treat all external input (Discord messages, Mudae embeds, HTTP requests, env vars) as `unknown` and
  validate/parse it at the boundary before use.
- `switch` statements over unions must be exhaustive.
- Logging: the bot may use `console.info|warn|error|debug`; elsewhere only `console.error`.

## Website conventions (`apps/web`)

- Design direction (colour, type, layout, motion, interaction) is in `apps/web/AGENTS.md`, distilled
  from the landing page: read it before building or changing any UI.
- Routing is TanStack Router with file-based routes in `src/routes/` (`__root.tsx`, `index.tsx`, the
  `_authenticated` pathless layout that guards logged-in pages). The Vite plugin generates
  `src/routeTree.gen.ts`: commit it, never edit it. `src/router.tsx` creates the router with the
  `QueryClient` in its context. Auth checks run in `beforeLoad`; loaders prefetch with
  `queryClient.query({ ...someQuery, staleTime: "static" })` (helpers in `src/session.ts`) and
  `throw redirect(...)` or `throw notFound()`; components read the same data with `useSuspenseQuery`.
  Link with typed paths (`to="/servers/$guildId" params={...}`), never interpolated strings; search
  params are validated with a zod `validateSearch`; mutations (log out) use `useMutation`, then
  navigate. Never fetch in `useEffect`.
- Every logged-in page sits beside a floating sidebar (`src/components/sidebar.tsx`, in the
  `_authenticated` layout): the logo, the server switcher (`server-switcher.tsx`, a dropdown of the
  watched servers, with the unwatched ones listed but not links), the server's tabs
  (Collection, Catalog, Trading, Logs and, for its admins, Server Config; hidden while no watched server is open) and the account (`account.tsx`: Settings, and Log out, which asks first in
  `logout-dialog.tsx`). At 820px and narrower the sidebar is a drawer, opened from a bar at the top.
- Behind every logged-in page is a dithered pixel-art backdrop (`src/components/app-background.tsx`): a summoning circle under a
  floating kakera crystal, a WebGL2 shader (`src/background/summoning-circle.ts`) on a fixed canvas. `painter.ts` draws it every
  `FRAME_MS`, every frame only during a dissolve, never while the page is hidden, and as a single still frame with
  `prefers-reduced-motion`. It dissolves in, in dither order from the middle, over the `body` background as the page loads, and the
  same way between its night and day colours (`uDay`). Without WebGL2 the `body` background stays, as on the landing page.
- The theme (`src/theme.ts`) is the `theme` setting: `system` (the default), `light` or `dark`. It is `data-theme` on
  `<html>`, which sets `color-scheme`, and every colour token is a `light-dark()`; a part that must stay dark, such as a
  character card or the whole landing page, sets its own `color-scheme`. `build.cssTarget` keeps `light-dark()` native,
  since its compiled fallback ignores nested schemes. `public/theme.js` applies a chosen theme before the first paint (the CSP
  allows no inline script). Switching (`data-switching`) dissolves the backdrop
  from day to night on its canvas, in its dither, while the interface eases: the colour tokens are registered (`@property`) and
  transition on `:root`. So a colour that differs between the themes must be a token there, registered and in that transition, not
  a `light-dark()` of its own, which would snap; parts with their own scheme repeat the tokens' rule (`:root, .character-card`). Read the theme shown with `useScheme()`.
- Holding the left button (or a finger) on the backdrop for a quarter of a second hides the whole interface until it is let go
  (`src/background/peek.ts`, tested): `data-peeking` on `<html>` fades the page out and slides the sidebar away. Anything new laid over
  the backdrop outside `.app__main` must join those rules in `styles.css`.
- Opening a server morphs its card into the sidebar's switcher: links pass `viewTransition` (the browser's View
  Transitions) and `useServerMorph` names the paired elements through CSSOM. React's
  `<ViewTransition>` does not fire, since TanStack Router commits navigations synchronously.
- `/servers/$guildId` has no page of its own yet: `servers/$guildId.tsx` only redirects to the Collection tab
  (`servers/$guildId_.collection.tsx`), keeping `member`. Link straight to `/servers/$guildId/collection`, since a
  redirect loses the link's `viewTransition` and with it the morph.
- The Collection tab shows one member's collection
  (`GET /api/guilds/:guildId/members/:userId/collection`): the viewer's own, or the one the `member`
  search param names, picked from every member the bot has seen play in the member picker
  (`src/components/member-picker.tsx`, the viewer first, each one a link to that collection). The list always ends in an "Add someone" button, even under a search that finds no
  one: admins (`Guild.canManage`) get `src/components/add-member-dialog.tsx`, the server's
  addable members spread around its icon (`src/members/spread.ts`, tested: a ring for a few, a
  sunflower spiral for more), grayscale until hovered or picked, which adds the one picked and
  opens their collection; everyone else sees it faded, with a cursor tip saying only admins can
  add people. Discord IDs in the URL stay strings: the router's search parser leaves digit-only
  values unparsed (`src/router.tsx`). The collection shows as cards that lean away from the mouse: the part under the pointer sinks back (`src/collection/`:
  `tilt.ts` is the tested maths, `use-card-tilt.ts` measures the unmoving `.collection-slot` and
  passes the tilt to the card as custom properties). The card art is the character's stored
  `imageUrl` (a mudae.net upload, loaded with `referrerPolicy="no-referrer"` since mudae.net refuses
  other sites' referrers; `img-src` in `public/_headers` allows it). Until one is stored, it is a
  placeholder: one of the landing page's covers (`src/covers.ts`), the character's own when there
  is one, picked by `placeholderCover` in `src/collection/placeholder-cover.ts`. Mudae covers have
  a 1px white frame baked in: the card crops it off and draws its own outline, which follows the
  rounded corners, and on hover a rim light on the edge the tilt raises (`rimLightFor` in `tilt.ts`).
  A card with a kakera value shows it in its top corner; hovering it says when Mudae last showed it
  (`kakeraAge` in `src/collection/kakera.ts`), since it may be out of date. The value tilts with
  the card, but its tip sits on a layer over the card (`.character-card-overlay`) that scales with
  it and never tilts, so it always faces the screen. The collection shows its kakera total above the sort and filter buttons (`totalKakera`; characters
  without a value add nothing), "x of y" when filtered, like the character count, which when hovered (`collection-total.tsx`)
  tells how many of the characters shown are of each gender, and their share. The catalog's total shares its popup (`count-tip.tsx`).
  A card's name is a button that copies the character's unique name (`uniqueName` in the
  collection API), its series tag in parentheses as Mudae writes it on Discord (`discordName`): a click replaces what was copied, a shift-click adds
  it after a `$`, or removes it if it was copied already, and so does holding it on a touch screen (`src/collection/copy-names.ts`, tested; `use-hold.ts`, where the name
  changes colour once held but is copied as the finger lifts, since browsers refuse the clipboard to a timer;
  `use-copy-names.ts` keeps the list across members). The names copied turn brass, a cursor tip
  says how, and a notice (`src/components/copy-notice.tsx`, a `role="status"` portalled into
  `<body>`) rises at the bottom centre with what was copied or removed, then sinks away.
  Search (Fuse.js, fuzzy over name and series), sort and series, gender and kakera filters are the collection's own state,
  never in the URL (which only holds `member`); `src/collection/browse.ts` is the tested logic behind them. The search
  box folds into its icon while empty; one sort menu holds the field and the direction (kakera
  sorts characters without a value last either way); every series
  is enabled by default, and the view stores whichever is shorter, the shown (`series`) or hidden
  (`hide`) list. Both filters share one "Filters" popover (`src/components/collection-filter.tsx`),
  kakera above gender above series, whose button counts the active filters. The kakera filter
  (`src/components/kakera-filter.tsx`) is a range, either end open: two fields over a two-thumb slider that steps through the collection's
  own values, applied when a thumb is let go or a field left, so dragging never re-sorts the grid.
  A bound reaching the collection's lowest or highest value is left open, and a range with any bound
  hides the characters without a value. The gender filter (`src/components/gender-filter.tsx`, shared with the catalog)
  has a checkbox for each gender, all ticked by default; hiding any (`hiddenGenders`, `hideGender` in the API) also hides
  the characters whose gender is null. The sort and filters are saved in local storage for each collection (server and
  member) on its own (`src/collection/saved-view.ts`, as `sort`, `order`, `series`, `hide`, `hideGenders`, `kmin`
  and `kmax`) and restored whenever the collection mounts. The search text is never saved. `/` anywhere on the page opens and focuses the search box. Cards play their entrance one after another, in grid order, whenever a collection opens (a
  member switch remounts it) and when a filter shows them again (`use-entrances.ts`: the ones on
  screen follow each other within 1.8s, those off screen enter together after them); the cards
  already shown only slide to their new places (`use-flip.ts`, FLIP with `translate` on the slot,
  which forgets the cards a filter hides). As soon as the page is scrolled, a back-to-top button rises into the
  bottom-right corner (`src/components/back-to-top.tsx`). It is portalled into `<body>`, since a
  transformed or contained ancestor would pin a `position: fixed` element to itself.
- The Catalog tab (`servers/$guildId_.catalog.tsx`, sharing `src/components/server-page.tsx` with the
  collection's page) shows every character of the catalog on the collection's cards, in gray
  unless someone in the server has them, whose avatar is then in the corner (the card's `owner`; hovering it tells
  their name, and an avatar that no longer loads leaves their initial). The worker searches, sorts and pages it, so
  unlike the collection only one page is ever loaded (`src/catalog/view.ts`; `pageSizeFor` the card
  size, so a full-width page ends in a full row); the previous one stays,
  faded, until the next arrives. Hovering the total (`catalog-total.tsx`; focusing or tapping it too) tells how many of
  those characters, filters and search included, are claimed in the server, and their share, overall and for each gender (`claimed` and `genders` in the API; characters whose
  gender is null only count overall). Its series filter (`catalog-series-filter.tsx`) starts empty, meaning
  every series, and picks up to `MAX_CATALOG_SERIES`, listed as chips under the toolbar. Until something is searched for, it lists the ten series picked most
  often in this browser (`src/catalog/series-history.ts`, which counts each pick in local storage); above it, `claimed-filter.tsx` picks
  all, claimed or unclaimed, and its "Claimed by me" checkbox, on by default, hides the viewer's own characters when unticked
  (`mine=hide`). Its search,
  sort, filters and page are its own state, neither saved nor in the URL.
- The Trading tab (`servers/$guildId_.trading*.tsx`) lists the viewer's open rooms, open trades and completed
  ones, refetched every 20 seconds. `new-trade-dialog.tsx` asks for the kind first, on two big buttons
  (`trade-kind-picker.tsx`), then for the partner, on a wheel of avatars that goes round for ever
  (`partner-wheel.tsx`; whoever is in the middle is picked). `src/trading/drive-wheel.ts` turns it by the mouse
  wheel, trackpad, drags, flicks and buttons on one spring, with its tested maths in `src/trading/wheel.ts`, and only
  tells CSS how far each slot is from the middle. `src/trading/partners.ts` orders the people.
  A trade offer (`offline`) goes to `trading/new?partner=…`, live trading (`online`) opens a room. Both are a "desk": the two collections on the left
  (`trade-picker.tsx`, one at a time, 24 to a page, the most kakera first; both share one sort and filters, never saved,
  so switching keeps them and only clears the search) and the two offers on the right
  (`trade-offer.tsx`), both laid out by `trade-desk.tsx`. At 1080px and narrower only the offers are on the page:
  the first empty slot of each is a button that opens its owner's collection in a sheet from the bottom
  (`trade-sheet.tsx`), which stays open while characters are picked. In a room the partner's collection is only
  shown (on small screens, from an eye in place of the plus), and the countdown closes the sheet. `useTradingRoom` (`src/trading/use-trading-room.ts`) follows the room's socket and asks
  for the room before reconnecting, since one that expired refuses every connection.
  `src/trading/offers.ts` is the tested logic.
- The Logs tab (`servers/$guildId_.logs.tsx`) is a console: the page never scrolls, only the box of lines
  (`src/components/log-console.tsx`), oldest at the top and newest at the bottom, under the visitor's calendar days
  (`src/logs/days.ts`, tested). The bar under the lines holds the search
  (`log-search.tsx`, which `/` focuses) and, inside its field, the filter button's popover (`log-filter.tsx`: one kind at a time or all of them); neither is saved nor in the URL. A line (`log-line.tsx`) opens to show the people and covers. `src/logs/use-live-logs.ts` follows
  the logs' socket, reconnecting and refetching the list whenever it opens, and `src/logs/feed.ts` (tested) merges what
  arrives into the pages loaded. `src/logs/use-console-scroll.ts` keeps the console at the bottom while the visitor is there, sliding new lines
  in; once they scroll up it stays put and offers "Jump to recent", counting the new ones. Older pages load on nearing the top,
  without moving the lines on screen.
- The Server Config tab (`servers/$guildId_.config.tsx`) holds what a server's admins set for everyone in it,
  saved in the `Guild`: for now the channel or thread trades are announced in (`trade-channel-picker.tsx`, whose
  threads hang from their channel in a tree: `channelTree` in `src/trading/channels.ts`, tested).
  Anyone else is redirected to the collection.
- A visitor who follows a link while logged out returns to it after logging in: `_authenticated`
  remembers it in session storage and the dashboard, where every login lands, opens it (`src/return-to.ts`).
- Settings (the account's "Settings", a modal `<dialog>` in `src/components/settings-dialog.tsx`,
  about a third of a desktop screen wide, closed by Escape or a click outside it) apply at once and live in local storage (`src/settings.ts`, read with `readSettings()` outside
  React and `useSettings()` inside it): the theme, the collection's card size (a stepped slider; `data-card-size` on the grid,
  which scales its narrowest column), whether sort and filters are saved (`saveView`/`restoreView`
  do nothing while off) and whether `/` opens the server seen last (`src/last-server.ts`; the
  index route's `beforeLoad` redirects there while it is still watched). Turning either memory off
  forgets what it had saved. Modals share the `.dialog` styles. At 640px and narrower, Settings and the changelog are full-width sheets from the bottom, and
  confirmations stack their buttons.
- The changelog ("What’s new", `src/components/changelog-dialog.tsx`) lists the MDX files of
  `apps/web/changelog/`, newest first (`src/changelog/entries.ts`). **Only big new features
  get an entry. Never write one for bug fixes, tweaks or other small changes, even ones people will notice**; when
  in doubt, leave it out. An entry is a file in plain words: `NNNN-some-feature.mdx`, with the next number (the entry's
  version), a frontmatter `title` and `date` (`YYYY-MM-DD`), and a `##` heading with a sentence or
  two for each part of the feature. Never add news to a released entry: whoever read it would not see it. Browsers keep the last version read (`src/changelog/read-version.ts`); when there is a newer
  one the dialog opens by itself after arriving (unless the "Show what’s new" setting is off), and the
  sidebar's Changelog button (and the drawer's menu button) carries a hopping "!" until it is closed.
  A first visit has nothing unread; someone who used the site before the changelog has everything unread.
- A watched server's page also hosts syncs of the collection shown: `useSyncs`
  (`src/sync/use-syncs.ts`) keeps that collection's sync socket open, puts the characters a sync saves straight into the collection's query data (at most
  every 300ms, so a large collection re-sorts smoothly) and refetches the collection when a sync is
  done, for what it took away. Cards that join the collection while it is on screen pop into their
  slot in waves (`src/collection/use-arrivals.ts`, scaling the slot, since the card's own `scale` is
  its hover). "Sync with Mudae" opens a modal `<dialog>` (`src/components/sync-dialog.tsx`), which asks for
  `$mmkm` or, on someone else's collection, `$mmkm @owner` (its Copy button copies `$mmkm <@id>`,
  which Discord sends as a mention), with a page per step (send `$mmkm`, turn its pages, add characters, result), sliding from one to the next.
  The pure, tested `src/sync/progress.ts` decides the pages: one step at a time, each up for at
  least `PAGE_DWELL_MS` and held `PAGE_HOLD_MS` after its step ends so its last change (the 🔍
  reaction landing, the last page turning) is seen; failures go straight to the result. Every page
  has the same height, so the dialog never resizes. While characters are saved it docks in the
  bottom corner and drops its backdrop, so the collection fills up in plain view, then comes back
  for the result, which lists every name that was not found. Closing it before Mudae answers the
  `$mmkm` cancels the sync; after that, closing never cancels it, and the button then reopens it ("Syncing…", or "Sync finished" for a result not seen yet). Its open,
  close and docking are CSS transitions (`@starting-style`, `allow-discrete`). Progress bars grow
  by `scale`, from a `--progress` custom property.
- Opening a menu, popover or dialog never focuses a text field on a touch screen (`isTouchScreen` in `src/touch.ts`),
  since that opens the on-screen keyboard; with a mouse, popovers focus their search field.
- All HTTP goes through `src/api.ts`, which parses responses with the `api-contract` schemas.
- Styles live in `src/styles.css` (design tokens on `:root`, BEM-like class names). No inline `style`
  attributes or `style` props: the CSP in `public/_headers` only allows stylesheets. Values measured at
  runtime reach CSS as custom properties set with `element.style.setProperty` (CSSOM, which the CSP
  allows), and motion that depends on measured geometry uses the Web Animations API.
- Fonts are self-hosted with `@fontsource/*` latin subsets imported in `src/main.tsx` (the CSP blocks
  font CDNs): Dela Gothic One for display text (it has a single weight, so always `font-weight: 400`)
  and M PLUS Rounded 1c for everything else.
- The landing page intro lives in `src/landing/`: `intro.ts` holds the pure, tested choreography
  (timeline, stop picking, magnifier path) and `use-landing-intro.ts` measures the DOM and runs it.
  It plays once per page load and `prefers-reduced-motion` turns it off. A resize re-plans it from
  fresh measurements; every animation shares one start time, so CSS and Web Animations stay in step.
  Measure settled geometry (layout offsets, or the un-animated `[data-roll]` slots), never boxes that
  the intro is transforming. A click or Space fast-forwards it: `fast-forward.ts` freezes whatever
  is moving and eases it to the settled CSS, so each animation's last keyframe must match the
  settled styles. It reads every style before starting any animation (interleaving them restyles
  the page each time). Chrome leaves custom properties out of `getKeyframes()`, so an animated
  custom property must be registered with `@property` and listed in `CUSTOM_PROPERTIES` there.
- The intro's animations are never removed once it ends: CSS ones stay applied (`played` status,
  `.landing--animated`) and Web Animations use `fill: "both"`. Removing them drops their GPU layers,
  which redraws the page a fraction of a pixel off.
- Each roll card is a different character, shuffled onto the wall on every page load. Their covers
  are mudae.net upload URLs listed in `src/covers.ts` (no copies are bundled; loaded with
  `referrerPolicy="no-referrer"`). The intro waits for them to decode (with the fonts and logo, up to
  `ASSET_TIMEOUT`), and a cover that lands later fades in on its own (`.roll-card__cover`), so none
  pops in. `rolls.ts` needs at least one character per card. A card's
  stripe colour is the primary of a dark Material tonal-spot scheme seeded from the cover: run
  `vpx apps/web/scripts/cover-color.ts <cover.png>` on the downloaded PNG.
- The wall of rolls is grayscale and hides its text; both show through the glass and in
  `spotlight.tsx`, a copy of the wall in a circle that follows the mouse. It moves by `translate`
  only, so it never repaints.
- Hovering a roll card scales it; `use-roll-hover.ts` marks it with `data-hover` in every copy of
  the wall (page, glass and spotlight), since `:hover` would only reach the page.
- JSX text uses typographic apostrophes (`’`): `react/no-unescaped-entities` rejects `'`.

## Testing

- Tests use Vitest through Vite+: import from `vite-plus/test`, never from `vitest` directly.
- Put tests in the package's `tests/` directory (never in `src/`), mirroring the `src/` layout:
  `src/mudae/roll.ts` is tested by `tests/mudae/roll.test.ts`. Add `"tests"` to the package's
  `tsconfig.json` `include` and a `"test": "vp test"` script to any package that has tests.
- Mudae output parsing is the riskiest logic in this project: cover parsers with tests built from real
  (anonymised) Mudae message/embed samples.
- Worker tests run inside workerd through `@cloudflare/vitest-plugin` (`cloudflareTest` in
  `apps/worker/vite.config.ts`, in place of the Cloudflare Vite plugin when the mode is `test`), with
  the bindings of `cloudflare.config.ts`'s local environment, so `cloudflare:workers` and the real Durable
  Objects (`env` from `cloudflare:workers`) are available. The route tests still call the handler
  directly with a fake `env`. Outbound Discord calls are faked with `vi.stubGlobal("fetch", ...)`.
- Website tests run in happy-dom with `@testing-library/react` (call `cleanup()` in `afterEach`); route
  tests render `createAppRouter()` with a memory history against a stubbed `fetch`.

## Secrets and config

- Never commit secrets. Bot secrets go in `apps/bot/.env.local` (local worker; `dev`, `start:local`),
  `apps/bot/.env.dev` (remote dev worker; `start:dev`) or `apps/bot/.env` (production; `start`).
  The local worker's API token is the literal `undefined`; its Discord OAuth2 credentials
  (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`) go in `apps/worker/.dev.vars` (see
  `.dev.vars.example`). Deployed secrets go in `apps/worker/.dev.vars.dev` and `.dev.vars.production`
  (git-ignored), which `deploy:dev` and `deploy` upload with `cf deploy --secrets-file`.
- `cloudflare.config.ts` switches on the mode: `production` (`mudae-watcher`) and `dev`
  (`mudae-watcher-dev`) are the deployed environments, and the default is the local one (`cf dev`, tests,
  `ENVIRONMENT=local`). Settings they share go in `baseWorker`; a binding goes in the `env` of every
  mode that needs it, and one missing from a mode is optional in `Env`. Secrets must be declared there
  too (`bindings.secret()`).
- A new Durable Object class goes in `baseWorker`'s `exports` and in `durableObjects`. `exports` lists the
  live classes in place of Wrangler's `migrations`: removing or renaming one needs a tombstone
  (`state: "deleted"` or `"renamed"`), never just dropping its entry.

## Adding a shared package

Create `packages/<name>/` with a `package.json` named `@mudae-watcher/<name>` (`"private": true`,
`"type": "module"`, `"exports"` pointing at `./src/index.ts`), a `tsconfig.json` extending
`../../tsconfig.base.json` with no runtime-specific `types`, and depend on it from apps with
`"@mudae-watcher/<name>": "workspace:*"`. Keep shared packages runtime-agnostic (no Node or Workers APIs). The exception is `packages/tools`: Node.js
command-line tools, each a single `src/<tool>/index.ts` that exports nothing and has no tests, run
through a `package.json` script named after it (`node src/<tool>/index.ts`), with Node types and no `exports`. They
resolve relative paths from the caller's `PWD`, since `vp run` starts them in the package directory.
`packages/scraper` is a Node.js command-line package of the same kind, split into modules.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
