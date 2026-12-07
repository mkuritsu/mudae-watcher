import type {
  AddMemberResponse,
  ApiError,
  GetCollectionResponse,
  GetMeResponse,
  Guild,
  ListAddableMembersResponse,
  ListGuildsResponse,
  ListMembersResponse,
  LoginError,
  Member,
  ServerMember,
  StartSyncResponse,
  User,
} from "@mudae-watcher/api-contract";
import { AddMemberRequest } from "@mudae-watcher/api-contract";
import type { BotAnswer, GuildUser } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { timingSafeEqual } from "hono/utils/buffer";
import type { CookieOptions } from "hono/utils/cookie";

import { toCollectionCharacter } from "./collection-character.ts";
import { randomToken } from "./crypto.ts";
import type { DiscordApplication, DiscordFailure, DiscordGuild, DiscordUser } from "./discord.ts";
import {
  authorizeUrl,
  canManageGuild,
  exchangeCode,
  getCurrentUser,
  guildIconUrl,
  userAvatarUrl,
} from "./discord.ts";
import type { GuildUserWithStats } from "./guild.ts";
import type { ActiveSession, SessionResult } from "./session.ts";
import {
  dropSession,
  endSession,
  guildAccess,
  isGuildMember,
  resumeSession,
  sessionGuilds,
  startSession,
} from "./session.ts";
import { guild, registrations, syncs } from "./stubs.ts";
import { toSync } from "./sync-state.ts";
import type { StartResult } from "./syncs.ts";

type WebEnv = {
  Bindings: Env;
  Variables: { session: ActiveSession };
};

const CALLBACK_PATH = "/api/auth/callback";
const SESSION_COOKIE = "session";
const STATE_COOKIE = "oauth_state";
const STATE_COOKIE_PATH = "/api/auth";
const STATE_MAX_AGE_SECONDS = 10 * 60;

const guildNames = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function discordApplication(env: Env): DiscordApplication {
  const { DISCORD_CLIENT_ID: clientId, DISCORD_CLIENT_SECRET: clientSecret } = env;
  if (!clientId || !clientSecret) {
    throw new Error(
      `DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET must be set for the ${env.ENVIRONMENT} environment`,
    );
  }
  return { clientId, clientSecret };
}

function cookieOptions(c: Context, path: string): CookieOptions {
  return {
    path,
    httpOnly: true,
    sameSite: "Lax",
    // Some browsers drop Secure cookies on http://localhost; deployed workers are https.
    secure: new URL(c.req.url).protocol === "https:",
  };
}

// __Host- requires Secure, which is off on http://localhost.
function sessionCookieOptions(c: Context): CookieOptions {
  const options = cookieOptions(c, "/");
  return options.secure ? { ...options, prefix: "host" } : options;
}

function setSessionCookie(c: Context, id: string, expiresAt: number) {
  const maxAge = Math.floor((expiresAt - Date.now()) / 1000);
  setCookie(c, SESSION_COOKIE, id, { ...sessionCookieOptions(c), maxAge });
}

function clearSessionCookie(c: Context) {
  return deleteCookie(c, SESSION_COOKIE, sessionCookieOptions(c));
}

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

function toServerMember(user: GuildUser): ServerMember {
  return {
    id: user.userId,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
  };
}

function compareGuilds(a: Guild, b: Guild) {
  return Number(b.registered) - Number(a.registered) || guildNames.compare(a.name, b.name);
}

function loginFailed(c: Context, reason: LoginError) {
  return c.redirect(`/?loginError=${reason}`);
}

function notLoggedIn(c: Context) {
  clearSessionCookie(c);
  return c.json({ error: "Not logged in" } satisfies ApiError, 401);
}

function discordFailed(c: Context, failure: DiscordFailure) {
  switch (failure) {
    case "unauthorized":
      clearSessionCookie(c);
      return c.json({ error: "Your Discord login has expired" } satisfies ApiError, 401);
    case "rate-limited":
      return c.json({ error: "Discord is busy, try again in a moment" } satisfies ApiError, 503);
    case "unavailable":
      return c.json({ error: "Could not reach Discord" } satisfies ApiError, 502);
  }
}

