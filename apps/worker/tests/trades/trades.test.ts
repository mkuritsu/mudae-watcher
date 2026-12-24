import type { RoomEvent, TradingRoom } from "@mudae-watcher/api-contract";
import { RoomEvent as RoomEventSchema, TRADE_COUNTDOWN_MS } from "@mudae-watcher/api-contract";
import type { GuildUser } from "@mudae-watcher/service-contract";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { catalog } from "../../src/catalog/catalog.ts";
import { guild } from "../../src/guilds/guild.ts";
import { CANCELLED_TTL_MS, cancelTrade } from "../../src/trades/cancel.ts";
import { createTrade, publishTrade, toTradePerson } from "../../src/trades/create.ts";
import { findTrade, listTrades } from "../../src/trades/listing.ts";
import type { RoomRecord } from "../../src/trades/room-state.ts";
import { ROOM_TTL_MS } from "../../src/trades/room-state.ts";
import { tradeObject } from "../../src/trades/trade.ts";
import { tradingRoom } from "../../src/trades/trading-room.ts";

const origin = "https://watcher.example";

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

let count = 0;
let guildId: string;
let store: ReturnType<typeof guild>;
let sockets: Array<WebSocket>;

beforeAll(async () => {
  await catalog(env).upsertCharacters(
    ["1", "2", "3", "4"].map((characterId) => ({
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
  guildId = `trades-${count}`;
  store = guild(env, guildId);
  sockets = [];
  await store.recordClaim(alice, "1", 100, Date.now());
  await store.recordClaim(alice, "2", 50, Date.now());
  await store.recordClaim(bob, "3", 70, Date.now());
});

afterEach(() => {
  for (const socket of sockets) {
    socket.close();
  }
});

function offlineTrade(gives = ["1", "2"], wants = ["3"]) {
  return createTrade(env, {
    id: crypto.randomUUID(),
    guildId,
    kind: "offline",
    proposerId: alice.userId,
    partnerId: bob.userId,
    gives,
    wants,
  });
}

async function savedTrade() {
  const created = await offlineTrade();
  if (!created.ok) {
    throw new Error(created.reason);
  }
  return created.trade;
}

describe("trades", () => {
  it("keeps both sides as they were when the trade was made", async () => {
    const { id } = await savedTrade();

    expect(await findTrade(env, guildId, id)).toMatchObject({
      id,
      kind: "offline",
      proposer: {
        person: { id: alice.userId },
        characters: [
          { id: "1", kakera: 100 },
          { id: "2", kakera: 50 },
        ],
      },
      partner: { person: { id: bob.userId }, characters: [{ id: "3", kakera: 70 }] },
      completedAt: null,
    });
  });

  it("refuses characters that are not their side's", async () => {
    expect(await offlineTrade(["3"], ["3"])).toEqual({ ok: false, reason: "characters-gone" });
    expect(await offlineTrade(["1"], ["4"])).toEqual({ ok: false, reason: "characters-gone" });
  });

  it("is listed for both members, in its own server only", async () => {
    const { id } = await savedTrade();

    for (const { userId } of [alice, bob]) {
      const { trades } = await listTrades(env, guildId, userId);
      expect(trades.map((trade) => trade.id)).toEqual([id]);
    }
    expect((await listTrades(env, guildId, "3")).trades).toEqual([]);
    expect(await findTrade(env, "another-guild", id)).toBeNull();
  });

  it("is completed by the trade Mudae makes, whoever started it there", async () => {
    const { id } = await savedTrade();

    const changes = await store.recordTrade(
      [["Trader 3 (T)"], ["Trader 2 (T)", "Trader 1 (T)"]],
      Date.now(),
    );

    expect(changes.completedTrades).toBe(1);
    const trade = await findTrade(env, guildId, id);
    expect(trade?.completedAt).toEqual(expect.any(String));
  });

  it("stays open after a different trade", async () => {
    const { id } = await savedTrade();

    const changes = await store.recordTrade([["Trader 1 (T)"], ["Trader 3 (T)"]], Date.now());

    expect(changes.completedTrades).toBe(0);
    expect((await findTrade(env, guildId, id))?.completedAt).toBeNull();
  });

  it("remembers that nobody was told while the server has no trade channel", async () => {
    const trade = await savedTrade();

    expect(await publishTrade(env, origin, guildId, trade)).toBe("no-channel");
    expect((await findTrade(env, guildId, trade.id))?.announcement).toBe("no-channel");
  });

  it("remembers when the bot could not tell them", async () => {
    await store.setTradeChannel({ id: "5", name: "trades" });

    expect(await publishTrade(env, origin, guildId, await savedTrade())).toBe("failed");
  });

  it.each([alice, bob])("can be cancelled by $username, and expires in 7 days", async (user) => {
    const { id } = await savedTrade();
    const before = Date.now();

    const cancelled = await cancelTrade(env, guildId, id, user.userId);

    expect(cancelled).toMatchObject({
      ok: true,
      trade: { completedAt: null, cancelled: { userId: user.userId } },
    });
    const trade = await findTrade(env, guildId, id);
    const expiresAt = Date.parse(trade?.expiresAt ?? "");
    expect(expiresAt).toBeGreaterThanOrEqual(before + CANCELLED_TTL_MS);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + CANCELLED_TTL_MS);
    await runInDurableObject(tradeObject(env, id), async (_, { storage }) => {
      expect(await storage.getAlarm()).toBe(expiresAt);
    });
  });

  it("keeps who cancelled it first, and when", async () => {
    const { id } = await savedTrade();
    await cancelTrade(env, guildId, id, alice.userId);
    const first = await findTrade(env, guildId, id);

    await cancelTrade(env, guildId, id, bob.userId);

    expect(await findTrade(env, guildId, id)).toEqual(first);
  });

  it("is not completed once cancelled, and comes after the open ones", async () => {
    const open = await savedTrade();
    const { id } = await savedTrade();
    await cancelTrade(env, guildId, id, alice.userId);

    const { trades } = await listTrades(env, guildId, alice.userId);
    expect(trades.map((trade) => trade.id)).toEqual([open.id, id]);
    const changes = await store.recordTrade(
      [["Trader 1 (T)", "Trader 2 (T)"], ["Trader 3 (T)"]],
      Date.now(),
    );

    expect(changes.completedTrades).toBe(1);
    expect((await findTrade(env, guildId, id))?.completedAt).toBeNull();
  });

  it("cannot be cancelled by anyone else, or once completed", async () => {
    const { id } = await savedTrade();

    expect(await cancelTrade(env, guildId, id, "3")).toEqual({
      ok: false,
      reason: "unknown-trade",
    });
    await store.recordTrade([["Trader 1 (T)", "Trader 2 (T)"], ["Trader 3 (T)"]], Date.now());
    expect(await cancelTrade(env, guildId, id, alice.userId)).toEqual({
      ok: false,
      reason: "completed",
    });
    expect((await findTrade(env, guildId, id))?.cancelled).toBeNull();
  });

  it("deletes itself once it expires", async () => {
    const { id } = await savedTrade();

    expect(await runDurableObjectAlarm(tradeObject(env, id))).toBe(true);

    expect(await store.getTrade(id)).toBeUndefined();
    expect(await tradeObject(env, id).get()).toBeUndefined();
  });
});

async function openRoom(createdAt = Date.now()) {
  const id = crypto.randomUUID();
  const expiresAt = createdAt + ROOM_TTL_MS;
  await store.openRoom({
    roomId: id,
    proposerId: alice.userId,
    partnerId: bob.userId,
    createdAt,
    expiresAt,
  });
  const record: RoomRecord = {
    id,
    guildId,
    origin,
    proposer: { person: toTradePerson(alice), characters: [], accepted: false },
    partner: { person: toTradePerson(bob), characters: [], accepted: false },
    revision: 0,
    createdAt: new Date(createdAt).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    announcement: null,
    tradeAt: null,
  };
  const room = tradingRoom(env, id);
  await room.create(record);
  return { id, room };
}

class Visitor {
  readonly events: Array<RoomEvent> = [];
  readonly socket: WebSocket;

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", ({ data }) => {
      this.events.push(RoomEventSchema.parse(JSON.parse(String(data))));
    });
    socket.accept();
  }

  get room(): TradingRoom | undefined {
    return this.events.findLast((event) => event.type === "room")?.room;
  }

  get chat() {
    return this.events.flatMap((event) => (event.type === "messages" ? event.messages : []));
  }

  get problems() {
    return this.events.flatMap((event) => (event.type === "problem" ? [event.problem] : []));
  }

  send(command: unknown) {
    this.socket.send(JSON.stringify(command));
  }
}

