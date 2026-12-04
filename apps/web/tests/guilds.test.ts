import type { Guild } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { GUILD_HUES, groupGuilds, guildHue, guildInitials } from "../src/guilds.ts";

function guild(id: string, name: string, registered: boolean): Guild {
  return { id, name, iconUrl: null, registered };
}

const guilds = [
  guild("100000000000000001", "Harem Enjoyers", true),
  guild("200000000000000002", "Kakera Lounge", true),
  guild("300000000000000003", "Book Club", false),
  guild("400000000000000004", "Anime Hub", false),
];

describe("groupGuilds", () => {
  it("splits watched and unwatched guilds, keeping their order", () => {
    expect(groupGuilds(guilds, "")).toEqual({
      watched: [guilds[0], guilds[1]],
      unwatched: [guilds[2], guilds[3]],
    });
  });

  it("filters by name, ignoring case and surrounding spaces", () => {
    expect(groupGuilds(guilds, "  kAKERA ")).toEqual({ watched: [guilds[1]], unwatched: [] });
    expect(groupGuilds(guilds, "club")).toEqual({ watched: [], unwatched: [guilds[2]] });
    expect(groupGuilds(guilds, "nothing")).toEqual({ watched: [], unwatched: [] });
  });
});

describe("guildInitials", () => {
  it.each([
    ["Harem Enjoyers", "HE"],
    ["mudae", "m"],
    ["  The Big  Kakera Club ", "TBK"],
    ["🌸 Waifu Wars", "🌸WW"],
    ["", ""],
  ])("%j → %j", (name, initials) => {
    expect(guildInitials(name)).toBe(initials);
  });
});

describe("guildHue", () => {
  it("is stable and within range", () => {
    for (const { id } of guilds) {
      const hue = guildHue(id);
      expect(hue).toBe(guildHue(id));
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(GUILD_HUES);
    }
  });
});
