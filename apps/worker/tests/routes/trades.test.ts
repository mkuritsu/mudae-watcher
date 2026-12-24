import {
  ListTradeChannelsResponse,
  ListTradesResponse,
  TradeChannelResponse,
  TradeResponse,
  TradingRoomResponse,
} from "@mudae-watcher/api-contract";
import type { BotAnswer, BotRequest, GuildUser } from "@mudae-watcher/service-contract";
import { WorkerMessage } from "@mudae-watcher/service-contract";
import { env as workerEnv } from "cloudflare:workers";
import { Hono } from "hono";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sha256Hex } from "../../src/auth/crypto.ts";
import { sessions } from "../../src/auth/sessions.ts";
import { catalog } from "../../src/catalog/catalog.ts";
import { guild } from "../../src/guilds/guild.ts";
import { registrations } from "../../src/guilds/registrations.ts";
import { webService } from "../../src/routes/web.ts";
import { syncs } from "../../src/syncs/syncs.ts";

const origin = "https://watcher.example";
const env = { ...workerEnv, DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "shh" };
const app = new Hono<{ Bindings: Env }>().route("/api", webService);

function userNamed(userId: string, username: string): GuildUser {
  return {
    userId,
    username,
    displayName: username,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  };
}

const alice = userNamed("100000000000000001", "alice");
const bob = userNamed("100000000000000002", "bob");
const carol = userNamed("100000000000000003", "carol");
const channel = { id: "700", name: "trades" };
const thread = { id: "702", name: "Big trades", parentName: "trades" };

let count = 0;
let guildId: string;
let bot: WebSocket | null;
let asked: Array<BotRequest>;

function sessionIdOf({ userId }: GuildUser) {
  return userId.padStart(64, "0");
}

async function logIn(user: GuildUser, { canManage = false, member = true } = {}) {
  const idHash = await sha256Hex(sessionIdOf(user));
  const store = sessions(env);
  const now = Date.now();
  await store.delete(idHash);
  await store.create(idHash, {
    userId: user.userId,
    accessToken: "access",
    refreshToken: "refresh",
    accessExpiresAt: now + 7 * 24 * 60 * 60 * 1000,
    expiresAt: now + 20 * 24 * 60 * 60 * 1000,
  });
  await store.saveGuilds(idHash, member ? [{ id: guildId, canManage }] : []);
}

async function connectBot(answer: (request: BotRequest) => BotAnswer) {
  const response = await syncs(env).fetch("https://syncs/bot", {
    headers: { upgrade: "websocket" },
  });
  const socket = response.webSocket;
  if (!socket) {
    throw new Error("The bot could not connect");
  }
  socket.addEventListener("message", ({ data }) => {
    const message = WorkerMessage.parse(JSON.parse(String(data)));
    if (message.type === "request") {
      asked.push(message.request);
      socket.send(
        JSON.stringify({ type: "reply", id: message.id, answer: answer(message.request) }),
      );
    }
  });
  socket.accept();
  bot = socket;
}

function answerAsBot(request: BotRequest): BotAnswer {
  return request.kind === "list-channels"
    ? { kind: "channels", channels: [channel, thread, { id: "701", name: "general" }] }
    : { kind: "announced" };
}

