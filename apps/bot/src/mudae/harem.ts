import type { APIEmbed } from "discord.js";

import { parseCharacterRoll } from "./roll.ts";

// `imageUrl`: the embed's thumbnail, the picture Mudae shows beside the list.
export type HaremPage = {
  page: number;
  pageCount: number;
  names: Array<string>;
  imageUrl: string | null;
};

// The bare command shows the sender's harem and a mention someone else's (`$mm @user`). Anything
// else can filter the harem (`$mm Re:Zero`), and a sync must read the whole collection.
const haremCommandPattern = /^\$(?:mm|mymarry|harem)(?:\s+<@!?(\d+)>)?$/i;

const pageCounterPattern = /(\d+)\s*\/\s*(\d+)/;

const customEmojiPattern = /<a?:\w+:\d+>/g;
const markupPattern = /\*\*|__|~~|\|\||[*`]|​/g;
const imageLinkPattern = /\s+-\s+<?https?:\/\/\S+>?$/;
const keysPattern = /\s+·\s+.*$/;
const kakeraPattern = /\s+\(?[\d,.]+\s*ka\)?$/i;
const edgeEmojiPattern =
  /^(?:\p{Extended_Pictographic}️?\s*)+|(?:\s*\p{Extended_Pictographic}️?)+$/gu;
const summaryPattern = /total value|kakera|^[\d,.]+\s*ka$/i;

function httpsUrl(url: string | undefined): string | null {
  return url && URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;
}

// Whose whole harem a message asks Mudae for, or null when it is not such a command.
export function haremCommandOwner(content: string, senderId: string): string | null {
  const match = haremCommandPattern.exec(content.trim());
  return match ? (match[1] ?? senderId) : null;
}

// A harem line is a character's name, which flags may follow with keys, kakera or an image link.
export function parseHaremLine(line: string): string | null {
  const name = line
    .replaceAll(customEmojiPattern, "")
    .replaceAll(markupPattern, "")
    .replace(imageLinkPattern, "")
    .replace(keysPattern, "")
    .replace(kakeraPattern, "")
    .replaceAll(edgeEmojiPattern, "")
    .trim();
  return name && !summaryPattern.test(name) ? name : null;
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
  const names = embed.description.split("\n").flatMap((line) => {
    const name = parseHaremLine(line);
    return name ? [name] : [];
  });
  return { page, pageCount, names, imageUrl: httpsUrl(embed.thumbnail?.url) };
}
