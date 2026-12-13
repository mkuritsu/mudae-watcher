import type { OwnedCharacter, OwnershipChanges } from "@mudae-watcher/service-contract";

import type { Divorce, Gift, PageGift, Trade } from "./mudae/ownership.ts";
import type { CharacterClaim } from "./mudae/roll.ts";
import { characterPageUrl } from "./mudae/roll.ts";

const kakeraEmoji = "<:kakera:1578462804535418880>";
const watched = "was been watched 🔍";

export function formatClaimReply(claim: CharacterClaim): string {
  const characterLink = `[${claim.characterId}](<${characterPageUrl(claim.characterId)}>)`;
  const kakera = `${claim.kakeraValue}${kakeraEmoji}`;
  return `Character ${characterLink} claim of ${kakera} by **${claim.claimedBy}** ${watched}`;
}

export function formatUnknownClaimReply(claim: CharacterClaim): string {
  const characterLink = `[${claim.characterId}](<${characterPageUrl(claim.characterId)}>)`;
  return `Character ${characterLink} claim by **${claim.claimedBy}** was not watched: **${claim.characterName}** is not in Mudae Watcher’s database yet ⚠️`;
}

function uniqueNameKey(name: string): string {
  return name
    .trim()
    .replace(/\s*\(([^()]+)\)$/, " {$1}")
    .toLowerCase();
}

function characterLabel(name: string, changes: OwnershipChanges): string {
  const known = [...changes.moved, ...changes.removed].find(
    (character: OwnedCharacter) => uniqueNameKey(character.uniqueName) === uniqueNameKey(name),
  );
  return known ? `[${name}](<${characterPageUrl(known.characterId)}>)` : `**${name}**`;
}

function characterList(names: ReadonlyArray<string>, changes: OwnershipChanges): string {
  return names.map((name) => characterLabel(name, changes)).join(", ") || "nothing";
}

function untrackedNote(changes: OwnershipChanges): string {
  return changes.unknown.length > 0
    ? `\n-# Not in any watched collection: ${changes.unknown.join(", ")}`
    : "";
}

export function formatDivorceReply(divorce: Divorce, changes: OwnershipChanges): string {
  const character = characterLabel(divorce.characterName, changes);
  return `Divorce of ${character} by **${divorce.username}** ${watched}${untrackedNote(changes)}`;
}

export function formatGiftReply(
  gift: Gift,
  recipientUsername: string,
  changes: OwnershipChanges,
): string {
  const characters = characterList(gift.characterNames, changes);
  return `Gift of ${characters} to **${recipientUsername}** ${watched}${untrackedNote(changes)}`;
}

function pageGiftLabel({ pages }: PageGift): string {
  return `Gift of harem ${pages.length === 1 ? "page" : "pages"} **${pages.join(", ")}**`;
}

// Only counts the characters, since a few pages of links already pass Discord's message limit.
export function formatPageGiftReply(
  gift: PageGift,
  giverUsername: string,
  recipientUsername: string,
  changes: OwnershipChanges,
): string {
  const count = changes.moved.length;
  const characters = `${count} ${count === 1 ? "character" : "characters"}`;
  return `${pageGiftLabel(gift)} (${characters}) from **${giverUsername}** to **${recipientUsername}** ${watched}${untrackedNote(changes)}`;
}

export function formatUnknownPageGiftReply(gift: PageGift, recipientUsername: string): string {
  return `${pageGiftLabel(gift)} to **${recipientUsername}** was not watched: Mudae Watcher could not tell who gave it. Sync both collections to update them ⚠️`;
}

export function formatTradeReply(trade: Trade, changes: OwnershipChanges): string {
  const [given, received] = trade.sides.map((names) => characterList(names, changes));
  return `Trade of ${given} for ${received} ${watched}${untrackedNote(changes)}`;
}
