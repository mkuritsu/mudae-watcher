import type { SyncEvent } from "@mudae-watcher/api-contract";
import type {
  BotSyncMessage,
  GuildUser,
  RecordHaremPageRequest,
} from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { uniqueNames } from "./character-names.ts";
import type { CollectionResult } from "./guild.ts";
import type { SyncPhase, SyncRecord } from "./sync-state.ts";
import {
  expire,
  finish,
  isActive,
  isListening,
  listeningSyncs,
  newSync,
  notFound,
  nextAlarm,
  pageStep,
  readPages,
  startSaving,
  toSync,
  visibleSyncs,
} from "./sync-state.ts";
import { SyncTables } from "./sync-tables.ts";

const SYNC_PREFIX = "sync:";
const MIN_ALARM_DELAY_MS = 1000;
const BOT_TAG = "bot";

const ViewerAttachment = z.compile(z.object({ guildId: z.string(), userId: z.string() }));

export type StartResult = { ok: true; record: SyncRecord } | { ok: false; record: SyncRecord };

function guildTag(guildId: string) {
  return `guild:${guildId}`;
}

// The one place that coordinates syncs: it tells the bot whose `$mm` to read, collects its pages,
// has the guild match the names in the catalog and save them, and streams every step to the
// website. Its WebSockets hibernate (pings are answered without waking it), and everything it
// knows is in storage, so it can be evicted between any two events.
export class Syncs extends DurableObject<Env> {
  private readonly tables: SyncTables;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.tables = new SyncTables(ctx.storage);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // `/bot` for the bot's socket, `/viewer?guildId=&userId=` for a logged-in website visitor's.
  // The worker authenticates both before forwarding the upgrade here.
  override fetch(request: Request): Response {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const url = new URL(request.url);
    const { 0: client, 1: server } = new WebSocketPair();
    if (url.pathname === "/bot") {
      this.ctx.acceptWebSocket(server, [BOT_TAG]);
      server.send(JSON.stringify(this.botMessage()));
    } else {
      const viewer = ViewerAttachment.safeParse({
        guildId: url.searchParams.get("guildId"),
        userId: url.searchParams.get("userId"),
      });
      if (!viewer.success) {
        return new Response("Unknown socket", { status: 404 });
      }
      this.ctx.acceptWebSocket(server, [guildTag(viewer.data.guildId)]);
      server.serializeAttachment(viewer.data);
      server.send(JSON.stringify(this.viewerMessage(viewer.data.guildId, viewer.data.userId)));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(): void {}

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    closeSocket(ws, code, reason);
  }

  override webSocketError(ws: WebSocket): void {
    closeSocket(ws, 1011, "WebSocket error");
  }

  activeSync(guildId: string, userId: string): SyncRecord | undefined {
    return this.records().find(
      (record) => record.guildId === guildId && record.userId === userId && isActive(record),
    );
  }

  // The bot listens for the user's `$mm` from now until the sync's first deadline.
  async startHarem(guildId: string, userId: string): Promise<StartResult> {
    const existing = this.activeSync(guildId, userId);
    if (existing) {
      return { ok: false, record: existing };
    }
    const record = newSync(
      { id: crypto.randomUUID(), guildId, kind: "harem", userId, requestedBy: userId, user: null },
      Date.now(),
    );
    this.replaceFinished(record);
    await this.changed(guildId);
    return { ok: true, record };
  }

  async startList(
    guildId: string,
    user: GuildUser,
    requestedBy: string,
    names: ReadonlyArray<string>,
  ): Promise<StartResult> {
    const existing = this.activeSync(guildId, user.userId);
    if (existing) {
      return { ok: false, record: existing };
    }
    const now = Date.now();
    const record = startSaving(
      newSync(
        { id: crypto.randomUUID(), guildId, kind: "list", userId: user.userId, requestedBy, user },
        now,
      ),
      now,
    );
    this.replaceFinished(record);
    await this.changed(guildId);
    await this.save(record, uniqueNames(names));
    return { ok: true, record: this.get(record.id) ?? record };
  }

  async cancel(guildId: string, userId: string, viewerId: string): Promise<boolean> {
    const record = this.activeSync(guildId, userId);
    if (
      !record ||
      !isListening(record) ||
      (record.userId !== viewerId && record.requestedBy !== viewerId)
    ) {
      return false;
    }
    this.ctx.storage.kv.delete(SYNC_PREFIX + record.id);
    this.tables.drop(record.id);
    await this.changed(guildId);
    return true;
  }

  // Returns false once the sync stopped listening, so the bot forgets it.
  async recordHaremPage(syncId: string, request: RecordHaremPageRequest): Promise<boolean> {
    const now = Date.now();
    const record = this.get(syncId);
    const step = record?.userId === request.user.userId && pageStep(record, request, now);
    if (!record || !step) {
      return false;
    }
    const pagesRead = this.tables.savePage(syncId, request.page, request.names, step.restart);
    const reading = readPages({ ...record, user: request.user }, request, pagesRead, now);
    if (pagesRead < request.pageCount) {
      this.put(reading);
      await this.changed(record.guildId);
      return true;
    }
    const names = uniqueNames(this.tables.pageNames(syncId));
    const saving = startSaving(reading, now);
    this.put(saving);
    this.tables.drop(syncId);
    await this.changed(record.guildId);
    await this.save(saving, names);
    return true;
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    for (const record of this.records()) {
      const expired = expire(record, now);
      if (expired !== record) {
        this.end(record, expired.phase);
      } else if (!isActive(record) && record.expiresAt <= now) {
        this.ctx.storage.kv.delete(SYNC_PREFIX + record.id);
        this.broadcast([record.guildId]);
      }
    }
    await this.scheduleAlarm();
  }

  private async save(record: SyncRecord, names: ReadonlyArray<string>): Promise<void> {
    let phase: SyncPhase;
    try {
      const result = await this.commit(record, names);
      phase =
        result.status === "saved" ? { status: "done", ...result.changes } : notFound(result.names);
    } catch (error: unknown) {
      console.error(`Could not save sync ${record.id}:`, error);
      phase = { status: "failed", reason: "error", names: [], nameCount: 0 };
    }
    const current = this.get(record.id);
    if (current) {
      this.end(current, phase);
      await this.scheduleAlarm();
    }
  }

  private commit(record: SyncRecord, names: ReadonlyArray<string>): Promise<CollectionResult> {
    if (!record.user) {
      throw new Error(`Sync ${record.id} has no user to give the characters to`);
    }
    const guild = this.env.GUILDS.getByName(record.guildId);
    return record.kind === "harem"
      ? guild.replaceCollection(record.user, names)
      : guild.addCharacters(record.user, names);
  }

  private end(record: SyncRecord, phase: SyncPhase): void {
    this.put(finish(record, phase, Date.now()));
    this.tables.drop(record.id);
    this.broadcast([record.guildId]);
  }

  private get(syncId: string): SyncRecord | undefined {
    return this.ctx.storage.kv.get<SyncRecord>(SYNC_PREFIX + syncId);
  }

  private put(record: SyncRecord): void {
    this.ctx.storage.kv.put(SYNC_PREFIX + record.id, record);
  }

  private records(): Array<SyncRecord> {
    return Array.from(
      this.ctx.storage.kv.list<SyncRecord>({ prefix: SYNC_PREFIX }),
      ([, record]) => record,
    );
  }

  // A new sync replaces the finished ones of the same collection.
  private replaceFinished(record: SyncRecord): void {
    for (const previous of this.records()) {
      if (previous.guildId === record.guildId && previous.userId === record.userId) {
        this.ctx.storage.kv.delete(SYNC_PREFIX + previous.id);
        this.tables.drop(previous.id);
      }
    }
    this.put(record);
  }

  private async changed(guildId: string): Promise<void> {
    this.broadcast([guildId]);
    await this.scheduleAlarm();
  }

  // The next sync to expire.
  private async scheduleAlarm(): Promise<void> {
    const at = nextAlarm(
      this.records().map((record) => record.expiresAt),
      Date.now() + MIN_ALARM_DELAY_MS,
    );
    if (at === null) {
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.ctx.storage.setAlarm(at);
    }
  }

  private botMessage(): BotSyncMessage {
    return { type: "listening", syncs: listeningSyncs(this.records()) };
  }

  private viewerMessage(guildId: string, userId: string): SyncEvent {
    return {
      type: "syncs",
      syncs: visibleSyncs(this.records(), guildId, userId).map(toSync),
    };
  }

  private broadcast(guildIds: Iterable<string>): void {
    const bot = JSON.stringify(this.botMessage());
    for (const socket of this.ctx.getWebSockets(BOT_TAG)) {
      send(socket, bot);
    }
    for (const guildId of new Set(guildIds)) {
      for (const socket of this.ctx.getWebSockets(guildTag(guildId))) {
        const viewer = ViewerAttachment.safeParse(socket.deserializeAttachment());
        if (viewer.success) {
          send(socket, JSON.stringify(this.viewerMessage(guildId, viewer.data.userId)));
        }
      }
    }
  }
}

function send(socket: WebSocket, message: string) {
  try {
    socket.send(message);
  } catch (error: unknown) {
    console.error("Could not send to a sync socket:", error);
  }
}

// 1005 and 1006 only describe how a connection ended; they cannot be sent.
function closeSocket(ws: WebSocket, code: number, reason: string) {
  try {
    ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
  } catch {
    // The runtime already finished the closing handshake.
  }
}
