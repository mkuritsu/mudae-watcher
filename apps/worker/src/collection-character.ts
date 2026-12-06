import type { CollectionCharacter } from "@mudae-watcher/api-contract";

import type { OwnedCharacter } from "./guild.ts";

export function toCollectionCharacter(character: OwnedCharacter): CollectionCharacter {
  return {
    id: character.characterId,
    name: character.name,
    series: character.series,
    claimedAt: new Date(character.claimedAt).toISOString(),
    imageUrl: character.imageUrl,
  };
}
