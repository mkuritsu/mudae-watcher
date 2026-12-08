import type { SyncEvent } from "@mudae-watcher/api-contract";
import type {
  BotAnswer,
  BotRequest,
  BotSyncMessage,
  HaremCharacter,
  RecordHaremPageRequest,
  WorkerMessage,
} from "@mudae-watcher/service-contract";
import { BotReply } from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { uniqueByName } from "../catalog/character-names.ts";
import { toCollectionCharacter } from "../guilds/collection-character.ts";
import type { OwnedCharacter } from "../guilds/guild.ts";
import { BotQuestions } from "./bot-questions.ts";
import type { SyncPhase, SyncRecord } from "./state.ts";
import {
  expire,
  finish,
  isActive,
  isListening,
  isRequesterSync,
  listeningSyncs,
  newSync,
  nextAlarm,
  pageStep,
  readPages,
  requesterSyncs,
  saveBatch,
  startSaving,
  toSync,
} from "./state.ts";
import { SyncTables } from "./tables.ts";

const SYNC_PREFIX = "sync:";
const MIN_ALARM_DELAY_MS = 1000;
const BOT_TAG = "bot";
// Names matched and saved at a time: the website shows each batch arrive in the collection.
const SAVE_BATCH = 25;
// Listing a large guild takes the bot a request to Discord per thousand members.
const BOT_ANSWER_TIMEOUT_MS = 20_000;

// `userId`: whose collection the viewer is looking at; `viewerId`: the logged-in viewer, who only
// sees their own syncs of it.
const ViewerAttachment = z.compile(
  z.object({ guildId: z.string(), userId: z.string(), viewerId: z.string() }),
);

type ViewerAttachment = z.infer<typeof ViewerAttachment>;

export type StartResult = { ok: true; record: SyncRecord } | { ok: false; record: SyncRecord };

function guildTag(guildId: string) {
  return `guild:${guildId}`;
}

