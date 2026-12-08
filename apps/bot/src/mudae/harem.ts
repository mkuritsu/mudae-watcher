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
const zeroWidthSpacePattern = /\u200B/g;
// "345 ka", "(345 ka)", "**345** ka" or "345<:kakera:…>", with the separator before it.
const kakeraPattern =
  /(?:\s+[-·|])?(?:^|\s+)\(?(?:\*\*)?(\d[\d,.]*)(?:\*\*)?\s*(?:ka\b|<a?:kakera\w*:\d+>)\)?/giu;
const imageLinkPattern = /\s+-\s+<?https?:\/\/\S+>?$/;
const keysPattern = /\s+·\s+.*$/;
// A note set with `$note`, which no name holds: a name's own " | " has no spaces around it.
const notePattern = /\s+\|\s.*$/;
// Mudae's markup stands apart from the name, which may hold the same characters ("-null-",
// "DECO*27", "Satan-P*L-Iblis"), so only whole tokens are taken off. Emoji flags stay: names
// start with emoji too ("🪨 {BAPBAP}"), and the worker tries the name without them.
const boldPattern = /^\*\*(.+)\*\*$/su;
const leadingSeparatorPattern = /^[-·|]\s+/;
const trailingSeparatorPattern = /\s+[-·|]$/;
const markdownEscapePattern = /\\([^\p{L}\p{N}\s])/gu;
const summaryPattern = /total value/i;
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

function withoutMarkup(text: string): string {
  let name = text.trim();
  for (let previous = ""; name !== previous;) {
    previous = name;
    name = (boldPattern.exec(name)?.[1] ?? name)
      .replace(leadingSeparatorPattern, "")
      .replace(trailingSeparatorPattern, "")
      .trim();
  }
  return name;
}

// A harem line is a character's name, which flags may follow with keys, the character's kakera
// value, an image link or a note.
export function parseHaremLine(line: string): HaremCharacter | null {
  const text = line.replaceAll(zeroWidthSpacePattern, "");
  const values = [...text.matchAll(kakeraPattern)];
  const digits = values.at(-1)?.[1];
  const flagged = text
    .replaceAll(kakeraPattern, "")
    .replaceAll(customEmojiPattern, "")
    .trim()
    .replace(leadingSeparatorPattern, "");
  const name = withoutMarkup(
    flagged.replace(imageLinkPattern, "").replace(keysPattern, "").replace(notePattern, ""),
  ).replaceAll(markdownEscapePattern, "$1");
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
