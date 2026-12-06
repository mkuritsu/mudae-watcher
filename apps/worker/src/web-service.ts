import type {
  ApiError,
  CollectionCharacter,
  GetCollectionResponse,
  GetMeResponse,
  Guild,
  ListGuildsResponse,
  ListMembersResponse,
  LoginError,
  Member,
  StartSyncResponse,
  User,
} from "@mudae-watcher/api-contract";
import { AddCharactersRequest } from "@mudae-watcher/api-contract";
import type { GuildUser } from "@mudae-watcher/service-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { timingSafeEqual } from "hono/utils/buffer";
import type { CookieOptions } from "hono/utils/cookie";

import { randomToken } from "./crypto.ts";
import type { DiscordApplication, DiscordFailure, DiscordGuild, DiscordUser } from "./discord.ts";
import {
  authorizeUrl,
  canManageGuild,
  exchangeCode,
  getCurrentUser,
  getCurrentUserGuilds,
  guildIconUrl,
  userAvatarUrl,
} from "./discord.ts";
import type { OwnedCharacter } from "./guild.ts";
import type { ActiveSession, SessionResult } from "./session.ts";
import { dropSession, endSession, resumeSession, startSession } from "./session.ts";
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

function toGuildUser(user: DiscordUser): GuildUser {
  const { id, username, displayName, avatarUrl } = toUser(user);
  return { userId: id, username, displayName, avatarUrl };
}

function toMember(user: GuildUser): Member {
  return {
    id: user.userId,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
  };
}

