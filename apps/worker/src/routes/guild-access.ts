import type { ApiError } from "@mudae-watcher/api-contract";
import type { BotAnswer } from "@mudae-watcher/service-contract";
import type { Context } from "hono";

import type { DiscordFailure } from "../auth/discord.ts";
import { dropSession, guildAccess, isGuildMember } from "../auth/session.ts";
import { registrations } from "../guilds/registrations.ts";
import type { WebEnv } from "./web-login.ts";
import { discordFailed } from "./web-login.ts";

export function botFailed(c: Context, answer: BotAnswer | null) {
  return answer === null
    ? c.json({ error: "Mudae Watcher’s bot isn’t connected right now" } satisfies ApiError, 503)
    : c.json({ error: "Could not reach Discord" } satisfies ApiError, 502);
}

export async function sessionDiscordFailed(c: Context<WebEnv>, failure: DiscordFailure) {
  if (failure === "unauthorized") {
    await dropSession(c.env, c.var.session.idHash);
  }
  return discordFailed(c, failure);
}

export function serverNotFound(c: Context) {
  return c.json({ error: "Server not found" } satisfies ApiError, 404);
}

export type Access = { ok: true } | { ok: false; response: Response };

// The guild must be registered and the session user one of its members.
export async function requireMember(c: Context<WebEnv>, guildId: string): Promise<Access> {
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
export async function requireManager(
  c: Context<WebEnv>,
  guildId: string,
  denied: string,
): Promise<Access> {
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
    : { ok: false, response: c.json({ error: denied } satisfies ApiError, 403) };
}

// Cookies come with any site's WebSocket, so the origin must be this one.
export function refuseSocket(c: Context<WebEnv>): Response | null {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected a WebSocket upgrade" } satisfies ApiError, 426);
  }
  return c.req.header("origin") === new URL(c.req.url).origin
    ? null
    : c.json({ error: "Forbidden" } satisfies ApiError, 403);
}
