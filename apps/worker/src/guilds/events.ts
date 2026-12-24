import type { OwnedCharacterRef } from "./ownership.ts";
import { soleOwner } from "./ownership.ts";

export type GuildEvent = {
  kind: "roll" | "claim" | "gift" | "trade" | "divorce";
  at: number;
  userId: string | null;
  targetId: string | null;
  characterId: string;
  kakera: number | null;
};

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

export class EventLog {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
  }

  record(events: ReadonlyArray<GuildEvent>): number {
    return this.storage.sql
      .exec(
        `INSERT INTO events (kind, at, user_id, target_id, character_id, kakera)
         SELECT value ->> 'kind', value ->> 'at', value ->> 'userId', value ->> 'targetId',
           value ->> 'characterId', value ->> 'kakera'
         FROM json_each(?)
         WHERE TRUE
         ON CONFLICT DO NOTHING
         RETURNING event_id`,
        JSON.stringify(events),
      )
      .toArray().length;
  }
}
