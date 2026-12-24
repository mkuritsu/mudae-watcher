import { describe, expect, it } from "vite-plus/test";

import { unwatchedEmbed, watchedEmbed } from "../src/embeds.ts";
import {
  formatClaimReply,
  formatDivorceReply,
  formatGiftReply,
  formatPageGiftReply,
  formatTradeReply,
  formatUnknownClaimReply,
  formatUnknownPageGiftReply,
} from "../src/replies.ts";

const layton = {
  characterId: "7097270",
  name: "Professor Layton",
  uniqueName: "Professor Layton",
  series: "Professor Layton",
  ownerId: "223456789012345678",
  claimedAt: "2026-12-05T12:00:00.000Z",
  imageUrl: null,
  kakera: 54,
  kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
};
const laytonLink = "[Professor Layton](https://mudae.net/character/7097270)";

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
    ).toStrictEqual(
      watchedEmbed(
        "Character [7097270](https://mudae.net/character/7097270) claim of 54<:kakera:1578462804535418880> by **someone** was been watched 🔍",
      ),
    );
  });
});

describe("formatUnknownClaimReply", () => {
  it("says the claim was not watched and why", () => {
    expect(
      formatUnknownClaimReply({
        characterId: "7097270",
        characterName: "Professor Layton",
        series: "Professor Layton",
        kakeraValue: 54,
        claimedBy: "someone",
      }),
    ).toStrictEqual(
      unwatchedEmbed(
        "Character [7097270](https://mudae.net/character/7097270) claim by **someone** was not watched: **Professor Layton** is not in Mudae Watcher’s database yet ⚠️",
      ),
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
    ).toStrictEqual(watchedEmbed(`Divorce of ${laytonLink} by **someone** was been watched 🔍`));
  });

  it("notes a character no watched collection held", () => {
    expect(
      formatDivorceReply(
        { kind: "divorce", characterName: "Nobody", username: "someone" },
        { moved: [], removed: [], unknown: ["Nobody"] },
      ),
    ).toStrictEqual(
      watchedEmbed("Divorce of **Nobody** by **someone** was been watched 🔍", [
        "Not in any watched collection: Nobody",
      ]),
    );
  });
});

describe("character links", () => {
  it("recognise Mudae's unique name, also with the tag in parentheses", () => {
    const rem = {
      ...layton,
      characterId: "117263",
      name: "Rem",
      uniqueName: "Rem {DN}",
      series: "Death Note",
    };

    expect(
      formatGiftReply(
        { kind: "gift", characterNames: ["Rem (DN)", "rem {dn}", "Rem"], recipientId: "1" },
        "friend",
        { moved: [rem], removed: [], unknown: ["Rem"] },
      ),
    ).toStrictEqual(
      watchedEmbed(
        "Gift of [Rem (DN)](https://mudae.net/character/117263), [rem {dn}](https://mudae.net/character/117263), **Rem** to **friend** was been watched 🔍",
        ["Not in any watched collection: Rem"],
      ),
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
    ).toStrictEqual(
      watchedEmbed(`Gift of ${laytonLink}, **Nobody** to **friend** was been watched 🔍`, [
        "Not in any watched collection: Nobody",
      ]),
    );
  });
});

describe("formatPageGiftReply", () => {
  it("says how many characters the page held", () => {
    expect(
      formatPageGiftReply({ kind: "page-gift", pages: [1], recipientId: "1" }, "giver", "friend", {
        moved: [layton],
        removed: [],
        unknown: [],
      }),
    ).toStrictEqual(
      watchedEmbed(
        "Gift of harem page **1** (1 character) from **giver** to **friend** was been watched 🔍",
      ),
    );
  });

  it("notes the pages past the end of the giver's watched collection", () => {
    expect(
      formatPageGiftReply(
        { kind: "page-gift", pages: [1, 2, 3], recipientId: "1" },
        "giver",
        "friend",
        { moved: [layton, layton], removed: [], unknown: ["page 2", "page 3"] },
      ),
    ).toStrictEqual(
      watchedEmbed(
        "Gift of harem pages **1, 2, 3** (2 characters) from **giver** to **friend** was been watched 🔍",
        ["Not in any watched collection: page 2, page 3"],
      ),
    );
  });
});

describe("formatUnknownPageGiftReply", () => {
  it("says the gift was not watched and what to do", () => {
    expect(
      formatUnknownPageGiftReply({ kind: "page-gift", pages: [1], recipientId: "1" }, "friend"),
    ).toStrictEqual(
      unwatchedEmbed(
        "Gift of harem page **1** to **friend** was not watched: Mudae Watcher could not tell who gave it. Sync both collections to update them ⚠️",
      ),
    );
  });
});

describe("formatTradeReply", () => {
  it("shows what each side gave", () => {
    expect(
      formatTradeReply(
        { kind: "trade", sides: [["Professor Layton"], []] },
        { moved: [], removed: [layton], unknown: [], completedTrades: 0 },
      ),
    ).toStrictEqual(watchedEmbed(`Trade of ${laytonLink} for nothing was been watched 🔍`));
  });

  it("says when it made a trade started on the website", () => {
    expect(
      formatTradeReply(
        { kind: "trade", sides: [["Professor Layton"], []] },
        { moved: [layton], removed: [], unknown: [], completedTrades: 1 },
      ),
    ).toStrictEqual(
      watchedEmbed(`Trade of ${laytonLink} for nothing was been watched 🔍`, [
        "Marked as completed on Mudae Watcher ✅",
      ]),
    );
  });
});
