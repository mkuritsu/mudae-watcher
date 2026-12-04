import type {
  ApiError,
  GetMeResponse,
  Guild,
  ListGuildsResponse,
  LoginError,
  User,
} from "@mudae-watcher/api-contract";
import type { Context } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { timingSafeEqual } from "hono/utils/buffer";
import type { CookieOptions } from "hono/utils/cookie";

import type { DiscordApplication, DiscordFailure, DiscordGuild, DiscordUser } from "./discord.ts";
import {
  authorizeUrl,
  exchangeCode,
  getCurrentUser,
  getCurrentUserGuilds,
  guildIconUrl,
  userAvatarUrl,
} from "./discord.ts";
import { registrations } from "./stubs.ts";

type WebEnv = {
  Bindings: Env;
  Variables: { accessToken: string };
};

const CALLBACK_PATH = "/api/auth/callback";
const TOKEN_COOKIE = "discord_token";
const STATE_COOKIE = "oauth_state";
const STATE_COOKIE_PATH = "/api/auth";
const STATE_MAX_AGE_SECONDS = 10 * 60;
const ACCESS_TOKEN_PATTERN = /^[\w.~+/=-]{1,256}$/;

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

function redirectUri(c: Context) {
  return new URL(CALLBACK_PATH, c.req.url).href;
}

function randomState() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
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
  return { id: guild.id, name: guild.name, iconUrl: guildIconUrl(guild), registered };
}

function compareGuilds(a: Guild, b: Guild) {
  return Number(b.registered) - Number(a.registered) || guildNames.compare(a.name, b.name);
}

function loginFailed(c: Context, reason: LoginError) {
  return c.redirect(`/?loginError=${reason}`);
}

function discordFailed(c: Context, failure: DiscordFailure) {
  switch (failure) {
    case "unauthorized":
      deleteCookie(c, TOKEN_COOKIE, cookieOptions(c, "/"));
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

const requireLogin = createMiddleware<WebEnv>(async (c, next) => {
  const accessToken = getCookie(c, TOKEN_COOKIE);
  if (accessToken === undefined || !ACCESS_TOKEN_PATTERN.test(accessToken)) {
    return c.json({ error: "Not logged in" } satisfies ApiError, 401);
  }
  c.set("accessToken", accessToken);
  return next();
});

function login(c: Context<WebEnv>) {
  const { clientId } = discordApplication(c.env);
  const state = randomState();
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
  const maxAge = Math.floor((token.data.expiresAt - Date.now()) / 1000);
  setCookie(c, TOKEN_COOKIE, token.data.accessToken, { ...cookieOptions(c, "/"), maxAge });
  return c.redirect("/dashboard");
}

function logout(c: Context<WebEnv>) {
  deleteCookie(c, TOKEN_COOKIE, cookieOptions(c, "/"));
  return c.body(null, 204);
}

async function getMe(c: Context<WebEnv>) {
  const user = await getCurrentUser(c.var.accessToken);
  if (!user.ok) {
    return discordFailed(c, user.error);
  }
  return c.json({ user: toUser(user.data) } satisfies GetMeResponse);
}

async function listGuilds(c: Context<WebEnv>) {
  const [guilds, registered] = await Promise.all([
    getCurrentUserGuilds(c.var.accessToken),
    registrations(c.env).list(),
  ]);
  if (!guilds.ok) {
    return discordFailed(c, guilds.error);
  }
  const registeredIds = new Set(registered.map((registration) => registration.guildId));
  const result = guilds.data
    .map((guild) => toGuild(guild, registeredIds.has(guild.id)))
    .sort(compareGuilds);
  return c.json({ guilds: result } satisfies ListGuildsResponse);
}

function health(c: Context) {
  return c.text("mudae-watcher worker is running.");
}

export const webService = new Hono<WebEnv>()
  .use(noStore)
  .use(csrf())
  .get("/health", health)
  .get("/auth/login", login)
  .get("/auth/callback", callback)
  .post("/auth/logout", logout)
  .get("/me", requireLogin, getMe)
  .get("/guilds", requireLogin, listGuilds);
