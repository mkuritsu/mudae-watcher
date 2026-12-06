import type { Guild } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import {
  HUES,
  WAVES,
  characterHue,
  entranceWave,
  guildHue,
  nameInitials,
  sortGuilds,
} from "../src/guilds.ts";

function guild(id: string, name: string, registered: boolean): Guild {
  return { id, name, iconUrl: null, registered, canManage: false };
}

const harem = guild("100000000000000001", "Harem Enjoyers", true);
const kakera = guild("200000000000000002", "Kakera Lounge", true);
const books = guild("300000000000000003", "Book Club", false);
const anime = guild("400000000000000004", "Anime Hub", false);
const guilds = [harem, kakera, books, anime];

describe("sortGuilds", () => {
  it("puts watched guilds first, keeping their order", () => {
    expect(sortGuilds([books, harem, anime, kakera])).toEqual([harem, kakera, books, anime]);
  });
});

describe("nameInitials", () => {
  it.each([
    ["Harem Enjoyers", "HE"],
    ["mudae", "m"],
    ["  The Big  Kakera Club ", "TBK"],
    ["🌸 Waifu Wars", "🌸WW"],
    ["", ""],
  ])("%j → %j", (name, initials) => {
    expect(nameInitials(name)).toBe(initials);
  });
});

describe("guildHue", () => {
  it("is stable and within range", () => {
    for (const { id } of guilds) {
      const hue = guildHue(id);
      expect(hue).toBe(guildHue(id));
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(HUES);
    }
  });
});

describe("characterHue", () => {
  it("is stable, within range and spread across the hues", () => {
    const ids = Array.from({ length: 200 }, (_, index) => String(7_097_270 + index * 13));
    const hues = ids.map(characterHue);

    expect(ids.map(characterHue)).toEqual(hues);
    expect(hues.every((hue) => hue >= 0 && hue < HUES)).toBe(true);
    expect(new Set(hues).size).toBe(HUES);
  });
});

describe("entranceWave", () => {
  it("staggers the first items and groups the rest in the last wave", () => {
    expect([0, 1, 6, 7, 8, 40].map(entranceWave)).toEqual([0, 1, 6, 7, 7, 7]);
    expect(entranceWave(100)).toBe(WAVES - 1);
  });
});