function request(user: GuildUser, path: string, method = "GET", body?: unknown) {
  return app.request(
    new URL(`/api/guilds/${guildId}/${path}`, origin),
    {
      method,
      headers: {
        cookie: `__Host-session=${sessionIdOf(user)}`,
        origin,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    },
    env,
  );
}

beforeAll(async () => {
  await catalog(env).upsertCharacters(
    ["1", "2"].map((characterId) => ({
      characterId,
      name: `Trader ${characterId}`,
      uniqueName: `Trader ${characterId} {T}`,
      series: "Some Series",
      gender: "female",
      imageUrl: "https://mudae.net/uploads/1/a.png",
    })),
  );
});

beforeEach(async () => {
  count += 1;
  guildId = `90000000000000000${count}`;
  bot = null;
  asked = [];
  await registrations(env).add(guildId);
  const store = guild(env, guildId);
  await store.recordClaim(alice, "1", 100, Date.now());
  await store.recordClaim(bob, "2", 70, Date.now());
  await store.saveUser(carol);
  await logIn(alice);
  await logIn(bob);
  await logIn(carol);
});

afterEach(() => {
  bot?.close();
});

const offer = { partnerId: bob.userId, gives: ["1"], wants: ["2"] };

describe("trade offers", () => {
  it("announces a new trade in the server's trade channel", async () => {
    await guild(env, guildId).setTradeChannel(channel);
    await connectBot(answerAsBot);

    const response = await request(alice, "trades", "POST", offer);

    expect(response.status).toBe(201);
    const { trade } = TradeResponse.parse(await response.json());
    expect(trade).toMatchObject({ kind: "offline", announcement: "sent", completedAt: null });
    expect(asked).toEqual([
      {
        kind: "announce-trade",
        guildId,
        channelId: channel.id,
        proposerId: alice.userId,
        partnerId: bob.userId,
        url: `${origin}/servers/${guildId}/trading/${trade.id}`,
        agreed: false,
        commands: { proposer: `$trade <@${bob.userId}> Trader 1 (T)`, partner: "Trader 2 (T)" },
      },
    ]);
  });

  it("lets its two members cancel a trade", async () => {
    const created = await request(alice, "trades", "POST", offer);
    const { trade } = TradeResponse.parse(await created.json());
    const path = `trades/${trade.id}/cancel`;

    expect((await request(carol, path, "POST")).status).toBe(404);
    const cancelled = await request(bob, path, "POST");

    expect(cancelled.status).toBe(200);
    expect(TradeResponse.parse(await cancelled.json()).trade.cancelled?.userId).toBe(bob.userId);
  });

  it("shows a trade to everyone in the server, but lists it only for its members", async () => {
    const created = await request(alice, "trades", "POST", offer);
    const { trade } = TradeResponse.parse(await created.json());

    const seen = await request(carol, `trades/${trade.id}`);
    expect(TradeResponse.parse(await seen.json()).trade).toEqual(trade);

    const listed = await Promise.all(
      [alice, bob, carol].map(async (user) => {
        const response = await request(user, "trades");
        return ListTradesResponse.parse(await response.json()).trades.length;
      }),
    );
    expect(listed).toEqual([1, 1, 0]);
  });

  it("is hidden from people outside the server", async () => {
    const created = await request(alice, "trades", "POST", offer);
    const { trade } = TradeResponse.parse(await created.json());
    await logIn(carol, { member: false });

    expect((await request(carol, `trades/${trade.id}`)).status).toBe(404);
    expect((await request(carol, "trades", "POST", offer)).status).toBe(404);
  });

  it.each([
    ["with oneself", { ...offer, partnerId: alice.userId }, 400],
    ["for nothing", { ...offer, wants: [] }, 400],
    ["with someone unknown", { ...offer, partnerId: "5" }, 404],
    ["of someone else's characters", { ...offer, gives: ["2"] }, 409],
  ])("refuses a trade %s", async (_, body, status) => {
    expect((await request(alice, "trades", "POST", body)).status).toBe(status);
  });

  it("does not know a trade that never was", async () => {
    expect((await request(alice, `trades/${crypto.randomUUID()}`)).status).toBe(404);
  });
});

async function openRoom(user = alice, partnerId = bob.userId) {
  const response = await request(user, "trading-rooms", "POST", { partnerId });
  return { response, room: TradingRoomResponse.parse(await response.json()).room };
}

describe("trading rooms", () => {
  it("invites the partner with a link", async () => {
    await guild(env, guildId).setTradeChannel(channel);
    await connectBot(answerAsBot);

    const { response, room } = await openRoom();

    expect(response.status).toBe(201);
    await vi.waitFor(() => {
      expect(asked).toEqual([
        {
          kind: "announce-room",
          guildId,
          channelId: channel.id,
          proposerId: alice.userId,
          partnerId: bob.userId,
          url: `${origin}/servers/${guildId}/trading/rooms/${room.id}`,
        },
      ]);
    });
    await vi.waitFor(async () => {
      const shown = await request(alice, `trading-rooms/${room.id}`);
      const { room: current } = TradingRoomResponse.parse(await shown.json());
      expect(current.announcement).toBe("sent");
    });
  });

  it("gives back the room the two already have", async () => {
    const { room } = await openRoom();
    const again = await openRoom(bob, alice.userId);

    expect(again.response.status).toBe(200);
    expect(again.room.id).toBe(room.id);
  });

  it("lets in only the two members trading", async () => {
    const { room } = await openRoom();
    const connect = (user: GuildUser, from = origin) =>
      app.request(
        new URL(`/api/guilds/${guildId}/trading-rooms/${room.id}/socket`, origin),
        {
          headers: {
            cookie: `__Host-session=${sessionIdOf(user)}`,
            origin: from,
            upgrade: "websocket",
          },
        },
        env,
      );

    expect((await request(bob, `trading-rooms/${room.id}`)).status).toBe(200);
    expect((await request(carol, `trading-rooms/${room.id}`)).status).toBe(404);
    expect((await connect(carol)).status).toBe(404);
    expect((await connect(bob, "https://evil.example")).status).toBe(403);
    const entered = await connect(bob);
    expect(entered.status).toBe(101);
    entered.webSocket?.accept();
    entered.webSocket?.close();
  });
});

describe("the trade channel", () => {
  it("is chosen by an admin among the channels the bot can post in", async () => {
    await logIn(alice, { canManage: true });
    await connectBot(answerAsBot);

    const channels = await request(alice, "trade-channels");
    expect(ListTradeChannelsResponse.parse(await channels.json()).channels).toContainEqual(channel);

    const chosen = await request(alice, "trade-channel", "PUT", { channelId: channel.id });
    expect(TradeChannelResponse.parse(await chosen.json())).toEqual({ channel });
    const kept = await request(alice, "trade-channel");
    expect(TradeChannelResponse.parse(await kept.json())).toEqual({ channel });
    const listed = await request(bob, "trades");
    expect(ListTradesResponse.parse(await listed.json()).channel).toEqual(channel);

    const inThread = await request(alice, "trade-channel", "PUT", { channelId: thread.id });
    expect(TradeChannelResponse.parse(await inThread.json())).toEqual({ channel: thread });

    const unknown = await request(alice, "trade-channel", "PUT", { channelId: "999" });
    expect(unknown.status).toBe(404);

    await request(alice, "trade-channel", "PUT", { channelId: null });
    expect(await guild(env, guildId).tradeChannel()).toBeNull();
  });

  it("is out of reach for anyone else", async () => {
    expect((await request(bob, "trade-channel")).status).toBe(403);
    expect((await request(bob, "trade-channels")).status).toBe(403);
    expect((await request(bob, "trade-channel", "PUT", { channelId: null })).status).toBe(403);
  });
});
