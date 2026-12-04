# AGENTS.md

Instructions for AI coding agents (and humans) working in this repository.

## Project

**mudae-watcher** gives our Discord server a friendlier way to browse each member's
[Mudae](https://mudae.fandom.com/wiki/Mudae_Wiki) collection (claimed characters, kakera, wishlists, ...)
than running Mudae commands in Discord.

It has two deployables:

| App         | Path          | Runtime                         | Role                                                                                       |
| ----------- | ------------- | ------------------------------- | ------------------------------------------------------------------------------------------ |
| Discord bot | `apps/bot`    | Node.js 26 (long-running)       | Connects to the Discord gateway, observes Mudae messages/embeds, pushes data to the worker |
| Worker      | `apps/worker` | Cloudflare Workers (`wrangler`) | HTTP API + (later) the website that renders collections                                    |
| Shared code | `packages/*`  | Runtime-agnostic TypeScript     | Types, schemas and parsers shared by the apps (`service-contract`: worker API zod schemas) |

The bot cannot run on Workers because it needs a persistent gateway WebSocket; the worker is stateless
HTTP. Anything both sides need (Mudae data types, validation schemas, API contracts) belongs in a
`packages/*` workspace package, never copy-pasted between apps.

Current state: the bot replies to Mudae claims and syncs the guilds it is in to the worker, which stores
them in the `Registrations` Durable Object (SQLite). The worker's Hono app is defined in
`apps/worker/src/index.ts`; the bot service API is the router in `src/bot-service.ts`, mounted under
`/bot` behind a bearer-token middleware. Requests are validated manually with the contract schemas
(`safeParse`), not with validator middleware. See `README.md` for the roadmap.

### API contract (`packages/service-contract`)

Every request/response the worker serves is a zod schema in `@mudae-watcher/service-contract`; the
worker validates requests with it and the bot parses responses with it. Wrap each exported schema in
`z.compile()` **at module top level**: compilation uses `new Function`, which Workers allow only
during startup (global scope), not while handling a request. Derived schemas (`.extend()` etc.) are
not compiled, so compile the final schema. The package's tests assert every schema compiles
(`z.compile` silently falls back to the runtime parser otherwise).

## Commands

Always use `vp` (Vite+), run from the repository root unless noted. Do not call `pnpm`, `npx`, `tsc`,
`eslint` or `prettier` directly.

| Task                                                   | Command                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Install dependencies                                   | `vp install`                                                        |
| Format + lint + type-check everything                  | `vp check` (`vp check --fix` to autofix)                            |
| **Full verification (definition of done)**             | `vp run ready`                                                      |
| Run all tests                                          | `vp run -r test`                                                    |
| Run both apps in dev mode                              | `vp run dev`                                                        |
| Run one app's script                                   | `vp run @mudae-watcher/bot#dev`, `vp run @mudae-watcher/worker#dev` |
| Add a dependency to an app                             | `vp add <pkg> --filter @mudae-watcher/<app>` (`-D` for dev)         |
| Regenerate worker types after editing `wrangler.jsonc` | `vp run cf-typegen`                                                 |

## Definition of done

Before you consider a change finished, `vp run ready` must pass. It runs, in order:

1. `vp check` - oxfmt formatting, oxlint (type-aware) and full TypeScript type checking (tsrs / TS 7).
2. `wrangler types --check` - generated worker types match `wrangler.jsonc`.
3. `vp run -r test` - Vitest (via `vp test`) in every package that has tests.
4. `vp run -r build` - production build / `wrangler deploy --dry-run`.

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
  - `apps/worker`: Workers runtime types from the generated `worker-configuration.d.ts` (no Node, no
    DOM). Do not install `@cloudflare/workers-types`; run `vp run cf-typegen` instead and commit the result.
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

## Testing

- Tests use Vitest through Vite+: import from `vite-plus/test`, never from `vitest` directly.
- Put tests in the package's `tests/` directory (never in `src/`), mirroring the `src/` layout:
  `src/mudae/roll.ts` is tested by `tests/mudae/roll.test.ts`. Add `"tests"` to the package's
  `tsconfig.json` `include` and a `"test": "vp test"` script to any package that has tests.
- Mudae output parsing is the riskiest logic in this project: cover parsers with tests built from real
  (anonymised) Mudae message/embed samples.
- `@cloudflare/vitest-pool-workers` does not support Vitest 5 yet, so worker tests are plain unit tests
  that call the handler directly.

## Secrets and config

- Never commit secrets. Bot secrets go in `apps/bot/.env.local` (local worker; `dev`, `start:local`),
  `apps/bot/.env.dev` (remote dev worker; `start:dev`) or `apps/bot/.env` (production; `start`).
  The local worker needs no secrets (its API token is the literal `undefined`); deployed ones are set
  via `wrangler secret put <NAME> --env <dev|production>`.
- Add new worker bindings to `wrangler.jsonc`, then run `vp run cf-typegen` so `Env` stays typed.
- `wrangler.jsonc`: the top level is the local environment (`wrangler dev`, `ENVIRONMENT=local`);
  `env.production` (`mudae-watcher`) and `env.dev` (`mudae-watcher-dev`) are the deployed ones, and
  every deploy must pass `--env`. Bindings, `vars` and `secrets` are not inherited by named
  environments: add every new one to the top level, `env.production` and `env.dev`. (Durable Object
  `migrations` are inherited, so only declare them at the top level.)

## Adding a shared package

Create `packages/<name>/` with a `package.json` named `@mudae-watcher/<name>` (`"private": true`,
`"type": "module"`, `"exports"` pointing at `./src/index.ts`), a `tsconfig.json` extending
`../../tsconfig.base.json` with no runtime-specific `types`, and depend on it from apps with
`"@mudae-watcher/<name>": "workspace:*"`. Keep shared packages runtime-agnostic (no Node or Workers APIs).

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
