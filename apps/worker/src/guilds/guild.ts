import type {
  BrowseCatalogQuery,
  CatalogSort,
  ClaimedFilter,
  ListLogsQuery,
  LogEvent,
  TradeChannel,
} from "@mudae-watcher/api-contract";
import { matchesWord, searchWords } from "@mudae-watcher/character-search";
import type { GuildUser, HaremCharacter } from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";

import type { CatalogCharacter, CatalogCounts, CharacterFilter } from "../catalog/catalog.ts";
import { catalog } from "../catalog/catalog.ts";
import type { NameMatch, NameMatches } from "../catalog/character-names.ts";
import {
  allNameQueries,
  charactersNamed,
  indexByName,
  matchNames,
} from "../catalog/character-names.ts";
import { migrate } from "../migrations.ts";
import { closeSocket, sendTo } from "../sockets.ts";
import { tradesMadeBy } from "../trades/completion.ts";
import type { RoomEntry, TradeEntry } from "../trades/trade-index.ts";
import { TradeIndex } from "../trades/trade-index.ts";
import { orderClaimDates } from "./claim-order.ts";
import type { EventCharacter, EventGroup, GuildEvent, StoredEvent, WordMatch } from "./events.ts";
import { EventLog, divorceEvents, giftEvents, groupEvents, tradeEvents } from "./events.ts";
import { toLogEntries } from "./log-entry.ts";
import type { OwnershipPlan } from "./ownership.ts";
import { planDivorce, planGift, planPageGift, planTrade } from "./ownership.ts";

export type GuildUserWithStats = GuildUser & {
  characterCount: number;
};

// `kakera`: the character's value in this guild when Mudae last showed it, at `kakeraUpdatedAt`.
export type OwnedCharacter = CatalogCharacter & {
  ownerId: string;
  claimedAt: number;
  kakera: number | null;
  kakeraUpdatedAt: number | null;
};

export type ListedCharacter = CatalogCharacter & {
  claim: (Pick<OwnedCharacter, "kakera" | "kakeraUpdatedAt"> & { owner: GuildUser }) | null;
};

export type ClaimResult =
  | { status: "claimed"; character: OwnedCharacter }
  | { status: "unknown-character" };

// One batch of a `$mmkm`'s names: `kept` are the IDs of every character matched, `added` those
// that were not the user's yet, and `missing` the names that matched no character, or several.
export type HaremBatch = {
  added: Array<OwnedCharacter>;
  kept: Array<string>;
  missing: Array<string>;
};

export type CharacterChanges = {
  moved: Array<OwnedCharacter>;
  removed: Array<OwnedCharacter>;
  unknown: Array<string>;
};

export type TradeChanges = CharacterChanges & { completedTrades: number };

type UserRow = {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string;
};

type UserWithStatsRow = UserRow & {
  character_count: number;
};

type ClaimRow = {
  character_id: string;
  user_id: string;
  claimed_at: number;
  kakera: number | null;
  last_updated_at: number | null;
};

export type RolledCharacter = Pick<GuildEvent, "at" | "characterId" | "kakera"> & {
  user: GuildUser | null;
};

export type EventListing = {
  events: Array<EventGroup>;
  users: Map<string, GuildUser>;
  characters: Map<string, CatalogCharacter>;
};

type HaremMatch = NameMatch<HaremCharacter, CatalogCharacter>;

const USER_COLUMNS = "user_id, username, display_name, avatar_url";

const TRADE_CHANNEL_KEY = "trade-channel";

const CLAIM_COLUMNS = "character_id, user_id, claimed_at, kakera, last_updated_at";