async function enter(room: ReturnType<typeof tradingRoom>, user: GuildUser) {
  const response = await room.fetch(`https://trading-room/?userId=${user.userId}`, {
    headers: { upgrade: "websocket" },
  });
  if (!response.webSocket) {
    throw new Error(`No socket: ${response.status}`);
  }
  sockets.push(response.webSocket);
  return new Visitor(response.webSocket);
}

async function skipCountdown(room: ReturnType<typeof tradingRoom>) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + TRADE_COUNTDOWN_MS });
  try {
    expect(await runDurableObjectAlarm(room)).toBe(true);
  } finally {
    vi.useRealTimers();
  }
}

async function acceptedRoom() {
  const { id, room } = await openRoom();
  const [a, b] = [await enter(room, alice), await enter(room, bob)];
  a.send({ type: "add", characterId: "1" });
  b.send({ type: "add", characterId: "3" });
  await vi.waitFor(() => {
    expect(a.room?.revision).toBe(2);
  });
  a.send({ type: "say", text: "deal" });
  a.send({ type: "accept", revision: 2 });
  b.send({ type: "accept", revision: 2 });
  await vi.waitFor(() => {
    expect(a.room?.tradeInMs).toEqual(expect.any(Number));
  });
  return { id, room, a, b };
}

