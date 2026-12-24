import type { LogKind } from "@mudae-watcher/api-contract";

import type { OwnedCharacterRef } from "./ownership.ts";
import { soleOwner } from "./ownership.ts";

export type GuildEvent = {
  kind: LogKind;
  at: number;
  userId: string | null;
  targetId: string | null;
  characterId: string;
  kakera: number | null;
};

export type StoredEvent = GuildEvent & { id: number };

type EventPart = Pick<GuildEvent, "characterId" | "kakera">;

export type EventGroup = Pick<StoredEvent, "id" | "kind" | "at" | "userId" | "targetId"> & {
  characters: Array<EventPart>;
  received: Array<EventPart>;
};

export type EventPage = { events: Array<StoredEvent>; next: number | null };

export const EVENTS_PAGE = 50;

export type EventCharacter = { characterId: string; ownerId: string | null };

function ownedOnly(characters: ReadonlyArray<EventCharacter>): Array<OwnedCharacterRef> {
  return characters.flatMap(({ characterId, ownerId }) =>
    ownerId === null ? [] : [{ characterId, ownerId }],
  );
}

export function divorceEvents(
  at: number,
  userId: string,
  characters: ReadonlyArray<EventCharacter>,
): Array<GuildEvent> {
  return characters.map(({ characterId }) => ({
    kind: "divorce",
    at,
    userId,
    targetId: null,
    characterId,
    kakera: null,
  }));
}

export function giftEvents(
  at: number,
  recipientId: string,
  characters: ReadonlyArray<EventCharacter>,
): Array<GuildEvent> {
  return characters.map(({ characterId, ownerId }) => ({
    kind: "gift",
    at,
    userId: ownerId === recipientId ? null : ownerId,
    targetId: recipientId,
    characterId,
    kakera: null,
  }));
}

export function tradeEvents(
  at: number,
  [left, right]: readonly [ReadonlyArray<EventCharacter>, ReadonlyArray<EventCharacter>],
): Array<GuildEvent> {
  const leftOwner = soleOwner(ownedOnly(left)) ?? null;
  const rightOwner = soleOwner(ownedOnly(right)) ?? null;
  return [
    { characters: left, giver: leftOwner, receiver: rightOwner },
    { characters: right, giver: rightOwner, receiver: leftOwner },
  ].flatMap(({ characters, giver, receiver }) =>
    characters.map(({ characterId, ownerId }) => ({
      kind: "trade" as const,
      at,
      userId: ownerId ?? giver,
      targetId: receiver,
      characterId,
      kakera: null,
    })),
  );
}

function groupKey({ id, kind, at, targetId }: StoredEvent): string {
  switch (kind) {
    case "gift":
      return `${kind}:${at}:${targetId}`;
    case "trade":
      return `${kind}:${at}`;
    case "roll":
    case "claim":
    case "divorce":
      return String(id);
  }
}

function soleGiver(events: ReadonlyArray<StoredEvent>): string | null {
  const givers = new Set(events.flatMap(({ userId }) => (userId === null ? [] : [userId])));
  const [giver] = givers;
  return giver !== undefined && givers.size === 1 ? giver : null;
}

function toGroup(first: StoredEvent, events: ReadonlyArray<StoredEvent>): EventGroup {
  const { id, kind, at, targetId } = first;
  const given =
    kind === "trade" ? events.filter(({ userId }) => userId === first.userId) : [...events];
  const received = events.filter((event) => !given.includes(event));
  return {
    id,
    kind,
    at,
    userId: soleGiver(given),
    targetId: targetId ?? soleGiver(received),
    characters: given.map(({ characterId, kakera }) => ({ characterId, kakera })),
    received: received.map(({ characterId, kakera }) => ({ characterId, kakera })),
  };
}

export function groupEvents(events: ReadonlyArray<StoredEvent>): Array<EventGroup> {
  return [...Map.groupBy(events, groupKey).values()].flatMap((group) => {
    const [first] = group;
    return first ? [toGroup(first, group)] : [];
  });
}

