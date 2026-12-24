import type { Member } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import { aroundFirst, avatarAt, byCollectionSize, sample } from "../../src/trading/partners.ts";

function member(displayName: string, characterCount: number): Member {
  return {
    id: displayName,
    username: displayName,
    displayName,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
    characterCount,
  };
}

describe("byCollectionSize", () => {
  it("puts the largest collections first, and ties by name", () => {
    const sorted = byCollectionSize([member("Rem", 2), member("Ram", 2), member("Puck", 40)]);

    expect(sorted.map(({ id }) => id)).toStrictEqual(["Puck", "Ram", "Rem"]);
  });
});

describe("aroundFirst", () => {
  it.each([
    [[], []],
    [[1], [1]],
    [
      [1, 2, 3, 4, 5],
      [4, 2, 1, 3, 5],
    ],
  ])("spreads %j as %j", (items, spread) => {
    expect(aroundFirst(items)).toStrictEqual(spread);
  });
});

describe("avatarAt", () => {
  it("asks for the size, unless the avatar only comes in one", () => {
    const custom = "https://cdn.discordapp.com/avatars/1/abc.webp";

    expect(avatarAt(`${custom}?size=128`, 512)).toBe(`${custom}?size=512`);
    expect(avatarAt("https://cdn.discordapp.com/embed/avatars/0.png", 512)).toBe(
      "https://cdn.discordapp.com/embed/avatars/0.png",
    );
  });
});

describe("sample", () => {
  it("picks different items", () => {
    expect(new Set(sample([1, 2, 3, 4], 3)).size).toBe(3);
    expect(sample([1, 2], 5).toSorted((a, b) => a - b)).toStrictEqual([1, 2]);
  });
});
