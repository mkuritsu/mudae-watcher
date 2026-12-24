import { describe, expect, it } from "vite-plus/test";

import type { CatalogCharacter } from "../../src/catalog/catalog.ts";
import { toLogEntries } from "../../src/guilds/log-entry.ts";

const alice = {
  userId: "1",
  username: "alice",
  displayName: "Alice",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};
const rem: CatalogCharacter = {
  characterId: "7",
  name: "Rem",
  uniqueName: "Rem",
  series: "Re:Zero",
  gender: "female",
  imageUrl: "https://mudae.net/uploads/7/a.png",
};

describe("toLogEntries", () => {
  it("names the members and characters it knows, and leaves the others null", () => {
    const entries = toLogEntries({
      events: [
        {
          id: 3,
          kind: "gift",
          at: Date.parse("2026-12-05T12:00:00.000Z"),
          userId: "1",
          targetId: "2",
          characters: [
            { characterId: "7", kakera: null },
            { characterId: "8", kakera: null },
          ],
          received: [],
        },
      ],
      users: new Map([["1", alice]]),
      characters: new Map([["7", rem]]),
    });

    expect(entries).toEqual([
      {
        id: "3",
        kind: "gift",
        at: "2026-12-05T12:00:00.000Z",
        user: { id: "1", username: "alice", displayName: "Alice", avatarUrl: alice.avatarUrl },
        target: null,
        characters: [
          { id: "7", name: "Rem", series: "Re:Zero", imageUrl: rem.imageUrl, kakera: null },
          { id: "8", name: null, series: null, imageUrl: null, kakera: null },
        ],
        received: [],
      },
    ]);
  });
});
