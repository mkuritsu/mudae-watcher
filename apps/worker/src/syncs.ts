import type { SyncEvent } from "@mudae-watcher/api-contract";
import type {
  BotSyncMessage,
  GuildUser,
  RecordHaremPageRequest,
} from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import type { FoundCharacter } from "./character-search.ts";
import { nameKey } from "./character-search.ts";
import type { CollectionChanges } from "./guild.ts";
import type { LookupReport, Pace, Pause, Throttle } from "./lookup-state.ts";
import {
  IN_FLIGHT,
  LOST_MS,
  RELAXED,
  easeUp,
  interleave,
  nextLookup,
  paceOf,
  slowDown,
} from "./lookup-state.ts";
import type { LookupMessage } from "./lookups.ts";
import type { SyncPhase, SyncRecord } from "./sync-state.ts";
import {
  LISTED_NAMES,
  distinctCharacters,
  expire,
  finish,
  isActive,
  isResolving,
  listeningSyncs,
  newSync,
  nextAlarm,
  pageStep,
  readPages,
  resolution,
  saving,
  startResolving,
  tally,
  toSync,
  uniqueNames,
  uniquelyNamed,
  visibleSyncs,
} from "./sync-state.ts";
import { SyncTables } from "./sync-tables.ts";

const SYNC_PREFIX = "sync:";
const THROTTLE_KEY = "throttle";
// mudae.net's characters rarely change, so a found name is not looked up again for a month.
const LOOKUP_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SEND_RETRY_MS = 30_000;
const MIN_ALARM_DELAY_MS = 1000;
const BOT_TAG = "bot";

const ViewerAttachment = z.compile(z.object({ guildId: z.string(), userId: z.string() }));

export type StartResult = { ok: true; record: SyncRecord } | { ok: false; record: SyncRecord };

function guildTag(guildId: string) {
  return `guild:${guildId}`;
}

