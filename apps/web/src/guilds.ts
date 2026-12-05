import type { Guild } from "@mudae-watcher/api-contract";

export const HUES = 8;

// Watched servers first, each group keeping the API's order.
export function sortGuilds(guilds: ReadonlyArray<Guild>): Array<Guild> {
  return guilds.toSorted((a, b) => Number(b.registered) - Number(a.registered));
}

// Like Discord's placeholder for servers without an icon: the first letter of each word.
export function nameInitials(name: string) {
  return name
    .split(/\s+/u)
    .flatMap((word) => Array.from(word).slice(0, 1))
    .slice(0, 3)
    .join("");
}

export function guildHue(guildId: string) {
  return Number(BigInt(guildId) % BigInt(HUES));
}

export function stableHash(text: string) {
  let hash = 0;
  for (const char of text) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
  }
  return hash;
}

export function characterHue(characterId: string) {
  return stableHash(characterId) % HUES;
}

export const WAVES = 8;

// Items enter in waves; past the last one they all arrive together.
export function entranceWave(index: number) {
  return Math.min(index, WAVES - 1);
}