type EventRow = {
  event_id: number;
  kind: LogKind;
  at: number;
  user_id: string | null;
  target_id: string | null;
  character_id: string;
  kakera: number | null;
};

const EVENT_COLUMNS = "event_id, kind, at, user_id, target_id, character_id, kakera";

function toEvent(row: EventRow): StoredEvent {
  return {
    id: row.event_id,
    kind: row.kind,
    at: row.at,
    userId: row.user_id,
    targetId: row.target_id,
    characterId: row.character_id,
    kakera: row.kakera,
  };
}

export type WordMatch = {
  userIds: ReadonlyArray<string>;
  characterIds: ReadonlyArray<string>;
};

type EventFilter = { kind?: LogKind | undefined; words?: ReadonlyArray<WordMatch> };

const FIRST_WORD_BINDING = 4;

function kindFilter(kind: LogKind | undefined): string {
  if (kind === undefined) {
    return "?1 IS NULL";
  }
  return kind === "roll" ? "kind = ?1" : "kind <> 'roll' AND kind = ?1";
}

function wordsFilter(table: string, words: ReadonlyArray<WordMatch>): string {
  return words
    .map((_, index) => {
      const users = `(SELECT value FROM json_each(?${FIRST_WORD_BINDING + index * 2}))`;
      const characters = `(SELECT value FROM json_each(?${FIRST_WORD_BINDING + index * 2 + 1}))`;
      return `(${table}.user_id IN ${users} OR ${table}.target_id IN ${users}
        OR ${table}.character_id IN ${characters})`;
    })
    .join(" AND ");
}

function searchFilter(words: ReadonlyArray<WordMatch>): string {
  return words.length === 0
    ? "TRUE"
    : `(${wordsFilter("events", words)} OR kind IN ('gift', 'trade') AND EXISTS (
         SELECT 1 FROM events AS part
         WHERE part.at = events.at AND part.kind = events.kind AND ${wordsFilter("part", words)}
       ))`;
}

export class EventLog {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  record(events: ReadonlyArray<GuildEvent>): Array<StoredEvent> {
    return this.storage.sql
      .exec<EventRow>(
        `INSERT INTO events (kind, at, user_id, target_id, character_id, kakera)
         SELECT value ->> 'kind', value ->> 'at', value ->> 'userId', value ->> 'targetId',
           value ->> 'characterId', value ->> 'kakera'
         FROM json_each(?)
         WHERE TRUE
         ON CONFLICT DO NOTHING
         RETURNING ${EVENT_COLUMNS}`,
        JSON.stringify(events),
      )
      .toArray()
      .map(toEvent)
      .toSorted((a, b) => a.id - b.id);
  }

  page({ kind, words = [] }: EventFilter, before = Number.MAX_SAFE_INTEGER): EventPage {
    const filter = `${kindFilter(kind)} AND ${searchFilter(words)} AND at < ?2`;
    const matches = words.flatMap(({ userIds, characterIds }) => [
      JSON.stringify(userIds),
      JSON.stringify(characterIds),
    ]);
    const rows = this.storage.sql
      .exec<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events
         WHERE ${filter} AND at >= IFNULL((
           SELECT at FROM events WHERE ${filter} ORDER BY at DESC LIMIT 1 OFFSET ?3
         ), 0)
         ORDER BY at DESC, event_id`,
        kind ?? null,
        before,
        EVENTS_PAGE - 1,
        ...matches,
      )
      .toArray();
    const oldest = rows.at(-1)?.at;
    const more =
      oldest !== undefined &&
      rows.length >= EVENTS_PAGE &&
      this.storage.sql
        .exec(
          `SELECT ?3 FROM events WHERE ${filter} LIMIT 1`,
          kind ?? null,
          oldest,
          null,
          ...matches,
        )
        .toArray().length > 0;
    return { events: rows.map(toEvent), next: more ? oldest : null };
  }
}
