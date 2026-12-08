import type { ApiError } from "@mudae-watcher/api-contract";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { defineMiddleware } from "hono/handler";
import type { CookieOptions } from "hono/utils/cookie";

import type { DiscordApplication, DiscordFailure } from "../auth/discord.ts";
import type { ActiveSession, SessionResult } from "../auth/session.ts";
import { resumeSession } from "../auth/session.ts";

export type WebEnv = {
  Bindings: Env;
  Variables: { session: ActiveSession };
};

const SESSION_COOKIE = "session";

export function discordApplication(env: Env): DiscordApplication {
  const { DISCORD_CLIENT_ID: clientId, DISCORD_CLIENT_SECRET: clientSecret } = env;
  if (!clientId || !clientSecret) {
    throw new Error(
      `DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET must be set for the ${env.ENVIRONMENT} environment`,
    );
  }
  return { clientId, clientSecret };
}

export function cookieOptions(c: Context, path: string): CookieOptions {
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

export function setSessionCookie(c: Context, id: string, expiresAt: number) {
  const maxAge = Math.floor((expiresAt - Date.now()) / 1000);
  setCookie(c, SESSION_COOKIE, id, { ...sessionCookieOptions(c), maxAge });
}

export function clearSessionCookie(c: Context) {
  return deleteCookie(c, SESSION_COOKIE, sessionCookieOptions(c));
}

function notLoggedIn(c: Context) {
  clearSessionCookie(c);
  return c.json({ error: "Not logged in" } satisfies ApiError, 401);
}

export function discordFailed(c: Context, failure: DiscordFailure) {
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

export const noStore = defineMiddleware(async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
});

export async function currentSession(c: Context<WebEnv>): Promise<SessionResult | undefined> {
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

export const requireLogin = defineMiddleware<WebEnv>(async (c, next) => {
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