function botFailed(c: Context, answer: BotAnswer | null) {
  return answer === null
    ? c.json({ error: "Mudae Watcher’s bot isn’t connected right now" } satisfies ApiError, 503)
    : c.json({ error: "Could not reach Discord" } satisfies ApiError, 502);
}

const noStore = createMiddleware(async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
});

async function sessionDiscordFailed(c: Context<WebEnv>, failure: DiscordFailure) {
  if (failure === "unauthorized") {
    await dropSession(c.env, c.var.session.idHash);
  }
  return discordFailed(c, failure);
}

async function currentSession(c: Context<WebEnv>): Promise<SessionResult | undefined> {
  const id = getCookie(c, SESSION_COOKIE, sessionCookieOptions(c).prefix);
  if (id === undefined) {
    return undefined;
  }
  const result = await resumeSession(c.env, discordApplication(c.env), id);
  if (result.ok && result.session.renewed) {
    setSessionCookie(c, id, result.session.expiresAt);
  }
  return result;
}

const requireLogin = createMiddleware<WebEnv>(async (c, next) => {
  const result = await currentSession(c);
  if (!result) {
    return c.json({ error: "Not logged in" } satisfies ApiError, 401);
  }
  if (!result.ok) {
    return result.error === "missing" ? notLoggedIn(c) : discordFailed(c, result.error);
  }
  c.set("session", result.session);
  return next();
});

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

function serverNotFound(c: Context) {
  return c.json({ error: "Server not found" } satisfies ApiError, 404);
}

type Access = { ok: true } | { ok: false; response: Response };

// The guild must be registered and the session user one of its members.
async function requireMember(c: Context<WebEnv>, guildId: string): Promise<Access> {
  const [member, registered] = await Promise.all([
    isGuildMember(c.env, c.var.session, guildId),
    registrations(c.env).has(guildId),
  ]);
  if (!member.ok) {
    return { ok: false, response: await sessionDiscordFailed(c, member.error) };
  }
  return member.data && registered ? { ok: true } : { ok: false, response: serverNotFound(c) };
}

// The guild must be registered and the session user able to manage it.
async function requireManager(c: Context<WebEnv>, guildId: string): Promise<Access> {
  const [access, registered] = await Promise.all([
    guildAccess(c.env, c.var.session, guildId),
    registrations(c.env).has(guildId),
  ]);
  if (!access.ok) {
    return { ok: false, response: await sessionDiscordFailed(c, access.error) };
  }
  if (access.data === "none" || !registered) {
    return { ok: false, response: serverNotFound(c) };
  }
  return access.data === "manager"
    ? { ok: true }
    : {
        ok: false,
        response: c.json({ error: "Only admins can add members" } satisfies ApiError, 403),
      };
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
  const access = await requireManager(c, guildId);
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
  const access = await requireManager(c, guildId);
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

function started(c: Context, result: StartResult) {
  if (!result.ok) {
    return c.json({ error: "You are already syncing this collection" } satisfies ApiError, 409);
  }
  return c.json({ sync: toSync(result.record) } satisfies StartSyncResponse, 201);
}

// Streams the session user's syncs of a member's collection, and the characters any sync adds to it
// (see `Syncs`). Cookies come with any site's WebSocket, so the origin must be this one.
async function syncSocket(c: Context<WebEnv, "/guilds/:guildId/members/:userId/syncs/socket">) {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected a WebSocket upgrade" } satisfies ApiError, 426);
  }
  if (c.req.header("origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "Forbidden" } satisfies ApiError, 403);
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
  .use(noStore)
  .use(csrf())
  .get("/health", health)
  .get("/auth/login", login)
  .get("/auth/callback", callback)
  .post("/auth/logout", logout)
  .get("/me", requireLogin, getMe)
  .get("/guilds", requireLogin, listGuilds)
  .get("/guilds/:guildId/members", requireLogin, listMembers)
  .post("/guilds/:guildId/members", requireLogin, addMember)
  .get("/guilds/:guildId/addable-members", requireLogin, listAddableMembers)
  .get("/guilds/:guildId/members/:userId/collection", requireLogin, getCollection)
  .post("/guilds/:guildId/members/:userId/syncs", requireLogin, startSync)
  .delete("/guilds/:guildId/members/:userId/syncs/current", requireLogin, cancelSync);
