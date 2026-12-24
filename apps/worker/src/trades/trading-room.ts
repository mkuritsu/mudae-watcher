import type {
  ChatMessage,
  RoomEvent,
  TradingRoom as TradingRoomDetails,
} from "@mudae-watcher/api-contract";
import { MAX_TRADE_CHARACTERS, RoomCommand } from "@mudae-watcher/api-contract";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { guild } from "../guilds/guild.ts";
import { closeSocket, sendTo } from "../sockets.ts";
import { announceRoom } from "./announce.ts";
import { createTrade, publishTrade, toTradeCharacter } from "./create.ts";
import type { RoomRecord, SideName } from "./room-state.ts";
import { canAccept, dueAt, sideOf, toTradingRoom, withAccepted, withOffers } from "./room-state.ts";

const ROOM_KEY = "room";
const MESSAGE_PREFIX = "message:";
const MAX_MESSAGES = 200;

const Attachment = z.compile(z.object({ userId: z.string() }));

function messageKey(id: number) {
  return MESSAGE_PREFIX + String(id).padStart(10, "0");
}

export class TradingRoom extends DurableObject<Env> {
  private queue: Promise<void> = Promise.resolve();

  async create(room: RoomRecord): Promise<void> {
    this.ctx.storage.kv.put(ROOM_KEY, room);
    await this.ctx.storage.setAlarm(Date.parse(room.expiresAt));
    this.ctx.waitUntil(this.invite(room));
  }

  get(): TradingRoomDetails | null {
    const room = this.stored();
    return room ? this.view(room) : null;
  }

