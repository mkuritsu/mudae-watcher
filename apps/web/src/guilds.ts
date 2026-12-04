import type { Guild } from "@mudae-watcher/api-contract";

export const GUILD_HUES = 8;

// Watched servers first, each group keeping the API's order.
export function sortGuilds(guilds: ReadonlyArray<Guild>): Array<Guild> {
  return guilds.toSorted((a, b) => Number(b.registered) - Number(a.registered));
}

// Like Discord's placeholder for servers without an icon: the first letter of each word.
export function guildInitials(name: string) {
  return name
    .split(/\s+/u)
    .flatMap((word) => Array.from(word).slice(0, 1))
    .slice(0, 3)
    .join("");
}

export function guildHue(guildId: string) {
  return Number(BigInt(guildId) % BigInt(GUILD_HUES));
}

export const WAVES = 8;

// Items enter in waves; past the last one they all arrive together.
export function entranceWave(index: number) {
  return Math.min(index, WAVES - 1);
}
