import { ListLogsResponse, LogEvent } from "@mudae-watcher/api-contract";
import type { GuildUser } from "@mudae-watcher/service-contract";
import { env as workerEnv } from "cloudflare:workers";
import { Hono } from "hono";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { sha256Hex } from "../../src/auth/crypto.ts";
import { sessions } from "../../src/auth/sessions.ts";
import { guild } from "../../src/guilds/guild.ts";
import { registrations } from "../../src/guilds/registrations.ts";
import { webService } from "../../src/routes/web.ts";

const env = { ...workerEnv, DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "shh" };
const app = new Hono<{ Bindings: Env }>().route("/api", webService);
const guildId = "910000000000000001";
const at = Date.parse("2026-12-05T12:00:00.000Z");

function userNamed(userId: string, username: string): GuildUser {
  return {
    userId,
    username,
    displayName: username,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  };
}

const alice = userNamed("100000000000000011", "alice");
const stranger = userNamed("100000000000000012", "stranger");

function sessionIdOf({ userId }: GuildUser) {
  return userId.padStart(64, "0");
}

async function logIn(user: GuildUser, member: boolean) {
  const idHash = await sha256Hex(sessionIdOf(user));
  const now = Date.now();
  await sessions(env).create(idHash, {
    userId: user.userId,
    accessToken: "access",
    refreshToken: "refresh",
    accessExpiresAt: now + 7 * 24 * 60 * 60 * 1000,
    expiresAt: now + 20 * 24 * 60 * 60 * 1000,
  });
  await sessions(env).saveGuilds(idHash, member ? [{ id: guildId, canManage: false }] : []);
}

function openSocket(user: GuildUser, origin = "https://watcher.example") {
  return app.request(
    `https://watcher.example/api/guilds/${guildId}/logs/socket`,
    {
      headers: { cookie: `__Host-session=${sessionIdOf(user)}`, origin, upgrade: "websocket" },
    },
    env,
  );
}

function getLogs(user: GuildUser, query = "") {
  return app.request(
    `https://watcher.example/api/guilds/${guildId}/logs${query}`,
    { headers: { cookie: `__Host-session=${sessionIdOf(user)}` } },
    env,
  );
}

async function found(search: string) {
  return ListLogsResponse.parse(await (await getLogs(alice, `?search=${search}`)).json()).entries;
}

beforeAll(async () => {
  await registrations(env).add(guildId);
  await guild(env, guildId).recordRolls([{ at, user: alice, characterId: "1", kakera: 40 }]);
  await logIn(alice, true);
  await logIn(stranger, false);
});

describe("GET /api/guilds/:guildId/logs", () => {
  it("lists the server's events", async () => {
    const response = await getLogs(alice, "?kind=roll");

    expect(response.status).toBe(200);
    expect(ListLogsResponse.parse(await response.json())).toMatchObject({
      entries: [{ kind: "roll", user: { displayName: "alice" }, characters: [{ kakera: 40 }] }],
      next: null,
    });
  });

  it("lists the events that match a search", async () => {
    expect(await found("alice")).toHaveLength(1);
    expect(await found("nobody")).toEqual([]);
  });

  it("lists nothing before the first event", async () => {
    const response = await getLogs(alice, `?before=${at}`);

    expect(ListLogsResponse.parse(await response.json())).toEqual({ entries: [], next: null });
  });

  it.each(["?kind=wish", "?before=soon", `?search=${"a".repeat(101)}`])(
    "rejects %s",
    async (query) => {
      expect((await getLogs(alice, query)).status).toBe(400);
    },
  );

  it("is only for the server's members", async () => {
    expect((await getLogs(stranger)).status).toBe(404);
  });
});

describe("GET /api/guilds/:guildId/logs/socket", () => {
  it("sends the events as they are recorded, once each", async () => {
    const { webSocket: socket } = await openSocket(alice);
    if (!socket) {
      throw new Error("The socket was refused");
    }
    const messages: Array<LogEvent> = [];
    socket.addEventListener("message", ({ data }) => {
      messages.push(LogEvent.parse(JSON.parse(String(data))));
    });
    socket.accept();
    const roll = { at: at + 1000, user: alice, characterId: "2", kakera: 70 };

    await guild(env, guildId).recordRolls([roll, { ...roll, characterId: "3" }]);
    await guild(env, guildId).recordRolls([roll]);
    await guild(env, guildId).recordClaim(alice, "2", 70, at + 2000);
    await vi.waitFor(() => {
      expect(messages).toHaveLength(2);
    });

    expect(messages).toMatchObject([
      {
        entries: [
          { kind: "roll", user: { displayName: "alice" }, characters: [{ id: "2" }] },
          { kind: "roll", characters: [{ id: "3" }] },
        ],
      },
      { entries: [{ kind: "claim" }] },
    ]);
    socket.close();
  });

  it("is only for the server's members, from this website", async () => {
    expect((await openSocket(stranger)).status).toBe(404);
    expect((await openSocket(alice, "https://evil.example")).status).toBe(403);
  });
});
