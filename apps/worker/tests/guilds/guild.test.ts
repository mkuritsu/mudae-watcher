import type { GuildUser } from "@mudae-watcher/service-contract";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import { catalog } from "../../src/catalog/catalog.ts";
import { guild } from "../../src/guilds/guild.ts";

function userNamed(userId: string, username: string): GuildUser {
  return {
    userId,
    username,
    displayName: username,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  };
}

const alice = userNamed("100000000000000001", "alice");
const bob = userNamed("100000000000000002", "bob");

const ids = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => String(from + index));
const names = (characterIds: ReadonlyArray<string>) => characterIds.map((id) => `Character ${id}`);

const at = Date.parse("2026-12-05T12:00:00.000Z");

let guildCount = 0;
let stub: ReturnType<typeof guild>;

// In claim order, like `$mm`.
async function harem(user: GuildUser) {
  const collection = await stub.listCollection(user.userId);
  return collection.toSorted((a, b) => a.claimedAt - b.claimedAt).map((owned) => owned.characterId);
}

async function claimAll(user: GuildUser, characterIds: ReadonlyArray<string>) {
  for (const id of characterIds) {
    await stub.recordClaim(user, id, 30, at);
  }
  await stub.finishHarem(user.userId, characterIds, characterIds, Date.now());
}

beforeAll(async () => {
  await catalog(env).upsertCharacters(
    ids(0, 60).map((characterId) => ({
      characterId,
      name: `Character ${characterId}`,
      uniqueName: `Character ${characterId}`,
      series: "Some Series",
      imageUrl: "https://mudae.net/uploads/1/a.png",
    })),
  );
});

beforeEach(() => {
  guildCount += 1;
  stub = guild(env, `guild-${guildCount}`);
});

describe("recordPageGift", () => {
  it("moves the giver's page to the end of the recipient's harem, in order", async () => {
    await claimAll(alice, ids(0, 33));
    await claimAll(bob, ids(50, 52));

    const changes = await stub.recordPageGift(alice.userId, bob, [2], at);

    expect(changes.moved.map(({ characterId }) => characterId)).toEqual(ids(15, 30));
    expect(changes.moved.every(({ ownerId }) => ownerId === bob.userId)).toBe(true);
    expect(await harem(alice)).toEqual([...ids(0, 15), ...ids(30, 33)]);
    expect(await harem(bob)).toEqual([...ids(50, 52), ...ids(15, 30)]);
  });

  it("gives the whole harem to a member not seen before", async () => {
    await claimAll(alice, ids(0, 20));

    await stub.recordPageGift(alice.userId, bob, [1, 2], at);

    expect(await harem(alice)).toEqual([]);
    expect(await harem(bob)).toEqual(ids(0, 20));
  });

  it("finds the pages of characters that were given themselves", async () => {
    const given = ids(0, 20).toReversed();
    await claimAll(alice, ids(0, 20));
    await stub.recordGift(bob, names(given), at);

    await stub.recordPageGift(bob.userId, alice, [2], at);

    expect(await harem(alice)).toEqual(given.slice(15));
  });

  it("changes nothing for a giver without that page", async () => {
    await claimAll(alice, ids(0, 3));

    expect(await stub.recordPageGift(alice.userId, bob, [2], at)).toEqual({
      moved: [],
      removed: [],
      unknown: ["page 2"],
    });
    expect(await harem(alice)).toEqual(ids(0, 3));
  });
});

