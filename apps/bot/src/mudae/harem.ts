import type { HaremCharacter } from "@mudae-watcher/service-contract";
import type { APIEmbed } from "discord.js";

import { parseCharacterRoll } from "./roll.ts";

// `imageUrl`: the embed's thumbnail, the picture Mudae shows beside the list.
export type HaremPage = {
  page: number;
  pageCount: number;
  characters: Array<HaremCharacter>;
  imageUrl: string | null;
};

// A sync reads `$mmkm`, the harem with each character's kakera value: the bare command shows the
// sender's harem and a mention someone else's (`$mmkm @user`). Anything else can filter the harem
// (`$mmkm Re:Zero`), and a sync must read the whole collection.
const haremCommandPattern = /^\$(?:mm|mymarry|harem)km(?:\s+<@!?(\d+)>)?$/i;

const pageCounterPattern = /(\d+)\s*\/\s*(\d+)/;

const customEmojiPattern = /<a?:\w+:\d+>/g;
const markupPattern = /\*\*|__|~~|\|\||[*`]|​/g;
// "345 ka", "(345 ka)" or "345<:kakera:…>", with the separator before it.
const kakeraPattern = /(?:\s+[-·|])?(?:^|\s+)\(?(\d[\d,.]*)\s*(?:ka\b|<a?:kakera\w*:\d+>)\)?/giu;
const imageLinkPattern = /\s+-\s+<?https?:\/\/\S+>?$/;
const keysPattern = /\s+·\s+.*$/;
const leadingSeparatorPattern = /^[\s\-·|]+/;
const trailingSeparatorPattern = /[\s\-·|]+$/;
const edgeEmojiPattern =
  /^(?:\p{Extended_Pictographic}️?\s*)+|(?:\s*\p{Extended_Pictographic}️?)+$/gu;
const summaryPattern = /total value|kakera/i;
// Mudae's whole description for a harem with no characters.
const emptyHaremPattern = /^\(no results\)$/i;

function httpsUrl(url: string | undefined): string | null {
  return url && URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;
}

// Whose whole harem a message asks Mudae for, or null when it is not such a command.
export function haremCommandOwner(content: string, senderId: string): string | null {
  const match = haremCommandPattern.exec(content.trim());
  return match ? (match[1] ?? senderId) : null;
}

function parseKakera(digits: string): number | null {
  const value = Number(digits.replaceAll(/[,.]/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}

// A harem line is a character's name, which flags may follow with keys, the character's kakera
// value or an image link.
export function parseHaremLine(line: string): HaremCharacter | null {
  const text = line.replaceAll(markupPattern, "");
  const values = [...text.matchAll(kakeraPattern)];
  const digits = values.at(-1)?.[1];
  const name = text
    .replaceAll(kakeraPattern, "")
    .replaceAll(customEmojiPattern, "")
    .replace(leadingSeparatorPattern, "")
    .replace(imageLinkPattern, "")
    .replace(keysPattern, "")
    .replaceAll(edgeEmojiPattern, "")
    .replace(trailingSeparatorPattern, "")
    .trim();
  if (!name || summaryPattern.test(name) || emptyHaremPattern.test(name)) {
    return null;
  }
  return { name, kakera: digits === undefined ? null : parseKakera(digits) };
}

// Mudae shows one page at a time and edits the message as its owner turns them; the footer counts
// the pages ("2 / 7") unless there is only one.
export function parseHaremPage(embeds: ReadonlyArray<APIEmbed>): HaremPage | null {
  const [embed] = embeds;
  if (embeds.length !== 1 || !embed?.description || parseCharacterRoll(embeds)) {
    return null;
  }
  const counter = pageCounterPattern.exec(embed.footer?.text ?? "");
  const page = counter ? Number(counter[1]) : 1;
  const pageCount = counter ? Number(counter[2]) : 1;
  if (page < 1 || page > pageCount) {
    return null;
  }
  const characters = embed.description.split("\n").flatMap((line) => {
    const character = parseHaremLine(line);
    return character ? [character] : [];
  });
  return { page, pageCount, characters, imageUrl: httpsUrl(embed.thumbnail?.url) };
}
