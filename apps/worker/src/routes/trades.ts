import type {
  ApiError,
  ListTradeChannelsResponse,
  ListTradesResponse,
  TradeChannelResponse,
  TradeResponse,
  TradingRoomResponse,
} from "@mudae-watcher/api-contract";
import {
  CreateTradeRequest,
  OpenTradingRoomRequest,
  SetTradeChannelRequest,
} from "@mudae-watcher/api-contract";
import type { Context } from "hono";
import { Hono } from "hono";

import { guild } from "../guilds/guild.ts";
import { syncs } from "../syncs/syncs.ts";
import { cancelTrade } from "../trades/cancel.ts";
import { createTrade, publishTrade, toTradePerson } from "../trades/create.ts";
import { findTrade, listTrades } from "../trades/listing.ts";
import { ROOM_TTL_MS } from "../trades/room-state.ts";
import type { RoomEntry } from "../trades/trade-index.ts";
import { tradingRoom } from "../trades/trading-room.ts";
import { botFailed, refuseSocket, requireManager, requireMember } from "./guild-access.ts";
import type { WebEnv } from "./web-login.ts";
import { requireLogin } from "./web-login.ts";

const ONLY_ADMINS = "Only admins can choose the trade channel";

function memberNotFound(c: Context) {
  return c.json({ error: "Member not found" } satisfies ApiError, 404);
}

function tradeNotFound(c: Context) {
  return c.json({ error: "Trade not found" } satisfies ApiError, 404);
}

async function readBody<T>(
  c: Context,
  schema: { safeParse(data: unknown): { data?: T | undefined } },
): Promise<T | null> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return schema.safeParse(body).data ?? null;
}

async function list(c: Context<WebEnv, "/guilds/:guildId/trades">) {
  const guildId = c.req.param("guildId");
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const [{ trades, rooms }, channel] = await Promise.all([
    listTrades(c.env, guildId, c.var.session.userId),
    guild(c.env, guildId).tradeChannel(),
  ]);
  return c.json({ trades, rooms, channel } satisfies ListTradesResponse);
}

async function create(c: Context<WebEnv, "/guilds/:guildId/trades">) {
  const guildId = c.req.param("guildId");
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const { userId } = c.var.session;
  const request = await readBody(c, CreateTradeRequest);
  if (!request || request.partnerId === userId) {
    return c.json({ error: "Invalid trade" } satisfies ApiError, 400);
  }
  const result = await createTrade(c.env, {
    id: crypto.randomUUID(),
    guildId,
    kind: "offline",
    proposerId: userId,
    ...request,
  });
  if (!result.ok) {
    return result.reason === "unknown-member"
      ? memberNotFound(c)
      : c.json(
          {
            error: "Some of these characters aren’t in their owner’s collection anymore",
          } satisfies ApiError,
          409,
        );
  }
  const { origin } = new URL(c.req.url);
  const announcement = await publishTrade(c.env, origin, guildId, result.trade);
  return c.json(
    {
      trade: { ...result.trade, announcement, completedAt: null, cancelled: null },
    } satisfies TradeResponse,
    201,
  );
}

async function show(c: Context<WebEnv, "/guilds/:guildId/trades/:tradeId">) {
  const { guildId, tradeId } = c.req.param();
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const trade = await findTrade(c.env, guildId, tradeId);
  return trade ? c.json({ trade } satisfies TradeResponse) : tradeNotFound(c);
}

async function cancel(c: Context<WebEnv, "/guilds/:guildId/trades/:tradeId/cancel">) {
  const { guildId, tradeId } = c.req.param();
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const result = await cancelTrade(c.env, guildId, tradeId, c.var.session.userId);
  if (result.ok) {
    return c.json({ trade: result.trade } satisfies TradeResponse);
  }
  return result.reason === "completed"
    ? c.json({ error: "This trade was already made" } satisfies ApiError, 409)
    : tradeNotFound(c);
}

async function openRoom(c: Context<WebEnv, "/guilds/:guildId/trading-rooms">) {
  const guildId = c.req.param("guildId");
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access.response;
  }
  const { userId } = c.var.session;
  const request = await readBody(c, OpenTradingRoomRequest);
  if (!request || request.partnerId === userId) {
    return c.json({ error: "Expected another member’s ID" } satisfies ApiError, 400);
  }
  const { partnerId } = request;
  const store = guild(c.env, guildId);
  const [proposer, partner] = await Promise.all([store.getUser(userId), store.getUser(partnerId)]);
  if (!proposer || !partner) {
    return memberNotFound(c);
  }
  const createdAt = Date.now();
  const opened: RoomEntry = {
    roomId: crypto.randomUUID(),
    proposerId: userId,
    partnerId,
    createdAt,
    expiresAt: createdAt + ROOM_TTL_MS,
  };
  const { roomId, expiresAt } = await store.openRoom(opened);
  const created = roomId === opened.roomId;
  const room = tradingRoom(c.env, roomId);
  if (created) {
    try {
      await room.create({
        id: roomId,
        guildId,
        origin: new URL(c.req.url).origin,
        proposer: { person: toTradePerson(proposer), characters: [], accepted: false },
        partner: { person: toTradePerson(partner), characters: [], accepted: false },
        revision: 0,
        tradeAt: null,
        createdAt: new Date(createdAt).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
        announcement: null,
      });
    } catch (error: unknown) {
      await store.removeRoom(roomId);
      throw error;
    }
  }
  const details = await room.get();
  return details
    ? c.json({ room: details } satisfies TradingRoomResponse, created ? 201 : 200)
    : roomNotFound(c);
}

