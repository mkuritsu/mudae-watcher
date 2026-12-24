import type { APIEmbed } from "discord.js";

import type { PageGift } from "./mudae/ownership.ts";
import type { CharacterClaim } from "./mudae/roll.ts";

const EMBED_COLOR = 0xff_8a_8a;

function failure(description: string): APIEmbed {
  return { color: EMBED_COLOR, description: `${description} ⚠️` };
}

export function formatUnknownCharacter(claim: CharacterClaim): APIEmbed {
  const character = `[${claim.characterName}](https://mudae.net/character/${claim.characterId})`;
  return failure(
    `The claim of ${character} by **${claim.claimedBy}** was not watched: the character is not in Mudae Watcher’s database yet`,
  );
}

export function formatUnknownGiver({ pages }: PageGift, recipientUsername: string): APIEmbed {
  const label = `${pages.length === 1 ? "page" : "pages"} **${pages.join(", ")}**`;
  return failure(
    `The gift of harem ${label} to **${recipientUsername}** was not watched: Mudae Watcher could not tell who gave it. Sync both collections to update them`,
  );
}

export function formatUnmatched(change: string, unmatched: ReadonlyArray<string>): APIEmbed {
  const names = unmatched.map((name) => `**${name}**`).join(", ");
  return failure(
    `${change} was not fully watched: Mudae Watcher could not find ${names} in the collections it knows. Sync the collections involved to update them`,
  );
}