async function agreedRoom() {
  const { id, room, a, b } = await acceptedRoom();
  await skipCountdown(room);
  await vi.waitFor(() => {
    for (const visitor of [a, b]) {
      expect(visitor.events.at(-1)).toEqual({ type: "agreed", tradeId: id });
    }
  });
  return { id, room };
}

describe("trading rooms", () => {
  it("shows who is in the room", async () => {
    const { room } = await openRoom();
    const a = await enter(room, alice);
    await vi.waitFor(() => {
      expect(a.room).toMatchObject({ proposer: { online: true }, partner: { online: false } });
    });

    const b = await enter(room, bob);
    await vi.waitFor(() => {
      expect(a.room?.partner.online).toBe(true);
    });

    b.socket.close();
    await vi.waitFor(() => {
      expect(a.room?.partner.online).toBe(false);
    });
  });

  it("turns away anyone who is not trading", async () => {
    const { room } = await openRoom();

    const response = await room.fetch("https://trading-room/?userId=3", {
      headers: { upgrade: "websocket" },
    });

    expect(response.status).toBe(404);
  });

  it("lets each member change only their own offer", async () => {
    const { room } = await openRoom();
    const a = await enter(room, alice);

    a.send({ type: "add", characterId: "1" });
    a.send({ type: "add", characterId: "3" });
    a.send({ type: "add", characterId: "2" });
    a.send({ type: "remove", characterId: "1" });

    await vi.waitFor(() => {
      expect(a.room?.revision).toBe(3);
    });
    expect(a.room?.proposer.characters.map(({ id }) => id)).toEqual(["2"]);
    expect(a.room?.partner.characters).toEqual([]);
    expect(a.problems).toEqual(["not-yours"]);
  });

  it("carries the chat, also to whoever joins later", async () => {
    const { room } = await openRoom();
    const a = await enter(room, alice);
    a.send({ type: "say", text: "  hi!  " });
    a.send({ type: "say", text: "   " });
    a.send({ type: "say", text: "there?" });
    await vi.waitFor(() => {
      expect(a.chat).toHaveLength(2);
    });

    const b = await enter(room, bob);
    await vi.waitFor(() => {
      expect(b.chat).toMatchObject([
        { id: 1, userId: alice.userId, text: "hi!" },
        { id: 2, userId: alice.userId, text: "there?" },
      ]);
    });
  });

  it("takes back both acceptances when an offer changes", async () => {
    const { room } = await openRoom();
    const [a, b] = [await enter(room, alice), await enter(room, bob)];
    a.send({ type: "add", characterId: "1" });
    b.send({ type: "add", characterId: "3" });
    await vi.waitFor(() => {
      expect(a.room?.revision).toBe(2);
    });
    a.send({ type: "accept", revision: 2 });
    await vi.waitFor(() => {
      expect(b.room?.proposer.accepted).toBe(true);
    });

    a.send({ type: "add", characterId: "2" });
    b.send({ type: "accept", revision: 2 });
    b.send({ type: "say", text: "wait" });

    await vi.waitFor(() => {
      expect(b.chat).toHaveLength(1);
    });
    expect(b.room).toMatchObject({
      proposer: { accepted: false },
      partner: { accepted: false },
    });
  });

  it("makes the trade 3 seconds after both accept, and not before", async () => {
    const { id, room, a } = await acceptedRoom();
    expect(a.room?.tradeInMs).toBeGreaterThan(TRADE_COUNTDOWN_MS - 1000);
    expect(a.room?.tradeInMs).toBeLessThanOrEqual(TRADE_COUNTDOWN_MS);

    await runDurableObjectAlarm(room);
    expect(await findTrade(env, guildId, id)).toBeNull();

    await vi.waitFor(() => {
      expect(a.events.at(-1)).toEqual({ type: "agreed", tradeId: id });
    }, TRADE_COUNTDOWN_MS + 1500);
  });

  it.each([
    ["takes it back", { type: "withdraw" }, { proposer: true, partner: false }],
    [
      "changes their offer",
      { type: "remove", characterId: "3" },
      { proposer: false, partner: false },
    ],
  ])("stops the countdown when someone %s", async (_, command, accepted) => {
    const { id, room, a, b } = await acceptedRoom();

    b.send(command);

    await vi.waitFor(() => {
      expect(a.room).toMatchObject({
        tradeInMs: null,
        proposer: { accepted: accepted.proposer },
        partner: { accepted: accepted.partner },
      });
    });
    await skipCountdown(room);
    expect(await findTrade(env, guildId, id)).toBeNull();
    expect(await room.get()).not.toBeNull();
  });

  it("does not restart the countdown when someone accepts again", async () => {
    const { room, a, b } = await acceptedRoom();
    const alarm = () => runInDurableObject(room, (_, { storage }) => storage.getAlarm());
    const before = await alarm();

    a.send({ type: "accept", revision: 2 });
    a.send({ type: "say", text: "yes" });
    await vi.waitFor(() => {
      expect(b.chat.at(-1)?.text).toBe("yes");
    });

    expect(await alarm()).toBe(before);
  });

  it("becomes a trade once both accept", async () => {
    const { id } = await agreedRoom();

    expect(await findTrade(env, guildId, id)).toMatchObject({
      kind: "online",
      proposer: { characters: [{ id: "1" }] },
      partner: { characters: [{ id: "3" }] },
    });
    const { trades, rooms } = await listTrades(env, guildId, bob.userId);
    expect(trades.map((trade) => trade.id)).toEqual([id]);
    expect(rooms).toEqual([]);
  });

  it("deletes itself and its chat once it became a trade", async () => {
    const { id, room } = await agreedRoom();

    expect(await store.getRoom(id)).toBeUndefined();
    await runInDurableObject(room, (_, { storage }) => {
      expect(Array.from(storage.kv.list())).toEqual([]);
    });
    expect(await runDurableObjectAlarm(room)).toBe(false);
    expect(await findTrade(env, guildId, id)).not.toBeNull();
  });

  it("drops characters that left a collection instead of making the trade", async () => {
    const { room } = await openRoom();
    const [a, b] = [await enter(room, alice), await enter(room, bob)];
    a.send({ type: "add", characterId: "1" });
    b.send({ type: "add", characterId: "3" });
    await vi.waitFor(() => {
      expect(a.room?.revision).toBe(2);
    });
    await store.recordDivorce(alice.userId, "Trader 1 (T)", Date.now());

    a.send({ type: "accept", revision: 2 });
    b.send({ type: "accept", revision: 2 });
    await vi.waitFor(() => {
      expect(a.room?.tradeInMs).toEqual(expect.any(Number));
    });
    await skipCountdown(room);

    await vi.waitFor(() => {
      expect(b.problems).toEqual(["characters-gone"]);
    });
    expect(b.room).toMatchObject({
      proposer: { characters: [], accepted: false },
      partner: { characters: [{ id: "3" }], accepted: false },
    });
  });

  it("closes and deletes itself after an hour without a trade", async () => {
    const { id, room } = await openRoom(Date.now() - ROOM_TTL_MS + 400);
    const a = await enter(room, alice);

    await vi.waitFor(() => {
      expect(a.events.at(-1)).toEqual({ type: "closed" });
    }, 5000);

    await vi.waitFor(async () => {
      expect(await room.get()).toBeNull();
    });
    expect(await store.getRoom(id)).toBeUndefined();
  });

  it("is deleted when whoever opened it cancels it, and only then", async () => {
    const { id, room } = await openRoom();
    const [a, b] = [await enter(room, alice), await enter(room, bob)];

    b.send({ type: "cancel" });
    b.send({ type: "say", text: "still here" });
    await vi.waitFor(() => {
      expect(a.chat).toHaveLength(1);
    });
    a.send({ type: "cancel" });

    await vi.waitFor(() => {
      for (const visitor of [a, b]) {
        expect(visitor.events.at(-1)).toEqual({ type: "cancelled" });
      }
    });
    expect(await room.get()).toBeNull();
    expect(await store.getRoom(id)).toBeUndefined();
    expect((await listTrades(env, guildId, alice.userId)).trades).toEqual([]);
  });

  it("is shared by the two members until it closes", async () => {
    const { id } = await openRoom();
    const again = await store.openRoom({
      roomId: "another",
      proposerId: bob.userId,
      partnerId: alice.userId,
      createdAt: Date.now(),
      expiresAt: Date.now() + ROOM_TTL_MS,
    });

    expect(again.roomId).toBe(id);
  });
});
