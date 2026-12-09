import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import type { OwnedCharacter } from "./guild.ts";

export function isoTime(time: number | null): string | null {
  return time === null ? null : new Date(time).toISOString();
}

export function toCollectionCharacter(character: OwnedCharacter): CollectionCharacter {
  return {
    id: character.characterId,
    name: character.name,
    uniqueName: character.uniqueName,
    series: character.series,
    claimedAt: new Date(character.claimedAt).toISOString(),
    imageUrl: character.imageUrl,
    kakera: character.kakera,
    kakeraUpdatedAt: isoTime(character.kakeraUpdatedAt),
  };
}
