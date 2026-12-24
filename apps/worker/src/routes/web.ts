import type {
  AddMemberResponse,
  ApiError,
  BrowseCatalogResponse,
  GetCollectionResponse,
  GetMeResponse,
  Guild,
  ListAddableMembersResponse,
  ListCatalogSeriesResponse,
  ListGuildsResponse,
  ListLogsResponse,
  ListMembersResponse,
  LoginError,
  Member,
  StartSyncResponse,
  User,
} from "@mudae-watcher/api-contract";
import {
  AddMemberRequest,
  BrowseCatalogQuery,
  ListCatalogSeriesQuery,
  ListLogsQuery,
} from "@mudae-watcher/api-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { timingSafeEqual } from "hono/utils/buffer";

import { randomToken } from "../auth/crypto.ts";
import type { DiscordGuild, DiscordUser } from "../auth/discord.ts";
import {
  authorizeUrl,
  canManageGuild,
  exchangeCode,
  getCurrentUser,
  guildIconUrl,
  userAvatarUrl,
} from "../auth/discord.ts";
import { endSession, sessionGuilds, startSession } from "../auth/session.ts";
import { catalog } from "../catalog/catalog.ts";
import { toCatalogCharacter, toCollectionCharacter } from "../guilds/collection-character.ts";
import type { GuildUserWithStats } from "../guilds/guild.ts";
import { guild } from "../guilds/guild.ts";
import { toLogEntries, toServerMember } from "../guilds/log-entry.ts";
import { registrations } from "../guilds/registrations.ts";
import { toSync } from "../syncs/state.ts";
import { syncs } from "../syncs/syncs.ts";
import type { StartResult } from "../syncs/syncs.ts";
import type { Access } from "./guild-access.ts";
import {
  botFailed,
  refuseSocket,
  requireManager,
  requireMember,
  serverNotFound,
  sessionDiscordFailed,
} from "./guild-access.ts";
import { roomSocket, tradeService } from "./trades.ts";
import type { WebEnv } from "./web-login.ts";
import {
  clearSessionCookie,
  cookieOptions,
  currentSession,
  discordApplication,
  noStore,
  requireLogin,
  setSessionCookie,
} from "./web-login.ts";

const CALLBACK_PATH = "/api/auth/callback";
const STATE_COOKIE = "oauth_state";
const STATE_COOKIE_PATH = "/api/auth";
const STATE_MAX_AGE_SECONDS = 10 * 60;
const DEFAULT_CATALOG_PAGE_SIZE = 60;

const guildNames = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function redirectUri(c: Context) {
  return new URL(CALLBACK_PATH, c.req.url).href;
}

function toUser(user: DiscordUser): User {
  return {
    id: user.id,
    username: user.username,
    displayName: user.global_name ?? user.username,
    avatarUrl: userAvatarUrl(user),
  };
}

function toGuild(guild: DiscordGuild, registered: boolean): Guild {
  return {
    id: guild.id,
    name: guild.name,
    iconUrl: guildIconUrl(guild),
    registered,
    canManage: canManageGuild(guild),
  };
}

function toMember(user: GuildUserWithStats): Member {
  return {
    id: user.userId,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    characterCount: user.characterCount,
  };
}

function compareGuilds(a: Guild, b: Guild) {
  return Number(b.registered) - Number(a.registered) || guildNames.compare(a.name, b.name);
}

function loginFailed(c: Context, reason: LoginError) {
  return c.redirect(`/?loginError=${reason}`);
}

async function login(c: Context<WebEnv>) {
  if ((await currentSession(c))?.ok) {
    return c.redirect("/dashboard");
  }
  const { clientId } = discordApplication(c.env);
  const state = randomToken();
  setCookie(c, STATE_COOKIE, state, {
    ...cookieOptions(c, STATE_COOKIE_PATH),
    maxAge: STATE_MAX_AGE_SECONDS,
  });
  return c.redirect(authorizeUrl(clientId, redirectUri(c), state));
}

async function callback(c: Context<WebEnv>) {
  const expectedState = deleteCookie(c, STATE_COOKIE, cookieOptions(c, STATE_COOKIE_PATH));
  if (c.req.query("error") === "access_denied") {
    return loginFailed(c, "cancelled");
  }
  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!code || !state || !expectedState || !(await timingSafeEqual(state, expectedState))) {
    return loginFailed(c, "failed");
  }
  const token = await exchangeCode(discordApplication(c.env), code, redirectUri(c));
  if (!token.ok || !token.data.scopes.includes("guilds")) {
    return loginFailed(c, "failed");
  }
  const user = await getCurrentUser(token.data.accessToken);
  if (!user.ok) {
    return loginFailed(c, "failed");
  }
  const session = await startSession(c.env, user.data.id, token.data);
  setSessionCookie(c, session.id, session.expiresAt);
  return c.redirect("/dashboard");
}

async function logout(c: Context<WebEnv>) {
  const id = clearSessionCookie(c);
  if (id !== undefined) {
    await endSession(c.env, id);
  }
  return c.body(null, 204);
}

