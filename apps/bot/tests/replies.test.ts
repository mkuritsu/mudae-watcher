import { describe, expect, it } from "vite-plus/test";

import {
  formatClaimReply,
  formatDivorceReply,
  formatGiftReply,
  formatTradeReply,
} from "../src/replies.ts";

const layton = {
  characterId: "7097270",
  name: "Professor Layton",
  series: "Professor Layton",
  ownerId: "223456789012345678",
  claimedAt: "2026-12-05T12:00:00.000Z",
  imageUrl: null,
};
const laytonLink = "[Professor Layton](<https://mudae.net/character/7097270>)";

describe("formatClaimReply", () => {
  it("links the character and shows its kakera value", () => {
    expect(
      formatClaimReply({
        characterId: "7097270",
        characterName: "Professor Layton",
        series: "Professor Layton",
        kakeraValue: 54,
        claimedBy: "someone",
      }),
    ).toBe(
      "Character [7097270](<https://mudae.net/character/7097270>) claim of 54<:kakera:1578462804535418880> by **someone** was been watched 🔍",
    );
  });
});

describe("formatDivorceReply", () => {
  it("links the divorced character", () => {
    expect(
      formatDivorceReply(
        { kind: "divorce", characterName: "Professor Layton", username: "someone" },
        { moved: [], removed: [layton], unknown: [] },
      ),
    ).toBe(`Divorce of ${laytonLink} by **someone** was been watched 🔍`);
  });

  it("notes a character no watched collection held", () => {
    expect(
      formatDivorceReply(
        { kind: "divorce", characterName: "Nobody", username: "someone" },
        { moved: [], removed: [], unknown: ["Nobody"] },
      ),
    ).toBe(
      "Divorce of **Nobody** by **someone** was been watched 🔍\n-# Not in any watched collection: Nobody",
    );
  });
});

describe("formatGiftReply", () => {
  it("lists the given characters and the recipient", () => {
    expect(
      formatGiftReply(
        { kind: "gift", characterNames: ["Professor Layton", "Nobody"], recipientId: "1" },
        "friend",
        { moved: [layton], removed: [], unknown: ["Nobody"] },
      ),
    ).toBe(
      `Gift of ${laytonLink}, **Nobody** to **friend** was been watched 🔍\n-# Not in any watched collection: Nobody`,
    );
  });
});

describe("formatTradeReply", () => {
  it("shows what each side gave", () => {
    expect(
      formatTradeReply(
        { kind: "trade", sides: [["Professor Layton"], []] },
        { moved: [], removed: [layton], unknown: [] },
      ),
    ).toBe(`Trade of ${laytonLink} for nothing was been watched 🔍`);
  });
});
