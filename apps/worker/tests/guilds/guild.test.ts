import type { GuildUser } from "@mudae-watcher/service-contract";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import { catalog } from "../../src/catalog/catalog.ts";
import { EVENTS_PAGE } from "../../src/guilds/events.ts";
import type { GuildCatalogQuery } from "../../src/guilds/guild.ts";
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
      gender: "female",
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

const byOwner = async (query: Partial<GuildCatalogQuery>) => {
  const { characters } = await stub.browseCatalog({
    search: "",
    sort: "owner",
    order: "asc",
    series: [],
    hideGender: [],
    page: 1,
    pageSize: 5,
    ...query,
  });
  return characters.map(({ characterId }) => characterId);
};

const count = async (query: Partial<GuildCatalogQuery>) => {
  const { total, claimed } = await stub.browseCatalog({
    search: "",
    order: "asc",
    series: [],
    hideGender: [],
    page: 1,
    pageSize: 1,
    ...query,
  });
  return { total, claimed };
};

describe("browseCatalog", () => {
  it("says which characters someone in this guild has, with their kakera", async () => {
    await claimAll(alice, ["0"]);

    const { characters, total } = await stub.browseCatalog({
      search: "",
      sort: "name",
      order: "asc",
      series: [],
      hideGender: [],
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

    const claimed = await stub.browseCatalog({
      ...query,
      series: [],
      hideGender: [],
      claimed: "yes",
    });
    const unclaimed = await stub.browseCatalog({
      ...query,
      series: [],
      hideGender: [],
      claimed: "no",
    });

    expect(claimed.characters.map(({ characterId }) => characterId)).toEqual(["0", "7"]);
    expect(claimed.total).toBe(2);
    expect(unclaimed.total).toBe(58);
    expect(unclaimed.characters.every(({ claim }) => claim === null)).toBe(true);
  });

  it("leaves out one member's characters, among all or only the claimed", async () => {
    await claimAll(alice, ["0"]);
    await claimAll(bob, ["7"]);
    const query = {
      search: "",
      order: "asc",
      series: [],
      hideGender: [],
      page: 1,
      pageSize: 60,
      hiddenOwnerId: alice.userId,
    } satisfies GuildCatalogQuery;

    const all = await stub.browseCatalog(query);
    const claimed = await stub.browseCatalog({ ...query, claimed: "yes" });
    const unclaimed = await stub.browseCatalog({ ...query, claimed: "no" });

    expect(all.total).toBe(59);
    expect(all.characters.map(({ characterId }) => characterId)).not.toContain("0");
    expect(claimed.characters.map(({ characterId }) => characterId)).toEqual(["7"]);
    expect(unclaimed.total).toBe(58);
  });

  it("counts how many of the characters matching are claimed, not only the page's", async () => {
    await claimAll(alice, ["0", "1"]);
    await claimAll(bob, ["7"]);

    expect(await count({})).toEqual({ total: 60, claimed: 3 });
    expect(await count({ sort: "kakera" })).toEqual({ total: 60, claimed: 3 });
    expect(await count({ search: "Character" })).toEqual({ total: 60, claimed: 3 });
    expect(await count({ hiddenOwnerId: alice.userId })).toEqual({ total: 58, claimed: 1 });
    expect(await count({ claimed: "yes" })).toEqual({ total: 3, claimed: 3 });
    expect(await count({ claimed: "no" })).toEqual({ total: 57, claimed: 0 });
    expect(await count({ series: ["Nothing"] })).toEqual({ total: 0, claimed: 0 });
  });

  it("sorts by owner either way, what no one claimed last by name", async () => {
    await claimAll(bob, ["1", "4"]);
    await claimAll(alice, ["3", "9"]);
    expect(await byOwner({})).toEqual(["3", "9", "1", "4", "0"]);
    expect(await byOwner({ order: "desc" })).toEqual(["1", "4", "3", "9", "0"]);
    expect(await byOwner({ hiddenOwnerId: alice.userId, pageSize: 3 })).toEqual(["1", "4", "0"]);
    expect((await byOwner({ search: "Character" })).slice(0, 4)).toEqual(["3", "9", "1", "4"]);
  });

  it("sorts by this guild's kakera", async () => {
    await stub.recordClaim(alice, "3", 40, at);
    await stub.recordClaim(bob, "9", 700, at);

    const { characters } = await stub.browseCatalog({
      search: "",
      sort: "kakera",
      order: "desc",
      series: [],
      hideGender: [],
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

function roll(index: number, time: number) {
  return { at: time, user: null, characterId: String(index), kakera: 1 };
}

describe("events", () => {
  it("records rolls once, however often they are sent", async () => {
    const rolls = [
      { at, user: alice, characterId: "1", kakera: 40 },
      { at: at + 1, user: null, characterId: "1", kakera: 41 },
    ];

    expect(await stub.recordRolls(rolls)).toBe(2);
    expect(await stub.recordRolls(rolls)).toBe(0);
    expect(await events()).toEqual([
      ["roll", at, alice.userId, null, "1", 40],
      ["roll", at + 1, null, null, "1", 41],
    ]);
  });

  it("saves who rolled among the guild’s users", async () => {
    await stub.recordRolls([{ at, user: alice, characterId: "1", kakera: 40 }]);
    const renamed = { ...alice, displayName: "Alice!" };
    await stub.recordRolls([{ at: at + 1, user: renamed, characterId: "1", kakera: 40 }]);

    expect(await stub.getUser(alice.userId)).toEqual(renamed);
  });

  it("lists a trade and a gift of several characters as one event each", async () => {
    await claimAll(alice, ["1", "3"]);
    await claimAll(bob, ["2"]);
    await clearEvents();
    await stub.recordTrade([names(["1", "3"]), names(["2"])], at);
    await stub.recordGift(alice, names(["1", "3"]), at + 1);

    const { events: listed, next, users } = await stub.listEvents({});

    expect(next).toBeNull();
    expect([...users.keys()].toSorted()).toEqual([alice.userId, bob.userId]);
    expect(listed).toMatchObject([
      {
        kind: "gift",
        userId: bob.userId,
        targetId: alice.userId,
        characters: [{ characterId: "1" }, { characterId: "3" }],
        received: [],
      },
      {
        kind: "trade",
        userId: alice.userId,
        targetId: bob.userId,
        characters: [{ characterId: "1" }, { characterId: "3" }],
        received: [{ characterId: "2" }],
      },
    ]);
  });

  it("pages from the newest event, never splitting those of the same moment", async () => {
    await stub.recordRolls([
      ...Array.from({ length: EVENTS_PAGE - 1 }, (_, index) => roll(index, at + 10 + index)),
      ...[0, 1, 2].map((index) => roll(index, at + 5)),
      roll(9, at),
    ]);

    const first = await stub.listEvents({});
    expect(first.events).toHaveLength(EVENTS_PAGE + 2);
    expect(first.next).toBe(at + 5);
    const second = await stub.listEvents({ before: at + 5 });
    expect(second.events.map((event) => event.at)).toEqual([at]);
    expect(second.next).toBeNull();
  });

  it("searches by member, character and series, keeping trades whole", async () => {
    await claimAll(alice, ["1", "3"]);
    await claimAll(bob, ["2"]);
    await clearEvents();
    await stub.recordTrade([names(["1", "3"]), names(["2"])], at);
    await stub.recordRolls([
      { at: at + 1, user: alice, characterId: "1", kakera: 40 },
      { at: at + 2, user: bob, characterId: "2", kakera: 40 },
      { at: at + 3, user: null, characterId: "4", kakera: 40 },
    ]);
    const search = async (text: string) => (await stub.listEvents({ search: text })).events;
    const times = async (text: string) => (await search(text)).map((event) => event.at - at);

    expect(await times("ALICE")).toEqual([1, 0]);
    expect(await times("bo")).toEqual([2, 0]);
    expect(await times("li")).toEqual([]);
    expect(await times('bob "character')).toEqual([]);
    expect(await times("alice character")).toEqual([1, 0]);
    expect(await search("alice")).toMatchObject([
      { kind: "roll" },
      {
        characters: [{ characterId: "1" }, { characterId: "3" }],
        received: [{ characterId: "2" }],
      },
    ]);
    expect((await stub.listEvents({ search: "alice", kind: "trade" })).events).toHaveLength(1);
  });

  it("lists one kind, through the index that leaves rolls out", async () => {
    await stub.recordRolls([{ at: at + 1, user: alice, characterId: "1", kakera: 40 }]);
    await stub.recordClaim(alice, "3", 40, at);

    expect((await stub.listEvents({ kind: "claim" })).events).toMatchObject([{ kind: "claim" }]);
    expect((await stub.listEvents({ kind: "roll" })).events).toMatchObject([{ kind: "roll" }]);
    const plan = await runInDurableObject(stub, (_, { storage }) =>
      storage.sql
        .exec<{ detail: string }>(
          "EXPLAIN QUERY PLAN SELECT * FROM events WHERE kind <> 'roll' AND kind = ?1 AND at < ?2 ORDER BY at DESC",
          "claim",
          at,
        )
        .toArray()
        .map(({ detail }) => detail),
    );
    expect(plan).toEqual([expect.stringContaining("events_kind (kind=? AND at<?)")]);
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