async function getMe(c: Context<WebEnv>) {
  const user = await getCurrentUser(c.var.session.accessToken);
  if (!user.ok) {
    return sessionDiscordFailed(c, user.error);
  }
  return c.json({ user: toUser(user.data) } satisfies GetMeResponse);
}

async function listGuilds(c: Context<WebEnv>) {
  const [guilds, registered] = await Promise.all([
    sessionGuilds(c.env, c.var.session),
    registrations(c.env).list(),
  ]);
  if (!guilds.ok) {
    return sessionDiscordFailed(c, guilds.error);
  }
  const registeredIds = new Set(registered.map((registration) => registration.guildId));
  const result = guilds.data
    .map((guild) => toGuild(guild, registeredIds.has(guild.id)))
    .sort(compareGuilds);
  return c.json({ guilds: result } satisfies ListGuildsResponse);
}

// Anyone in the guild can see a member's collection; seeing one's own needs no Discord check.
async function canSeeCollection(
  c: Context<WebEnv>,
  guildId: string,
  userId: string,
): Promise<Access> {
  if (userId !== c.var.session.userId) {
    return requireMember(c, guildId);
  }
  return (await registrations(c.env).has(guildId))
    ? { ok: true }
    : { ok: false, response: serverNotFound(c) };
}

async function listMembers(c: Context<WebEnv, "/guilds/:guildId/members">) {
  const guildId = c.req.param("guildId");
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const users = await guild(c.env, guildId).listUsers();
  return c.json({ members: users.map(toMember) } satisfies ListMembersResponse);
}

// Everyone in the Discord server the bot has not seen play, as the bot lists them (bots aside).
async function listAddableMembers(c: Context<WebEnv, "/guilds/:guildId/addable-members">) {
  const guildId = c.req.param("guildId");
  const access = await requireManager(c, guildId, "Only admins can add members");
  if (!access.ok) {
    return access.response;
  }
  const [answer, users] = await Promise.all([
    syncs(c.env).askBot({ kind: "list-members", guildId }),
    guild(c.env, guildId).listUsers(),
  ]);
  if (answer?.kind !== "members") {
    return botFailed(c, answer);
  }
  const known = new Set(users.map(({ userId }) => userId));
  const addable = answer.members
    .filter(({ userId }) => !known.has(userId))
    .map(toServerMember)
    .sort((a, b) => guildNames.compare(a.displayName, b.displayName) || compareIds(a.id, b.id));
  return c.json({ members: addable } satisfies ListAddableMembersResponse);
}

function compareIds(a: string, b: string) {
  return a < b ? -1 : Number(a > b);
}

async function addMember(c: Context<WebEnv, "/guilds/:guildId/members">) {
  const guildId = c.req.param("guildId");
  const access = await requireManager(c, guildId, "Only admins can add members");
  if (!access.ok) {
    return access.response;
  }
  const body: unknown = await c.req.json().catch(() => undefined);
  const request = AddMemberRequest.safeParse(body);
  if (!request.success) {
    return c.json({ error: "Expected a user ID" } satisfies ApiError, 400);
  }
  const answer = await syncs(c.env).askBot({
    kind: "get-member",
    guildId,
    userId: request.data.userId,
  });
  if (answer?.kind !== "member") {
    return botFailed(c, answer);
  }
  if (answer.member === null) {
    return c.json({ error: "They’re not in this server" } satisfies ApiError, 404);
  }
  const added = await guild(c.env, guildId).addUser(answer.member);
  return c.json({ member: toMember(added) } satisfies AddMemberResponse, 201);
}

async function getCollection(c: Context<WebEnv, "/guilds/:guildId/members/:userId/collection">) {
  const { guildId, userId } = c.req.param();
  const access = await canSeeCollection(c, guildId, userId);
  if (!access.ok) {
    return access.response;
  }
  const characters = await guild(c.env, guildId).listCollection(userId);
  return c.json({
    characters: characters.map(toCollectionCharacter),
  } satisfies GetCollectionResponse);
}

async function browseCatalog(c: Context<WebEnv, "/guilds/:guildId/catalog">) {
  const guildId = c.req.param("guildId");
  const query = BrowseCatalogQuery.safeParse({
    search: c.req.query("search") ?? "",
    sort: c.req.query("sort"),
    order: c.req.query("order") ?? "asc",
    series: c.req.queries("series") ?? [],
    hideGender: c.req.queries("hideGender") ?? [],
    claimed: c.req.query("claimed"),
    mine: c.req.query("mine"),
    page: c.req.query("page") ?? 1,
    pageSize: c.req.query("pageSize") ?? DEFAULT_CATALOG_PAGE_SIZE,
  });
  if (!query.success) {
    return c.json({ error: "Invalid search or filters" } satisfies ApiError, 400);
  }
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const { mine, ...browse } = query.data;
  const { characters, total, claimed, genders } = await guild(c.env, guildId).browseCatalog({
    ...browse,
    hiddenOwnerId: mine === "hide" ? c.var.session.userId : undefined,
  });
  return c.json({
    characters: characters.map(toCatalogCharacter),
    total,
    claimed,
    genders,
  } satisfies BrowseCatalogResponse);
}