describe("browseCatalog", () => {
  it("says which characters someone in this guild has, with their kakera", async () => {
    await claimAll(alice, ["0"]);

    const { characters, total } = await stub.browseCatalog({
      search: "",
      sort: "name",
      order: "asc",
      series: [],
      page: 1,
      pageSize: 60,
    });

    expect(total).toBe(60);
    expect(characters.filter(({ claim }) => claim !== null)).toMatchObject([
      { characterId: "0", claim: { kakera: 30, owner: alice } },
    ]);
  });

  it("lists only the characters claimed in this guild, or only the rest", async () => {
    await claimAll(alice, ["0"]);
    await claimAll(bob, ["7"]);
    const query = { search: "", order: "asc", page: 1, pageSize: 60 } as const;

    const claimed = await stub.browseCatalog({ ...query, series: [], claimed: "yes" });
    const unclaimed = await stub.browseCatalog({ ...query, series: [], claimed: "no" });

    expect(claimed.characters.map(({ characterId }) => characterId)).toEqual(["0", "7"]);
    expect(claimed.total).toBe(2);
    expect(unclaimed.total).toBe(58);
    expect(unclaimed.characters.every(({ claim }) => claim === null)).toBe(true);
  });

  it("sorts by this guild's kakera", async () => {
    await stub.recordClaim(alice, "3", 40, at);
    await stub.recordClaim(bob, "9", 700, at);

    const { characters } = await stub.browseCatalog({
      search: "",
      sort: "kakera",
      order: "desc",
      series: [],
      page: 1,
      pageSize: 3,
    });

    expect(characters.map(({ characterId }) => characterId)).toEqual(["9", "3", "0"]);
  });
});

function events() {
  return runInDurableObject(stub, (_, { storage }) => [
    ...storage.sql
      .exec(
        "SELECT kind, at, user_id, target_id, character_id, kakera FROM events ORDER BY event_id",
      )
      .raw(),
  ]);
}

function clearEvents() {
  return runInDurableObject(stub, (_, { storage }) => {
    storage.sql.exec("DELETE FROM events");
  });
}

describe("events", () => {
  it("records rolls once, however often they are sent", async () => {
    const rolls = [
      { at, userId: alice.userId, characterId: "1", kakera: 40 },
      { at: at + 1, userId: null, characterId: "1", kakera: 41 },
    ];

    expect(await stub.recordRolls(rolls)).toBe(2);
    expect(await stub.recordRolls(rolls)).toBe(0);
    expect(await events()).toEqual([
      ["roll", at, alice.userId, null, "1", 40],
      ["roll", at + 1, null, null, "1", 41],
    ]);
  });

  it("records a claim, also of a character the catalog does not have", async () => {
    await stub.recordClaim(alice, "3", 40, at);
    await stub.recordClaim(alice, "3", 40, at);
    await stub.recordClaim(bob, "999", 50, at);

    expect(await events()).toEqual([
      ["claim", at, alice.userId, null, "3", 40],
      ["claim", at, bob.userId, null, "999", 50],
    ]);
  });

  it("records a divorce, also of a character never seen claimed", async () => {
    await claimAll(alice, ["1"]);
    await clearEvents();

    await stub.recordDivorce(alice.userId, "Character 1", at);
    await stub.recordDivorce(alice.userId, "Character 2", at);
    await stub.recordDivorce(alice.userId, "Nobody", at);

    expect(await events()).toEqual([
      ["divorce", at, alice.userId, null, "1", null],
      ["divorce", at, alice.userId, null, "2", null],
    ]);
  });

  it("records who gave each character of a gift, once", async () => {
    await claimAll(alice, ["1"]);
    await clearEvents();

    await stub.recordGift(bob, names(["1", "2"]), at);
    await stub.recordGift(bob, names(["1", "2"]), at);

    expect(await events()).toEqual([
      ["gift", at, alice.userId, bob.userId, "1", null],
      ["gift", at, null, bob.userId, "2", null],
    ]);
  });

  it("records the characters of given pages", async () => {
    await claimAll(alice, ids(0, 16));
    await clearEvents();

    await stub.recordPageGift(alice.userId, bob, [2], at);

    expect(await events()).toEqual([["gift", at, alice.userId, bob.userId, "15", null]]);
  });

  it("records both sides of a trade", async () => {
    await claimAll(alice, ["1"]);
    await claimAll(bob, ["2"]);
    await clearEvents();

    await stub.recordTrade([names(["1", "3"]), names(["2"])], at);

    expect(await events()).toEqual([
      ["trade", at, alice.userId, bob.userId, "1", null],
      ["trade", at, alice.userId, bob.userId, "3", null],
      ["trade", at, bob.userId, alice.userId, "2", null],
    ]);
  });
});