// The one place that coordinates syncs: it tells the bot whose `$mm` to read, collects its pages,
// feeds the names to the lookup queue at the pace mudae.net allows, saves the result in the guild
// and streams every step to the website. Its WebSockets hibernate (pings are answered without
// waking it), and everything it knows is in storage, so it can be evicted between any two events.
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
    const unique = uniqueNames(names);
    const record = startResolving(
      newSync(
        { id: crypto.randomUUID(), guildId, kind: "list", userId: user.userId, requestedBy, user },
        now,
      ),
      unique.length,
      now,
    );
    this.replaceFinished(record);
    await this.lookUp(record, unique);
    return { ok: true, record: this.get(record.id) ?? record };
  }

  async cancel(guildId: string, userId: string, viewerId: string): Promise<boolean> {
    const record = this.activeSync(guildId, userId);
    if (!record || (record.userId !== viewerId && record.requestedBy !== viewerId)) {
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
    const resolving = startResolving(reading, names.length, now);
    this.put(resolving);
    await this.lookUp(resolving, names);
    return true;
  }

  // How the lookup queue must treat mudae.net right now.
  lookupPace(): Pace {
    return paceOf(this.throttle(), Date.now());
  }

  // A lookup batch's answers; `pause` when it had to stop early.
  async recordLookups(reports: ReadonlyArray<LookupReport>, pause: Pause | null): Promise<void> {
    const now = Date.now();
    const touched = new Set<string>();
    this.ctx.storage.transactionSync(() => {
      for (const report of reports) {
        const key = nameKey(report.name);
        const row = this.tables.lookup(report.syncId, key);
        if (!row || (row.status !== "sent" && row.status !== "queued")) {
          continue;
        }
        const update = nextLookup(row.failures, report, now);
        this.tables.update(report.syncId, key, update);
        if (update.status === "found") {
          this.tables.remember(key, update.character, now);
        }
        touched.add(report.syncId);
      }
    });
    const guilds = new Set<string>();
    if (pause) {
      this.setThrottle(slowDown(this.throttle(), pause, now));
      for (const record of this.records()) {
        if (isResolving(record)) {
          guilds.add(record.guildId);
        }
      }
    } else if (reports.some(({ status }) => status === "found" || status === "missing")) {
      this.setThrottle(easeUp(this.throttle()));
    }
    await this.progress(touched, guilds);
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
    this.tables.forgetFoundBefore(now - LOOKUP_TTL_MS);
    await this.pump(now);
    await this.scheduleAlarm();
  }

  // The user's own characters, by unique name, and the names mudae.net answered within a month
  // need no lookup; the rest wait for the queue.
  private async lookUp(record: SyncRecord, names: ReadonlyArray<string>): Promise<void> {
    const owned = await this.env.GUILDS.getByName(record.guildId).listCharacters(record.userId);
    const current = this.get(record.id);
    if (!current || !isResolving(current)) {
      return;
    }
    this.tables.queue(record.id, names, uniquelyNamed(owned), Date.now() - LOOKUP_TTL_MS);
    await this.progress([record.id], new Set([record.guildId]));
  }

  // Counts what the syncs resolved, keeps the queue fed and saves the syncs with every name found.
  private async progress(syncIds: Iterable<string>, guilds: Set<string>): Promise<void> {
    const now = Date.now();
    const settled: Array<string> = [];
    for (const syncId of syncIds) {
      const record = this.get(syncId);
      if (record && isResolving(record)) {
        const counts = this.tables.counts(syncId);
        this.put(tally(record, counts, now));
        guilds.add(record.guildId);
        if (resolution(counts).status !== "pending") {
          settled.push(syncId);
        }
      }
    }
    await this.pump(now);
    this.broadcast(guilds);
    for (const syncId of settled) {
      await this.settle(syncId);
    }
    await this.scheduleAlarm();
  }

  // Feeds the queue a few names at a time, the syncs taking turns, unless mudae.net asked to wait.
  private async pump(now: number): Promise<void> {
    this.tables.reclaimLost(now);
    const room = IN_FLIGHT - this.tables.inFlight();
    if (room <= 0 || this.throttle().pausedUntil > now) {
      return;
    }
    const rows = interleave(
      this.records()
        .filter((record) => isResolving(record) && !record.phase.saving)
        .map((record) => this.tables.sendable(record.id, now, room)),
      room,
    );
    if (rows.length === 0) {
      return;
    }
    this.tables.mark(rows, "sent", now + LOST_MS);
    try {
      await this.env.LOOKUPS.sendBatch(
        rows.map(({ syncId, name }): MessageSendRequest<LookupMessage> => ({
          body: { syncId, name },
        })),
      );
    } catch (error: unknown) {
      console.error("Could not queue lookups:", error);
      this.tables.mark(rows, "queued", now + SEND_RETRY_MS);
    }
  }

  private async settle(syncId: string): Promise<void> {
    const record = this.get(syncId);
    if (!record || !isResolving(record) || record.phase.saving) {
      return;
    }
    const result = resolution(this.tables.counts(syncId));
    switch (result.status) {
      case "pending":
        return;
      case "failed": {
        const status = result.reason === "not-found" ? "missing" : "failed";
        this.end(record, {
          status: "failed",
          reason: result.reason,
          names: this.tables.names(syncId, status, LISTED_NAMES),
          nameCount: result.count,
        });
        return;
      }
      case "ready":
        break;
    }
    this.put(saving(record));
    let phase: SyncPhase;
    try {
      const changes = await this.commit(record, distinctCharacters(this.tables.found(syncId)));
      phase = { status: "done", ...changes };
    } catch (error: unknown) {
      console.error(`Could not save sync ${syncId}:`, error);
      phase = { status: "failed", reason: "error", names: [], nameCount: 0 };
    }
    this.end(record, phase);
  }

  private commit(
    record: SyncRecord,
    characters: ReadonlyArray<FoundCharacter>,
  ): Promise<CollectionChanges> {
    if (!record.user) {
      throw new Error(`Sync ${record.id} has no user to give the characters to`);
    }
    const guild = this.env.GUILDS.getByName(record.guildId);
    return record.kind === "harem"
      ? guild.replaceCollection(record.user, characters)
      : guild.addCharacters(record.user, characters);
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

  private throttle(): Throttle {
    return this.ctx.storage.kv.get<Throttle>(THROTTLE_KEY) ?? RELAXED;
  }

  private setThrottle(throttle: Throttle): void {
    this.ctx.storage.kv.put(THROTTLE_KEY, throttle);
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

  // Expiries, names the queue may have lost, and the first name that may be sent again.
  private async scheduleAlarm(): Promise<void> {
    const now = Date.now();
    const queued = this.tables.inFlight() < IN_FLIGHT ? this.tables.nextDue("queued") : null;
    const at = nextAlarm(
      [
        ...this.records().map((record) => record.expiresAt),
        this.tables.nextDue("sent"),
        queued === null ? null : Math.max(queued, this.throttle().pausedUntil),
      ],
      now + MIN_ALARM_DELAY_MS,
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
    const { pausedUntil } = this.throttle();
    const paused = pausedUntil > Date.now() ? pausedUntil : null;
    return {
      type: "syncs",
      syncs: visibleSyncs(this.records(), guildId, userId).map((record) => toSync(record, paused)),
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