function roomNotFound(c: Context) {
  return c.json({ error: "Trading room not found" } satisfies ApiError, 404);
}

type RoomPath = "/guilds/:guildId/trading-rooms/:roomId";

async function enterRoom(c: Context<WebEnv, RoomPath | `${RoomPath}/socket`>) {
  const { guildId, roomId } = c.req.param();
  const access = await requireMember(c, guildId);
  if (!access.ok) {
    return access;
  }
  const { userId } = c.var.session;
  const entry = await guild(c.env, guildId).getRoom(roomId);
  return entry && [entry.proposerId, entry.partnerId].includes(userId)
    ? ({ ok: true, room: tradingRoom(c.env, roomId), userId } as const)
    : ({ ok: false, response: roomNotFound(c) } as const);
}

async function showRoom(c: Context<WebEnv, RoomPath>) {
  const entered = await enterRoom(c);
  if (!entered.ok) {
    return entered.response;
  }
  const room = await entered.room.get();
  return room ? c.json({ room } satisfies TradingRoomResponse) : roomNotFound(c);
}

export async function roomSocket(c: Context<WebEnv, `${RoomPath}/socket`>) {
  const refused = refuseSocket(c);
  if (refused) {
    return refused;
  }
  const entered = await enterRoom(c);
  if (!entered.ok) {
    return entered.response;
  }
  const url = new URL("https://trading-room/");
  url.search = new URLSearchParams({ userId: entered.userId }).toString();
  const response = await entered.room.fetch(url, { headers: { upgrade: "websocket" } });
  return new Response(null, { status: response.status, webSocket: response.webSocket });
}

async function listChannels(c: Context<WebEnv, "/guilds/:guildId/trade-channels">) {
  const guildId = c.req.param("guildId");
  const access = await requireManager(c, guildId, ONLY_ADMINS);
  if (!access.ok) {
    return access.response;
  }
  const answer = await syncs(c.env).askBot({ kind: "list-channels", guildId });
  return answer?.kind === "channels"
    ? c.json({ channels: answer.channels } satisfies ListTradeChannelsResponse)
    : botFailed(c, answer);
}

async function showChannel(c: Context<WebEnv, "/guilds/:guildId/trade-channel">) {
  const guildId = c.req.param("guildId");
  const access = await requireManager(c, guildId, ONLY_ADMINS);
  if (!access.ok) {
    return access.response;
  }
  const channel = await guild(c.env, guildId).tradeChannel();
  return c.json({ channel } satisfies TradeChannelResponse);
}

async function setChannel(c: Context<WebEnv, "/guilds/:guildId/trade-channel">) {
  const guildId = c.req.param("guildId");
  const access = await requireManager(c, guildId, ONLY_ADMINS);
  if (!access.ok) {
    return access.response;
  }
  const request = await readBody(c, SetTradeChannelRequest);
  if (!request) {
    return c.json({ error: "Expected a channel ID" } satisfies ApiError, 400);
  }
  const { channelId } = request;
  if (channelId === null) {
    await guild(c.env, guildId).setTradeChannel(null);
    return c.json({ channel: null } satisfies TradeChannelResponse);
  }
  const answer = await syncs(c.env).askBot({ kind: "list-channels", guildId });
  if (answer?.kind !== "channels") {
    return botFailed(c, answer);
  }
  const channel = answer.channels.find(({ id }) => id === channelId);
  if (!channel) {
    return c.json({ error: "Mudae Watcher can’t post in that channel" } satisfies ApiError, 404);
  }
  await guild(c.env, guildId).setTradeChannel(channel);
  return c.json({ channel } satisfies TradeChannelResponse);
}

export const tradeService = new Hono<WebEnv>()
  .get("/guilds/:guildId/trades", requireLogin, list)
  .post("/guilds/:guildId/trades", requireLogin, create)
  .get("/guilds/:guildId/trades/:tradeId", requireLogin, show)
  .post("/guilds/:guildId/trades/:tradeId/cancel", requireLogin, cancel)
  .post("/guilds/:guildId/trading-rooms", requireLogin, openRoom)
  .get("/guilds/:guildId/trading-rooms/:roomId", requireLogin, showRoom)
  .get("/guilds/:guildId/trade-channels", requireLogin, listChannels)
  .get("/guilds/:guildId/trade-channel", requireLogin, showChannel)
  .put("/guilds/:guildId/trade-channel", requireLogin, setChannel);
