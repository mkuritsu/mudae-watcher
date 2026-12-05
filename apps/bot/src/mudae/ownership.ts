export type Divorce = { kind: "divorce"; characterName: string; username: string };

export type Gift = { kind: "gift"; characterNames: Array<string>; recipientId: string };

// Mudae lists the trade's initiator's characters first.
export type Trade = { kind: "trade"; sides: [Array<string>, Array<string>] };

export type OwnershipChange = Divorce | Gift | Trade;

const leadingEmoji = String.raw`^(?:\p{Extended_Pictographic}️?\s*)*`;

// Discord usernames are lowercase letters, digits, "_" and ".", so the name before them may hold " and ".
const divorcePattern = new RegExp(
  `${leadingEmoji}(?<character>.+) and (?<username>[\\w.]+) are now divorced\\.`,
  "iu",
);

const giftPattern = new RegExp(`${leadingEmoji}(?<names>.+?) given to <@!?(?<userId>\\d+)>`, "u");

const tradePattern = /The exchange is over:?\s*(?<left>.*?)\s+vs\.?\s+(?<right>.*)$/su;

const kakeraAmountPattern = /^[\d,.]+\s*(?:ka|kakera)?$/i;

const ownershipHintPattern = /are now divorced|given to <@|exchange is over/i;

function stripMarkup(content: string): string {
  return content
    .replaceAll(/\*\*|__|​/g, "")
    .replaceAll(/<a?:\w+:\d+>|:kakera:/g, "")
    .trim();
}

function splitNames(list: string): Array<string> {
  return list
    .split(/,\s*|\n/)
    .map((name) => name.trim())
    .filter((name) => name && !kakeraAmountPattern.test(name));
}

function parseDivorce(lines: ReadonlyArray<string>): Divorce | null {
  for (const line of lines) {
    const groups = divorcePattern.exec(line)?.groups;
    const characterName = groups?.["character"]?.trim();
    const username = groups?.["username"];
    if (characterName && username) {
      return { kind: "divorce", characterName, username };
    }
  }
  return null;
}

function parseGift(lines: ReadonlyArray<string>): Gift | null {
  for (const line of lines) {
    const groups = giftPattern.exec(line)?.groups;
    const characterNames = splitNames(groups?.["names"] ?? "");
    const recipientId = groups?.["userId"];
    if (characterNames.length > 0 && recipientId) {
      return { kind: "gift", characterNames, recipientId };
    }
  }
  return null;
}

function parseTrade(content: string): Trade | null {
  const groups = tradePattern.exec(content)?.groups;
  if (!groups) {
    return null;
  }
  const sides: Trade["sides"] = [
    splitNames(groups["left"] ?? ""),
    splitNames(groups["right"] ?? ""),
  ];
  return sides[0].length + sides[1].length > 0 ? { kind: "trade", sides } : null;
}

export function parseOwnershipChange(content: string): OwnershipChange | null {
  const text = stripMarkup(content);
  const lines = text.split("\n").map((line) => line.trim());
  return parseDivorce(lines) ?? parseGift(lines) ?? parseTrade(text);
}

// Flags messages that look like a divorce, gift or trade, to log the ones the parsers miss.
export function mentionsOwnershipChange(content: string): boolean {
  return ownershipHintPattern.test(content);
}