async function listLogs(c: Context<WebEnv, "/guilds/:guildId/logs">) {
  const guildId = c.req.param("guildId");
  const query = ListLogsQuery.safeParse({
    kind: c.req.query("kind"),
    search: c.req.query("search"),
    before: c.req.query("before"),
  });
  if (!query.success) {
    return c.json({ error: "Invalid filters" } satisfies ApiError, 400);
  }
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const listing = await guild(c.env, guildId).listEvents(query.data);
  return c.json({
    entries: toLogEntries(listing),
    next: listing.next,
  } satisfies ListLogsResponse);
}

async function logsSocket(c: Context<WebEnv, "/guilds/:guildId/logs/socket">) {
  const refused = refuseSocket(c);
  if (refused) {
    return refused;
  }
  const guildId = c.req.param("guildId");
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const response = await guild(c.env, guildId).fetch("https://guild/logs", {
    headers: { upgrade: "websocket" },
  });
  return new Response(null, { status: response.status, webSocket: response.webSocket });
}

async function listCatalogSeries(c: Context<WebEnv>) {
  const query = ListCatalogSeriesQuery.safeParse({ search: c.req.query("search") ?? "" });
  if (!query.success) {
    return c.json({ error: "Invalid search" } satisfies ApiError, 400);
  }
  const { series, total } = await catalog(c.env).findSeries(query.data.search);
  return c.json({ series, total } satisfies ListCatalogSeriesResponse);
}

function started(c: Context, result: StartResult) {
  if (!result.ok) {
    return c.json({ error: "You are already syncing this collection" } satisfies ApiError, 409);
  }
  return c.json({ sync: toSync(result.record) } satisfies StartSyncResponse, 201);
}

// Streams the session user's syncs of a member's collection, and the characters any sync adds to it
// (see `Syncs`).
async function syncSocket(c: Context<WebEnv, "/guilds/:guildId/members/:userId/syncs/socket">) {
  const refused = refuseSocket(c);
  if (refused) {
    return refused;
  }
  const { guildId, userId } = c.req.param();
  const access = await canSeeCollection(c, guildId, userId);
  if (!access.ok) {
    return access.response;
  }
  const url = new URL("https://syncs/viewer");
  url.search = new URLSearchParams({ guildId, userId, viewerId: c.var.session.userId }).toString();
  const response = await syncs(c.env).fetch(url, { headers: { upgrade: "websocket" } });
  return new Response(null, { status: response.status, webSocket: response.webSocket });
}

// Any member can sync anyone's collection: the bot only trusts what Mudae lists. Someone else's
// must be a member the bot has seen play, which the website lists.
async function startSync(c: Context<WebEnv, "/guilds/:guildId/members/:userId/syncs">) {
  const { guildId, userId } = c.req.param();
  const { userId: requesterId } = c.var.session;
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  if (userId !== requesterId && !(await guild(c.env, guildId).getUser(userId))) {
    return c.json({ error: "Member not found" } satisfies ApiError, 404);
  }
  return started(c, await syncs(c.env).startHarem(guildId, userId, requesterId));
}

async function cancelSync(c: Context<WebEnv, "/guilds/:guildId/members/:userId/syncs/current">) {
  const { guildId, userId } = c.req.param();
  const cancelled = await syncs(c.env).cancel(guildId, userId, c.var.session.userId);
  return cancelled
    ? c.body(null, 204)
    : c.json({ error: "No sync is running" } satisfies ApiError, 404);
}

function health(c: Context) {
  return c.text("mudae-watcher worker is running.");
}

export const webService = new Hono<WebEnv>()
  // Before the middleware that changes response headers: a WebSocket upgrade must pass unchanged.
  .get("/guilds/:guildId/members/:userId/syncs/socket", requireLogin, syncSocket)
  .get("/guilds/:guildId/trading-rooms/:roomId/socket", requireLogin, roomSocket)
  .get("/guilds/:guildId/logs/socket", requireLogin, logsSocket)
  .use(noStore)
  .use(csrf())
  .get("/health", health)
  .get("/auth/login", login)
  .get("/auth/callback", callback)
  .post("/auth/logout", logout)
  .get("/me", requireLogin, getMe)
  .get("/guilds", requireLogin, listGuilds)
  .get("/catalog/series", requireLogin, listCatalogSeries)
  .get("/guilds/:guildId/catalog", requireLogin, browseCatalog)
  .get("/guilds/:guildId/logs", requireLogin, listLogs)
  .get("/guilds/:guildId/members", requireLogin, listMembers)
  .post("/guilds/:guildId/members", requireLogin, addMember)
  .get("/guilds/:guildId/addable-members", requireLogin, listAddableMembers)
  .get("/guilds/:guildId/members/:userId/collection", requireLogin, getCollection)
  .post("/guilds/:guildId/members/:userId/syncs", requireLogin, startSync)
  .delete("/guilds/:guildId/members/:userId/syncs/current", requireLogin, cancelSync)
  .route("/", tradeService);