  override fetch(request: Request): Response {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const room = this.stored();
    const userId = new URL(request.url).searchParams.get("userId");
    if (!room || userId === null || !sideOf(room, userId)) {
      return new Response("Unknown room", { status: 404 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [userId]);
    server.serializeAttachment({ userId });
    send(server, { type: "messages", messages: this.messages() });
    this.broadcast({ type: "room", room: this.view(room) });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const sender = Attachment.safeParse(ws.deserializeAttachment());
    const command = parseCommand(message);
    if (sender.success && command) {
      await this.enqueue(() => this.handle(ws, sender.data.userId, command));
    }
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    closeSocket(ws, code, reason);
    this.left(ws);
  }

  override webSocketError(ws: WebSocket): void {
    closeSocket(ws, 1011, "WebSocket error");
    this.left(ws);
  }

  override async alarm(): Promise<void> {
    await this.enqueue(async () => {
      const room = this.stored();
      if (!room) {
        return;
      }
      if (dueAt(room) > Date.now()) {
        await this.ctx.storage.setAlarm(dueAt(room));
      } else if (room.tradeAt === null) {
        await this.close(room, { type: "closed" });
      } else {
        await this.finish(room);
      }
    });
  }

  private async close(room: RoomRecord, reason: RoomEvent): Promise<void> {
    await guild(this.env, room.guildId).removeRoom(room.id);
    await this.ctx.storage.deleteAll();
    this.broadcast(reason);
    for (const socket of this.ctx.getWebSockets()) {
      closeSocket(socket, 1000, "The room closed");
    }
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async invite(room: RoomRecord): Promise<void> {
    const announcement = await announceRoom(this.env, room.origin, room.guildId, {
      id: room.id,
      proposerId: room.proposer.person.id,
      partnerId: room.partner.person.id,
    });
    const current = this.stored();
    if (current) {
      await this.save({ ...current, announcement });
    }
  }

  private async handle(ws: WebSocket, userId: string, command: RoomCommand): Promise<void> {
    const room = this.stored();
    const side = room && sideOf(room, userId);
    if (!side) {
      return;
    }
    switch (command.type) {
      case "add":
        return this.add(ws, room, side, command.characterId);
      case "remove": {
        const { characters } = room[side];
        const left = characters.filter(({ id }) => id !== command.characterId);
        if (left.length < characters.length) {
          await this.save(withOffers(room, { [side]: left }));
        }
        return;
      }
      case "accept": {
        if (canAccept(room, side, command.revision)) {
          await this.save(withAccepted(room, side, true, Date.now()));
        }
        return;
      }
      case "withdraw":
        await this.save(withAccepted(room, side, false, Date.now()));
        return;
      case "cancel":
        if (side === "proposer") {
          await this.close(room, { type: "cancelled" });
        }
        return;
      case "say":
        this.say(userId, command.text);
    }
  }

  private async add(
    ws: WebSocket,
    room: RoomRecord,
    side: SideName,
    characterId: string,
  ): Promise<void> {
    const { characters, person } = room[side];
    if (characters.some(({ id }) => id === characterId)) {
      return;
    }
    if (characters.length >= MAX_TRADE_CHARACTERS) {
      send(ws, { type: "problem", problem: "offer-full" });
      return;
    }
    const [owned] = await guild(this.env, room.guildId).ownedCharacters(person.id, [characterId]);
    const current = this.stored();
    if (!owned || !current) {
      send(ws, { type: "problem", problem: "not-yours" });
      return;
    }
    await this.save(withOffers(current, { [side]: [...characters, toTradeCharacter(owned)] }));
  }

  private async finish(room: RoomRecord): Promise<void> {
    try {
      const created = await createTrade(this.env, {
        id: room.id,
        guildId: room.guildId,
        kind: "online",
        proposerId: room.proposer.person.id,
        partnerId: room.partner.person.id,
        gives: room.proposer.characters.map(({ id }) => id),
        wants: room.partner.characters.map(({ id }) => id),
      });
      if (!created.ok) {
        await this.dropLostCharacters();
        return;
      }
      const { trade } = created;
      await this.close(room, { type: "agreed", tradeId: trade.id });
      this.ctx.waitUntil(publishTrade(this.env, room.origin, room.guildId, trade));
    } catch (error: unknown) {
      console.error(`Could not save the trade of room ${room.id}:`, error);
      await this.save(withOffers(this.stored() ?? room, {}));
      this.broadcast({ type: "problem", problem: "error" });
    }
  }

  private async dropLostCharacters(): Promise<void> {
    const room = this.stored();
    if (!room) {
      return;
    }
    const store = guild(this.env, room.guildId);
    const [proposer, partner] = await Promise.all(
      [room.proposer, room.partner].map(async ({ person, characters }) => {
        const owned = await store.ownedCharacters(
          person.id,
          characters.map(({ id }) => id),
        );
        return owned.map(toTradeCharacter);
      }),
    );
    await this.save(
      withOffers(room, { ...(proposer && { proposer }), ...(partner && { partner }) }),
    );
    this.broadcast({ type: "problem", problem: "characters-gone" });
  }

  private say(userId: string, text: string): void {
    const { kv } = this.ctx.storage;
    const [last] = kv.list<ChatMessage>({ prefix: MESSAGE_PREFIX, reverse: true, limit: 1 });
    const id = (last?.[1].id ?? 0) + 1;
    const message: ChatMessage = { id, userId, text, sentAt: new Date().toISOString() };
    kv.put(messageKey(id), message);
    if (id > MAX_MESSAGES) {
      kv.delete(messageKey(id - MAX_MESSAGES));
    }
    this.broadcast({ type: "messages", messages: [message] });
  }

  private messages(): Array<ChatMessage> {
    return Array.from(
      this.ctx.storage.kv.list<ChatMessage>({ prefix: MESSAGE_PREFIX }),
      ([, message]) => message,
    );
  }

  private stored(): RoomRecord | undefined {
    return this.ctx.storage.kv.get<RoomRecord>(ROOM_KEY);
  }

  private async save(room: RoomRecord): Promise<void> {
    const before = this.stored();
    this.ctx.storage.kv.put(ROOM_KEY, room);
    this.broadcast({ type: "room", room: this.view(room) });
    if (!before || dueAt(before) !== dueAt(room)) {
      await this.ctx.storage.setAlarm(dueAt(room));
    }
  }

  private left(ws: WebSocket): void {
    const room = this.stored();
    if (room) {
      this.broadcast({ type: "room", room: this.view(room, ws) }, ws);
    }
  }

  private view(room: RoomRecord, leaving?: WebSocket): TradingRoomDetails {
    const isOnline = (userId: string) =>
      this.ctx
        .getWebSockets(userId)
        .some((socket) => socket !== leaving && socket.readyState === WebSocket.OPEN);
    return toTradingRoom(room, isOnline, Date.now());
  }

  private broadcast(event: RoomEvent, except?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== except && socket.readyState === WebSocket.OPEN) {
        send(socket, event);
      }
    }
  }
}

function send(socket: WebSocket, event: RoomEvent) {
  sendTo(socket, JSON.stringify(event));
}

function parseCommand(message: string | ArrayBuffer): RoomCommand | null {
  try {
    return typeof message === "string"
      ? (RoomCommand.safeParse(JSON.parse(message)).data ?? null)
      : null;
  } catch {
    return null;
  }
}

export function tradingRoom(env: Env, roomId: string) {
  return env.TRADING_ROOMS.getByName(roomId);
}
