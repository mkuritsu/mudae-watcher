import type { CatalogCharacter, CollectionCharacter } from "@mudae-watcher/api-contract";

import type { ListedCharacter, OwnedCharacter } from "./guild.ts";

export function isoTime(time: number | null): string | null {
  return time === null ? null : new Date(time).toISOString();
}

export function toCollectionCharacter(character: OwnedCharacter): CollectionCharacter {
  return {
    id: character.characterId,
    name: character.name,
    uniqueName: character.uniqueName,
    series: character.series,
    gender: character.gender,
    claimedAt: new Date(character.claimedAt).toISOString(),
    imageUrl: character.imageUrl,
    kakera: character.kakera,
    kakeraUpdatedAt: isoTime(character.kakeraUpdatedAt),
  };
}

export function toCatalogCharacter(character: ListedCharacter): CatalogCharacter {
  const owner = character.claim?.owner;
  return {
    id: character.characterId,
    name: character.name,
    uniqueName: character.uniqueName,
    series: character.series,
    imageUrl: character.imageUrl,
    owner: owner
      ? { id: owner.userId, displayName: owner.displayName, avatarUrl: owner.avatarUrl }
      : null,
    kakera: character.claim?.kakera ?? null,
    kakeraUpdatedAt: isoTime(character.claim?.kakeraUpdatedAt ?? null),
  };
}