function toCollectionCharacter(character: OwnedCharacter): CollectionCharacter {
  return {
    id: character.characterId,
    name: character.name,
    series: character.series,
    claimedAt: new Date(character.claimedAt).toISOString(),
    imageUrl: character.imageUrl,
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
    getCurrentUserGuilds(c.var.session.accessToken),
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

// Only ever the session user's own characters, so it needs no Discord membership check.
async function getCollection(c: Context<WebEnv, "/guilds/:guildId/collection">) {
  const guildId = c.req.param("guildId");
  if (!(await registrations(c.env).has(guildId))) {
    return serverNotFound(c);
  }
  const characters = await guild(c.env, guildId).listCollection(c.var.session.userId);
  return c.json({
    characters: characters.map(toCollectionCharacter),
  } satisfies GetCollectionResponse);
}

function serverNotFound(c: Context) {
  return c.json({ error: "Server not found" } satisfies ApiError, 404);
}

type MemberGuild = { ok: true; guild: DiscordGuild } | { ok: false; response: Response };

// The registered guild, as Discord shows it to the session user, who must be a member.
async function memberGuild(c: Context<WebEnv>, guildId: string): Promise<MemberGuild> {
  const [guilds, registered] = await Promise.all([
    getCurrentUserGuilds(c.var.session.accessToken),
    registrations(c.env).has(guildId),
  ]);
  if (!guilds.ok) {
    return { ok: false, response: await sessionDiscordFailed(c, guilds.error) };
  }
  const found = guilds.data.find(({ id }) => id === guildId);
  return found && registered
    ? { ok: true, guild: found }
    : { ok: false, response: serverNotFound(c) };
}

async function managedGuild(c: Context<WebEnv>, guildId: string): Promise<MemberGuild> {
  const result = await memberGuild(c, guildId);
  if (result.ok && !canManageGuild(result.guild)) {
    return {
      ok: false,
      response: c.json(
        { error: "Only people who can manage this server can do that" } satisfies ApiError,
        403,
      ),
    };
  }
  return result;
}

function started(c: Context, result: StartResult) {
  if (!result.ok) {
    return c.json(
      { error: "A sync of this collection is already running" } satisfies ApiError,
      409,
    );
  }
  return c.json({ sync: toSync(result.record) } satisfies StartSyncResponse, 201);
}

// Streams the session user's syncs in this guild (see `Syncs`). Cookies come with any site's
// WebSocket, so the origin must be this one.
async function syncSocket(c: Context<WebEnv, "/guilds/:guildId/syncs/socket">) {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected a WebSocket upgrade" } satisfies ApiError, 426);
  }
  if (c.req.header("origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "Forbidden" } satisfies ApiError, 403);
  }
  const guildId = c.req.param("guildId");
  if (!(await registrations(c.env).has(guildId))) {
    return serverNotFound(c);
  }
  const url = new URL("https://syncs/viewer");
  url.search = new URLSearchParams({ guildId, userId: c.var.session.userId }).toString();
  const response = await syncs(c.env).fetch(url, { headers: { upgrade: "websocket" } });
  return new Response(null, { status: response.status, webSocket: response.webSocket });
}

async function startSync(c: Context<WebEnv, "/guilds/:guildId/syncs">) {
  const guildId = c.req.param("guildId");
  const member = await memberGuild(c, guildId);
  if (!member.ok) {
    return member.response;
  }
  return started(c, await syncs(c.env).startHarem(guildId, c.var.session.userId));
}

async function cancelSync(c: Context<WebEnv, "/guilds/:guildId/syncs/current">) {
  const guildId = c.req.param("guildId");
  const { userId } = c.var.session;
  const cancelled = await syncs(c.env).cancel(guildId, userId, userId);
  return cancelled
    ? c.body(null, 204)
    : c.json({ error: "No sync is running" } satisfies ApiError, 404);
}

async function listMembers(c: Context<WebEnv, "/guilds/:guildId/members">) {
  const guildId = c.req.param("guildId");
  const managed = await managedGuild(c, guildId);
  if (!managed.ok) {
    return managed.response;
  }
  const users = await guild(c.env, guildId).listUsers();
  return c.json({ members: users.map(toMember) } satisfies ListMembersResponse);
}

// Someone new to the guild can only be given characters by themselves, since only then is
// their Discord profile known.
async function targetUser(c: Context<WebEnv>, guildId: string, userId: string) {
  const known = await guild(c.env, guildId).getUser(userId);
  if (known || userId !== c.var.session.userId) {
    return known ? ({ ok: true, user: known } as const) : ({ ok: false, user: null } as const);
  }
  const me = await getCurrentUser(c.var.session.accessToken);
  return me.ok
    ? ({ ok: true, user: toGuildUser(me.data) } as const)
    : ({ ok: false, failure: me.error } as const);
}

async function addCharacters(c: Context<WebEnv, "/guilds/:guildId/imports">) {
  const guildId = c.req.param("guildId");
  const body: unknown = await c.req.json<unknown>().catch(() => undefined);
  const request = AddCharactersRequest.safeParse(body);
  if (!request.success) {
    return c.json(
      { error: "Send a member and at least one character name" } satisfies ApiError,
      400,
    );
  }
  const managed = await managedGuild(c, guildId);
  if (!managed.ok) {
    return managed.response;
  }
  const target = await targetUser(c, guildId, request.data.userId);
  if (!target.ok) {
    return "failure" in target
      ? sessionDiscordFailed(c, target.failure)
      : c.json({ error: "That member doesn’t play Mudae here" } satisfies ApiError, 404);
  }
  const result = await syncs(c.env).startList(
    guildId,
    target.user,
    c.var.session.userId,
    request.data.names,
  );
  return started(c, result);
}

function health(c: Context) {
  return c.text("mudae-watcher worker is running.");
}

export const webService = new Hono<WebEnv>()
  // Before the middleware that changes response headers: a WebSocket upgrade must pass unchanged.
  .get("/guilds/:guildId/syncs/socket", requireLogin, syncSocket)
  .use(noStore)
  .use(csrf())
  .get("/health", health)
  .get("/auth/login", login)
  .get("/auth/callback", callback)
  .post("/auth/logout", logout)
  .get("/me", requireLogin, getMe)
  .get("/guilds", requireLogin, listGuilds)
  .get("/guilds/:guildId/collection", requireLogin, getCollection)
  .post("/guilds/:guildId/syncs", requireLogin, startSync)
  .delete("/guilds/:guildId/syncs/current", requireLogin, cancelSync)
  .get("/guilds/:guildId/members", requireLogin, listMembers)
  .post("/guilds/:guildId/imports", requireLogin, addCharacters);
