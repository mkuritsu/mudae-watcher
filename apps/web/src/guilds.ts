import type { Guild } from "@mudae-watcher/api-contract";

export const GUILD_HUES = 8;

export type GuildGroups = {
  watched: Array<Guild>;
  unwatched: Array<Guild>;
};

export function groupGuilds(guilds: ReadonlyArray<Guild>, filter: string): GuildGroups {
  const query = filter.trim().toLocaleLowerCase();
  const groups: GuildGroups = { watched: [], unwatched: [] };
  for (const guild of guilds) {
    if (query && !guild.name.toLocaleLowerCase().includes(query)) {
      continue;
    }
    (guild.registered ? groups.watched : groups.unwatched).push(guild);
  }
  return groups;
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