// The one place that coordinates syncs: it tells the bot which `$mmkm` to read, collects its pages,
// has the guild match the names in the catalog and save them a batch at a time, and streams every
// step, and every character added, to the website. Its WebSockets hibernate (pings are answered without waking it), and everything it
// knows is in storage, so it can be evicted between any two events. Since it holds the bot's
// socket, it also passes on the worker's questions for the bot (`askBot`); the call waiting for
// the answer keeps the object in memory until it comes.
export class Syncs extends DurableObject<Env> {
  private readonly tables: SyncTables;
  private readonly questions = new BotQuestions();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.tables = new SyncTables(ctx.storage);
    void ctx.blockConcurrencyWhile(() => Promise.try(() => this.tables.migrate()));
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // `/bot` for the bot's socket, `/viewer?guildId=&userId=&viewerId=` for the logged-in website
  // visitor `viewerId` looking at `userId`'s collection. The worker authenticates both before forwarding the upgrade here.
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
        viewerId: url.searchParams.get("viewerId"),
      });
      if (!viewer.success) {
        return new Response("Unknown socket", { status: 404 });
      }
      this.ctx.acceptWebSocket(server, [guildTag(viewer.data.guildId)]);
      server.serializeAttachment(viewer.data);
      server.send(JSON.stringify(this.viewerMessage(viewer.data)));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string" || !this.ctx.getTags(ws).includes(BOT_TAG)) {
      return;
    }
    const reply = parseReply(message);
    if (reply) {
      this.questions.answer(reply);
    }
  }

  // Null when the bot is not connected or does not answer in time.
  askBot(request: BotRequest): Promise<BotAnswer | null> {
    const bot = this.ctx.getWebSockets(BOT_TAG).at(-1);
    if (!bot) {
      return Promise.resolve(null);
    }
    return this.questions.ask(
      (id) => send(bot, JSON.stringify({ type: "request", id, request } satisfies WorkerMessage)),
      BOT_ANSWER_TIMEOUT_MS,
    );
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    closeSocket(ws, code, reason);
  }

  override webSocketError(ws: WebSocket): void {
    closeSocket(ws, 1011, "WebSocket error");
  }

  activeSync(guildId: string, userId: string, requesterId: string): SyncRecord | undefined {
    return this.records().find(
      (record) => isRequesterSync(record, guildId, userId, requesterId) && isActive(record),
    );
  }

  // The bot listens for the requester's `$mmkm` of `userId`'s harem from now until the sync's first
  // deadline. Other members may be syncing the same collection meanwhile, each with their own `$mmkm`.
  async startHarem(guildId: string, userId: string, requesterId: string): Promise<StartResult> {
    const existing = this.activeSync(guildId, userId, requesterId);
    if (existing) {
      return { ok: false, record: existing };
    }
    const record = newSync(
      { id: crypto.randomUUID(), guildId, userId, requesterId, user: null },
      Date.now(),
    );
    this.replaceFinished(record);
    await this.changed(guildId);
    return { ok: true, record };
  }

  // Cancels the requester's own sync of `userId`'s collection.
  async cancel(guildId: string, userId: string, requesterId: string): Promise<boolean> {
    const record = this.activeSync(guildId, userId, requesterId);
    if (!record || !isListening(record)) {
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
    const pagesRead = this.tables.savePage(syncId, request.page, request.characters, step.restart);
    const reading = readPages({ ...record, user: request.user }, request, pagesRead, now);
    if (pagesRead < request.pageCount) {
      this.put(reading);
      await this.changed(record.guildId);
      return true;
    }
    const characters = uniqueByName(this.tables.pageCharacters(syncId));
    const saving = startSaving(reading, characters.length, now);
    this.put(saving);
    this.tables.dropPages(syncId);
    await this.changed(record.guildId);
    await this.save(saving, characters);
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
        this.tables.drop(record.id);
        this.broadcast([record.guildId]);
      }
    }
    await this.scheduleAlarm();
  }

  private async save(record: SyncRecord, characters: ReadonlyArray<HaremCharacter>): Promise<void> {
    let phase: SyncPhase;
    try {
      phase = await this.commit(record, characters);
    } catch (error: unknown) {
      console.error(`Could not save sync ${record.id}:`, error);
      phase = { status: "failed", reason: "error" };
    }
    const current = this.get(record.id);
    if (current && isActive(current)) {
      this.end(current, phase);
      await this.scheduleAlarm();
    }
  }

  // Saves the characters a batch at a time, so the website can show the collection fill up, then
  // takes away what the `$mmkm` no longer lists. Unless not one name matched: then nothing changes.
  private async commit(
    record: SyncRecord,
    characters: ReadonlyArray<HaremCharacter>,
  ): Promise<SyncPhase> {
    const { user } = record;
    if (!user) {
      throw new Error(`Sync ${record.id} has no user to give the characters to`);
    }
    const guild = this.env.GUILDS.getByName(record.guildId);
    const kept = new Set<string>();
    const addedIds: Array<string> = [];
    for (let start = 0; start < characters.length; start += SAVE_BATCH) {
      const batch = await guild.saveHaremBatch(user, characters.slice(start, start + SAVE_BATCH));
      for (const id of batch.kept) {
        kept.add(id);
      }
      addedIds.push(...batch.added.map(({ characterId }) => characterId));
      this.tables.addMissing(record.id, batch.missing);
      const current = this.get(record.id);
      if (current?.phase.status !== "saving") {
        throw new Error(`Sync ${record.id} stopped while saving`);
      }
      this.put(
        saveBatch(
          current,
          {
            names: Math.min(SAVE_BATCH, characters.length - start),
            added: batch.added.length,
            missing: batch.missing.length,
          },
          Date.now(),
        ),
      );
      this.sendCharacters(current, batch.added);
      this.broadcast([record.guildId], { bot: false });
    }
    if (kept.size === 0 && characters.length > 0) {
      return { status: "failed", reason: "not-found" };
    }
    const removed = await guild.finishHarem(user.userId, [...kept], addedIds, Date.now());
    return { status: "done", added: addedIds.length, removed, total: kept.size };
  }

  private end(record: SyncRecord, phase: SyncPhase): void {
    this.put(finish(record, phase, Date.now()));
    this.tables.dropPages(record.id);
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

  // A new sync replaces the finished ones its requester started of the same collection.
  private replaceFinished(record: SyncRecord): void {
    for (const previous of this.records()) {
      if (isRequesterSync(previous, record.guildId, record.userId, record.requesterId)) {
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

  private viewerMessage({ guildId, userId, viewerId }: ViewerAttachment): SyncEvent {
    return {
      type: "syncs",
      syncs: requesterSyncs(this.records(), guildId, userId, viewerId).map((record) =>
        toSync(record, isActive(record) ? [] : this.tables.missingNames(record.id)),
      ),
    };
  }

  private viewers(guildId: string) {
    return this.ctx.getWebSockets(guildTag(guildId)).flatMap((socket) => {
      const viewer = ViewerAttachment.safeParse(socket.deserializeAttachment());
      return viewer.success ? [{ socket, viewer: viewer.data }] : [];
    });
  }

  // The bot only cares about who is listened for, which changes when a sync starts or ends.
  private broadcast(guildIds: Iterable<string>, { bot = true } = {}): void {
    if (bot) {
      const message = JSON.stringify(this.botMessage());
      for (const socket of this.ctx.getWebSockets(BOT_TAG)) {
        send(socket, message);
      }
    }
    for (const guildId of new Set(guildIds)) {
      for (const { socket, viewer } of this.viewers(guildId)) {
        send(socket, JSON.stringify(this.viewerMessage(viewer)));
      }
    }
  }

  private sendCharacters(record: SyncRecord, characters: ReadonlyArray<OwnedCharacter>): void {
    if (characters.length === 0) {
      return;
    }
    const message = JSON.stringify({
      type: "characters",
      syncId: record.id,
      characters: characters.map(toCollectionCharacter),
    } satisfies SyncEvent);
    for (const { socket, viewer } of this.viewers(record.guildId)) {
      if (viewer.userId === record.userId) {
        send(socket, message);
      }
    }
  }
}

function send(socket: WebSocket, message: string): boolean {
  try {
    socket.send(message);
    return true;
  } catch (error: unknown) {
    console.error("Could not send to a sync socket:", error);
    return false;
  }
}

function parseReply(text: string): BotReply | null {
  try {
    return BotReply.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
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

export function syncs(env: Env) {
  return env.SYNCS.getByName("global");
}
