import { describe, expect, it } from "vite-plus/test";

import {
  formatUnknownCharacter,
  formatUnknownGiver,
  formatUnmatched,
} from "../src/failure-replies.ts";

describe("formatUnknownCharacter", () => {
  it("links the character and says why its claim was not watched", () => {
    expect(
      formatUnknownCharacter({
        characterId: "7097270",
        characterName: "Professor Layton",
        series: "Professor Layton",
        kakeraValue: 54,
        claimedBy: "someone",
      }).description,
    ).toBe(
      "The claim of [Professor Layton](https://mudae.net/character/7097270) by **someone** was not watched: the character is not in Mudae Watcher’s database yet ⚠️",
    );
  });
});

describe("formatUnknownGiver", () => {
  it("names the pages and what to do", () => {
    expect(
      formatUnknownGiver({ kind: "page-gift", pages: [1, 2], recipientId: "1" }, "friend")
        .description,
    ).toBe(
      "The gift of harem pages **1, 2** to **friend** was not watched: Mudae Watcher could not tell who gave it. Sync both collections to update them ⚠️",
    );
  });
});

describe("formatUnmatched", () => {
  it("lists what could not be found", () => {
    expect(formatUnmatched("The trade", ["Nobody", "Rem"]).description).toBe(
      "The trade was not fully watched: Mudae Watcher could not find **Nobody**, **Rem** in the collections it knows. Sync the collections involved to update them ⚠️",
    );
  });
});