// Append only (see `migrate`).
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL
  ) STRICT;
  CREATE TABLE claims (
    character_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    claimed_at INTEGER NOT NULL,
    kakera INTEGER,
    last_updated_at INTEGER
  ) STRICT;
  CREATE INDEX claims_user_id ON claims (user_id);
  `,
  `
  CREATE TABLE trades (
    trade_id TEXT PRIMARY KEY,
    proposer_id TEXT NOT NULL,
    partner_id TEXT NOT NULL,
    proposer_characters TEXT NOT NULL,
    partner_characters TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    completed_at INTEGER
  ) STRICT;
  CREATE TABLE trading_rooms (
    room_id TEXT PRIMARY KEY,
    proposer_id TEXT NOT NULL,
    partner_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    finished INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  `,
  `
  DELETE FROM trading_rooms WHERE finished = 1;
  ALTER TABLE trading_rooms DROP COLUMN finished;
  `,
  `
  ALTER TABLE trades ADD COLUMN cancelled_at INTEGER;
  ALTER TABLE trades ADD COLUMN cancelled_by TEXT;
  `,
  `
  CREATE TABLE events (
    event_id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    at INTEGER NOT NULL,
    user_id TEXT,
    target_id TEXT,
    character_id TEXT NOT NULL,
    kakera INTEGER
  ) STRICT;
  CREATE UNIQUE INDEX events_character_id ON events (character_id, at, kind);
  `,
  `
  CREATE INDEX events_at ON events (at);
  CREATE INDEX events_kind ON events (kind, at) WHERE kind <> 'roll';
  `,
];

function toUser(row: UserRow): GuildUser {
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
  };
}

function toUserWithStats(row: UserWithStatsRow): GuildUserWithStats {
  return { ...toUser(row), characterCount: row.character_count };
}

function toOwned(character: CatalogCharacter, claim: ClaimRow): OwnedCharacter {
  return {
    ...character,
    ownerId: claim.user_id,
    claimedAt: claim.claimed_at,
    kakera: claim.kakera,
    kakeraUpdatedAt: claim.last_updated_at,
  };
}

function eventCharacters(
  names: ReadonlyArray<string>,
  claimed: ReadonlyArray<OwnedCharacter>,
  candidates: ReadonlyArray<CatalogCharacter>,
): Array<EventCharacter> {
  const owners = new Map(claimed.map(({ characterId, ownerId }) => [characterId, ownerId]));
  const claimedIndex = indexByName(claimed);
  const catalogIndex = indexByName(candidates);
  return names.flatMap((name) => {
    const inGuild = charactersNamed(name, claimedIndex);
    const [match, ...others] = inGuild.length > 0 ? inGuild : charactersNamed(name, catalogIndex);
    return match && others.length === 0
      ? [{ characterId: match.characterId, ownerId: owners.get(match.characterId) ?? null }]
      : [];
  });
}

function compareByName(a: OwnedCharacter, b: OwnedCharacter) {
  const nameA = a.name.toLowerCase();
  const nameB = b.name.toLowerCase();
  if (nameA !== nameB) {
    return nameA < nameB ? -1 : 1;
  }
  return a.characterId < b.characterId ? -1 : Number(a.characterId > b.characterId);
}

// One instance per Discord guild, addressed by the guild ID.
export type GuildCatalogQuery = Omit<BrowseCatalogQuery, "mine"> & {
  hiddenOwnerId?: string | undefined;
};

export class Guild extends DurableObject<Env> {
  private readonly trades: TradeIndex;
  private readonly events: EventLog;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.trades = new TradeIndex(ctx.storage);
    this.events = new EventLog(ctx.storage);
    void ctx.blockConcurrencyWhile(() => Promise.try(() => migrate(ctx.storage, MIGRATIONS)));
  }

  private get sql() {
    return this.ctx.storage.sql;
  }

  override fetch(request: Request): Response {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    closeSocket(ws, code, reason);
  }

  override webSocketError(ws: WebSocket): void {
    closeSocket(ws, 1011, "WebSocket error");
  }

  private logEvents(events: ReadonlyArray<GuildEvent>): number {
    const stored = this.events.record(events);
    if (stored.length > 0 && this.ctx.getWebSockets().length > 0) {
      this.ctx.waitUntil(this.broadcastEvents(stored));
    }
    return stored.length;
  }

  private async broadcastEvents(events: ReadonlyArray<StoredEvent>): Promise<void> {
    const entries = toLogEntries(await this.describeEvents(events));
    const message = JSON.stringify({ type: "entries", entries } satisfies LogEvent);
    for (const socket of this.ctx.getWebSockets()) {
      sendTo(socket, message);
    }
  }

  saveUser(user: GuildUser): GuildUser {
    return toUser(
      this.sql
        .exec<UserRow>(
          `INSERT INTO users (${USER_COLUMNS}) VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET
             username = excluded.username,
             display_name = excluded.display_name,
             avatar_url = excluded.avatar_url
           RETURNING ${USER_COLUMNS}`,
          user.userId,
          user.username,
          user.displayName,
          user.avatarUrl,
        )
        .one(),
    );
  }

  getUser(userId: string): GuildUser | undefined {
    const row = this.sql
      .exec<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = ?`, userId)
      .toArray()[0];
    return row && toUser(row);
  }

  listUsers(): Array<GuildUserWithStats> {
    return this.usersWithStats("TRUE");
  }

  // Saves a member of the guild the bot has not seen play yet, or updates one it has.
  addUser(user: GuildUser): GuildUserWithStats {
    return this.ctx.storage.transactionSync(() => {
      this.saveUser(user);
      const [added] = this.usersWithStats("users.user_id = ?", user.userId);
      if (!added) {
        throw new Error(`User ${user.userId} was not saved`);
      }
      return added;
    });
  }

  // Also removes the user's claims.
  removeUser(userId: string): boolean {
    const deleted = this.sql
      .exec("DELETE FROM users WHERE user_id = ? RETURNING user_id", userId)
      .toArray();
    return deleted.length > 0;
  }

  async recordClaim(
    user: GuildUser,
    characterId: string,
    kakera: number,
    at: number,
  ): Promise<ClaimResult> {
    const character = await catalog(this.env).getCharacter(characterId);
    const event: GuildEvent = {
      kind: "claim",
      at,
      userId: user.userId,
      targetId: null,
      characterId,
      kakera,
    };
    if (!character) {
      this.logEvents([event]);
      return { status: "unknown-character" };
    }
    const claim = this.ctx.storage.transactionSync(() => {
      this.saveUser(user);
      this.logEvents([event]);
      return this.saveClaim(characterId, user.userId, kakera, Date.now());
    });
    return { status: "claimed", character: toOwned(character, claim) };
  }

  recordRolls(rolls: ReadonlyArray<RolledCharacter>): number {
    return this.ctx.storage.transactionSync(() => {
      this.saveChangedUsers(rolls.flatMap(({ user }) => (user ? [user] : [])));
      return this.logEvents(
        rolls.map(({ user, ...roll }) => ({
          ...roll,
          kind: "roll",
          userId: user?.userId ?? null,
          targetId: null,
        })),
      );
    });
  }

  async listEvents({
    kind,
    search = "",
    before,
  }: ListLogsQuery): Promise<EventListing & { next: number | null }> {
    const words = await this.matchWords(searchWords(search));
    const { events, next } = this.events.page({ kind, words }, before);
    return { ...(await this.describeEvents(events)), next };
  }

  private async matchWords(words: ReadonlyArray<string>): Promise<Array<WordMatch>> {
    if (words.length === 0) {
      return [];
    }
    const characterIds = await catalog(this.env).findIdsByWords(words);
    const users = this.sql.exec<UserRow>(`SELECT ${USER_COLUMNS} FROM users`).toArray();
    return words.map((word, index) => ({
      userIds: users
        .filter((user) => matchesWord(user.display_name, word) || matchesWord(user.username, word))
        .map((user) => user.user_id),
      characterIds: characterIds[index] ?? [],
    }));
  }

  private async describeEvents(events: ReadonlyArray<StoredEvent>): Promise<EventListing> {
    const characters = await catalog(this.env).getCharacters([
      ...new Set(events.map(({ characterId }) => characterId)),
    ]);
    return {
      events: groupEvents(events),
      users: this.usersById(
        events.flatMap(({ userId, targetId }) => [userId, targetId].filter((id) => id !== null)),
      ),
      characters: new Map(characters.map((character) => [character.characterId, character])),
    };
  }

  async listCollection(userId: string): Promise<Array<OwnedCharacter>> {
    return (await this.withCharacters(this.userClaims(userId))).toSorted(compareByName);
  }

  async ownedCharacters(
    userId: string,
    characterIds: ReadonlyArray<string>,
  ): Promise<Array<OwnedCharacter>> {
    const claims = this.claimsOf(characterIds);
    return this.withCharacters(
      [...new Set(characterIds)].flatMap((id) => {
        const claim = claims.get(id);
        return claim?.user_id === userId ? [claim] : [];
      }),
    );
  }

  async browseCatalog({
    claimed,
    hiddenOwnerId,
    ...query
  }: GuildCatalogQuery): Promise<CatalogCounts & { characters: Array<ListedCharacter> }> {
    const { characters, ...counts } = await catalog(this.env).browse(
      query,
      this.claimFilter(claimed, hiddenOwnerId),
      this.sortValues(query.sort),
      this.claimedIds(),
    );
    const claims = this.claimsOf(characters.map(({ characterId }) => characterId));
    const owners = this.usersById([...claims.values()].map((claim) => claim.user_id));
    return {
      characters: characters.map((character) => {
        const claim = claims.get(character.characterId);
        const owner = claim && owners.get(claim.user_id);
        return {
          ...character,
          claim: owner
            ? { owner, kakera: claim.kakera, kakeraUpdatedAt: claim.last_updated_at }
            : null,
        };
      }),
      ...counts,
    };
  }

  // Gives the user these characters, part of their `$mmkm` (see `finishHarem`, which dates the new
  // ones), and saves their kakera.
  async saveHaremBatch(
    user: GuildUser,
    characters: ReadonlyArray<HaremCharacter>,
  ): Promise<HaremBatch> {
    const { found, missing } = await this.matchCatalog(characters);
    const added = this.ctx.storage.transactionSync(() => this.giveCharacters(user, found));
    return { added, kept: found.map(({ character }) => character.characterId), missing };
  }

  // Once every batch of a `$mmkm` is saved, with `characterIds` in its order (the claim order) and
  // `addedIds` the ones its batches added: the user loses the characters it did not list, and the
  // claim dates follow its order. Returns how many they lost.
  finishHarem(
    userId: string,
    characterIds: ReadonlyArray<string>,
    addedIds: ReadonlyArray<string>,
    now: number,
  ): number {
    const listed = new Set(characterIds);
    const added = new Set(addedIds);
    return this.ctx.storage.transactionSync(() => {
      const claims = this.userClaims(userId);
      const removed = claims.filter((claim) => !listed.has(claim.character_id));
      for (const claim of removed) {
        this.removeClaim(claim.character_id);
      }
      const claimedAt = new Map(claims.map((claim) => [claim.character_id, claim.claimed_at]));
      const owned = characterIds.filter((id) => claimedAt.has(id));
      const dates = orderClaimDates(
        owned.map((id) => (added.has(id) ? null : (claimedAt.get(id) ?? null))),
        now,
      );
      owned.forEach((id, index) => {
        const date = dates[index];
        if (date !== undefined && date !== claimedAt.get(id)) {
          this.sql.exec("UPDATE claims SET claimed_at = ? WHERE character_id = ?", date, id);
        }
      });
      return removed.length;
    });
  }

  async recordDivorce(
    userId: string,
    characterName: string,
    at: number,
  ): Promise<CharacterChanges> {
    const candidates = await this.findCandidates([characterName]);
    return this.ctx.storage.transactionSync(() => {
      const claimed = this.claimedAmong(candidates);
      const index = indexByName(claimed);
      this.logEvents(
        divorceEvents(at, userId, eventCharacters([characterName], claimed, candidates)),
      );
      return this.applyPlan(
        planDivorce(userId, characterName, (name) => charactersNamed(name, index)),
      );
    });
  }

  async recordGift(
    recipient: GuildUser,
    characterNames: ReadonlyArray<string>,
    at: number,
  ): Promise<CharacterChanges> {
    const candidates = await this.findCandidates(characterNames);
    return this.ctx.storage.transactionSync(() => {
      this.saveUser(recipient);
      const claimed = this.claimedAmong(candidates);
      const index = indexByName(claimed);
      this.logEvents(
        giftEvents(at, recipient.userId, eventCharacters(characterNames, claimed, candidates)),
      );
      return this.applyPlan(
        planGift(recipient.userId, characterNames, (name) => charactersNamed(name, index)),
      );
    });
  }

  // Pages count every claim, also of characters the catalog no longer has, so the moves are planned
  // from the claims alone.
  async recordPageGift(
    giverId: string,
    recipient: GuildUser,
    pages: ReadonlyArray<number>,
    at: number,
  ): Promise<CharacterChanges> {
    const { claims, unknown } = this.ctx.storage.transactionSync(() => {
      this.saveUser(recipient);
      const harem = this.userClaims(giverId).map((claim) => ({
        characterId: claim.character_id,
        ownerId: giverId,
      }));
      const plan = planPageGift(recipient.userId, pages, harem);
      this.logEvents(
        giftEvents(
          at,
          recipient.userId,
          plan.moves.map(({ character }) => character),
        ),
      );
      return {
        claims: plan.moves.map(({ character, ownerId }) =>
          this.moveClaim(character.characterId, ownerId),
        ),
        unknown: plan.unknown,
      };
    });
    return { moved: await this.withCharacters(claims), removed: [], unknown };
  }

  async recordTrade(
    sides: readonly [ReadonlyArray<string>, ReadonlyArray<string>],
    at: number,
  ): Promise<TradeChanges> {
    const candidates = await this.findCandidates([...sides[0], ...sides[1]]);
    return this.ctx.storage.transactionSync(() => {
      const claimed = this.claimedAmong(candidates);
      const index = indexByName(claimed);
      this.logEvents(
        tradeEvents(at, [
          eventCharacters(sides[0], claimed, candidates),
          eventCharacters(sides[1], claimed, candidates),
        ]),
      );
      const plan = planTrade(sides, (name) => charactersNamed(name, index));
      const now = Date.now();
      const completed = tradesMadeBy(plan, this.trades.open(now));
      this.trades.complete(completed, now);
      return { ...this.applyPlan(plan), completedTrades: completed.length };
    });
  }

  addTrade(trade: TradeEntry): void {
    this.trades.add(trade);
  }

  getTrade(tradeId: string): TradeEntry | undefined {
    return this.trades.get(tradeId);
  }

  tradesOf(userId: string): Array<TradeEntry> {
    return this.trades.ofUser(userId, Date.now());
  }

  cancelTrade(tradeId: string, userId: string, ttl: number): TradeEntry | null {
    return this.ctx.storage.transactionSync(() => {
      const trade = this.trades.get(tradeId);
      if (!trade || ![trade.proposerId, trade.partnerId].includes(userId)) {
        return null;
      }
      if (trade.completedAt !== null || trade.cancelled) {
        return trade;
      }
      const now = Date.now();
      this.trades.cancel(tradeId, userId, now, now + ttl);
      return this.trades.get(tradeId) ?? null;
    });
  }

  removeTrade(tradeId: string): void {
    this.trades.remove(tradeId);
  }

  openRoom(room: RoomEntry): RoomEntry {
    return this.ctx.storage.transactionSync(() => {
      const open = this.trades.openRoomBetween(room.proposerId, room.partnerId, Date.now());
      if (!open) {
        this.trades.addRoom(room);
      }
      return open ?? room;
    });
  }

  getRoom(roomId: string): RoomEntry | undefined {
    return this.trades.getRoom(roomId);
  }

  openRoomsOf(userId: string): Array<RoomEntry> {
    return this.trades.openRoomsOf(userId, Date.now());
  }

  removeRoom(roomId: string): void {
    this.trades.removeRoom(roomId);
  }

  tradeChannel(): TradeChannel | null {
    return this.ctx.storage.kv.get<TradeChannel>(TRADE_CHANNEL_KEY) ?? null;
  }

  setTradeChannel(channel: TradeChannel | null): void {
    if (channel) {
      this.ctx.storage.kv.put(TRADE_CHANNEL_KEY, channel);
    } else {
      this.ctx.storage.kv.delete(TRADE_CHANNEL_KEY);
    }
  }

  private usersWithStats(where: string, ...bindings: Array<string>): Array<GuildUserWithStats> {
    return this.sql
      .exec<UserWithStatsRow>(
        `SELECT users.user_id, users.username, users.display_name, users.avatar_url,
           COUNT(claims.character_id) AS character_count
         FROM users
         LEFT JOIN claims ON claims.user_id = users.user_id
         WHERE ${where}
         GROUP BY users.user_id
         ORDER BY users.display_name COLLATE NOCASE, users.user_id`,
        ...bindings,
      )
      .toArray()
      .map(toUserWithStats);
  }

  private async matchCatalog(
    characters: ReadonlyArray<HaremCharacter>,
  ): Promise<NameMatches<HaremCharacter, CatalogCharacter>> {
    const names = characters.map(({ name }) => name);
    return matchNames(characters, await this.findCandidates(names));
  }

  private async findCandidates(names: ReadonlyArray<string>): Promise<Array<CatalogCharacter>> {
    return catalog(this.env).findByUniqueNames(allNameQueries(names));
  }

  // Leaves out the claims of characters the catalog no longer has.
  private async withCharacters(claims: ReadonlyArray<ClaimRow>): Promise<Array<OwnedCharacter>> {
    const characters = await catalog(this.env).getCharacters(
      claims.map((claim) => claim.character_id),
    );
    const byId = new Map(characters.map((character) => [character.characterId, character]));
    return claims.flatMap((claim) => {
      const character = byId.get(claim.character_id);
      return character ? [toOwned(character, claim)] : [];
    });
  }

  private saveChangedUsers(users: ReadonlyArray<GuildUser>): void {
    const latest = new Map(users.map((user) => [user.userId, user]));
    const known = this.usersById([...latest.keys()]);
    for (const user of latest.values()) {
      const saved = known.get(user.userId);
      if (
        saved?.username !== user.username ||
        saved.displayName !== user.displayName ||
        saved.avatarUrl !== user.avatarUrl
      ) {
        this.saveUser(user);
      }
    }
  }

  private usersById(userIds: ReadonlyArray<string>): Map<string, GuildUser> {
    return new Map(
      this.sql
        .exec<UserRow>(
          `SELECT ${USER_COLUMNS} FROM users
           WHERE user_id IN (SELECT value FROM json_each(?))`,
          JSON.stringify(userIds),
        )
        .toArray()
        .map((row) => [row.user_id, toUser(row)]),
    );
  }

  private sortValues(sort: CatalogSort | undefined): Map<string, number> | undefined {
    if (sort === "kakera") {
      return this.kakeraValues();
    }
    return sort === "owner" ? this.ownerPositions() : undefined;
  }

  private ownerPositions(): Map<string, number> {
    return new Map(
      this.sql
        .exec<{ character_id: string; position: number }>(
          `SELECT claims.character_id,
             DENSE_RANK() OVER (
               ORDER BY users.display_name COLLATE NOCASE, users.user_id
             ) AS position
           FROM claims JOIN users ON users.user_id = claims.user_id`,
        )
        .toArray()
        .map((claim) => [claim.character_id, claim.position]),
    );
  }

  private kakeraValues(): Map<string, number> {
    return new Map(
      this.sql
        .exec<{ character_id: string; kakera: number }>(
          "SELECT character_id, kakera FROM claims WHERE kakera IS NOT NULL",
        )
        .toArray()
        .map((claim) => [claim.character_id, claim.kakera]),
    );
  }

  private claimFilter(
    claimed: ClaimedFilter | undefined,
    hiddenOwnerId: string | undefined,
  ): CharacterFilter | undefined {
    if (claimed === "yes") {
      return { ids: this.claimedIds(hiddenOwnerId), keep: "only" };
    }
    if (claimed === "no") {
      return { ids: this.claimedIds(), keep: "others" };
    }
    return hiddenOwnerId === undefined
      ? undefined
      : {
          ids: this.userClaims(hiddenOwnerId).map((claim) => claim.character_id),
          keep: "others",
        };
  }

  private claimedIds(exceptOwnerId: string | null = null): Array<string> {
    return this.sql
      .exec<Pick<ClaimRow, "character_id">>(
        "SELECT character_id FROM claims WHERE user_id IS NOT ?",
        exceptOwnerId,
      )
      .toArray()
      .map((claim) => claim.character_id);
  }

  private claimsOf(characterIds: ReadonlyArray<string>): Map<string, ClaimRow> {
    return new Map(
      this.sql
        .exec<ClaimRow>(
          `SELECT ${CLAIM_COLUMNS} FROM claims
           WHERE character_id IN (SELECT value FROM json_each(?))`,
          JSON.stringify(characterIds),
        )
        .toArray()
        .map((claim) => [claim.character_id, claim]),
    );
  }

  private claimedAmong(characters: ReadonlyArray<CatalogCharacter>): Array<OwnedCharacter> {
    const claims = this.claimsOf(characters.map(({ characterId }) => characterId));
    return characters.flatMap((character) => {
      const claim = claims.get(character.characterId);
      return claim ? [toOwned(character, claim)] : [];
    });
  }

  // In claim order, oldest first, like `$mm`.
  private userClaims(userId: string): Array<ClaimRow> {
    return this.sql
      .exec<ClaimRow>(
        `SELECT ${CLAIM_COLUMNS} FROM claims WHERE user_id = ? ORDER BY claimed_at, rowid`,
        userId,
      )
      .toArray();
  }

  // The owner must have been saved with `saveUser` first. A change of owner resets `claimed_at`;
  // a null `kakera` keeps the value known so far.
  private saveClaim(
    characterId: string,
    userId: string,
    kakera: number | null,
    now: number,
  ): ClaimRow {
    return this.sql
      .exec<ClaimRow>(
        `INSERT INTO claims (${CLAIM_COLUMNS}) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (character_id) DO UPDATE SET
           claimed_at = CASE WHEN user_id = excluded.user_id THEN claimed_at ELSE excluded.claimed_at END,
           user_id = excluded.user_id,
           kakera = COALESCE(excluded.kakera, kakera),
           last_updated_at = COALESCE(excluded.last_updated_at, last_updated_at)
         RETURNING ${CLAIM_COLUMNS}`,
        characterId,
        userId,
        now,
        kakera,
        kakera === null ? null : now,
      )
      .one();
  }

  // Gives the user these characters, taking them from whoever had them; returns the new ones.
  private giveCharacters(
    user: GuildUser,
    matches: ReadonlyArray<HaremMatch>,
  ): Array<OwnedCharacter> {
    this.saveUser(user);
    const owned = new Set(this.userClaims(user.userId).map((claim) => claim.character_id));
    const now = Date.now();
    return matches.flatMap(({ entry, character }) => {
      const claim = this.saveClaim(character.characterId, user.userId, entry.kakera, now);
      return owned.has(character.characterId) ? [] : [toOwned(character, claim)];
    });
  }

  // Call inside a transaction, the one that planned the changes.
  private applyPlan(plan: OwnershipPlan<OwnedCharacter>): CharacterChanges {
    const moved = plan.moves.map(({ character, ownerId }) =>
      toOwned(character, this.moveClaim(character.characterId, ownerId)),
    );
    for (const character of plan.removals) {
      this.removeClaim(character.characterId);
    }
    return { moved, removed: plan.removals, unknown: plan.unknown };
  }

  // Dated after the new owner's last claim, since Mudae adds characters to the end of their harem in
  // the order it names them.
  private moveClaim(characterId: string, ownerId: string): ClaimRow {
    return this.sql
      .exec<ClaimRow>(
        `UPDATE claims SET
           user_id = ?1,
           claimed_at = MAX(?2, (SELECT IFNULL(MAX(claimed_at), 0) + 1 FROM claims WHERE user_id = ?1))
         WHERE character_id = ?3
         RETURNING ${CLAIM_COLUMNS}`,
        ownerId,
        Date.now(),
        characterId,
      )
      .one();
  }

  private removeClaim(characterId: string): void {
    this.sql.exec("DELETE FROM claims WHERE character_id = ?", characterId);
  }
}

export function guild(env: Env, guildId: string) {
  return env.GUILDS.getByName(guildId);
}
