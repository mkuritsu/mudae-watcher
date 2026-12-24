import type { GuildUser } from "@mudae-watcher/service-contract";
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

let guildCount = 0;
let stub: ReturnType<typeof guild>;

// In claim order, like `$mm`.
async function harem(user: GuildUser) {
  const collection = await stub.listCollection(user.userId);
  return collection.toSorted((a, b) => a.claimedAt - b.claimedAt).map((owned) => owned.characterId);
}

async function claimAll(user: GuildUser, characterIds: ReadonlyArray<string>) {
  for (const id of characterIds) {
    await stub.recordClaim(user, id, 30);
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

    const changes = await stub.recordPageGift(alice.userId, bob, [2]);

    expect(changes.moved.map(({ characterId }) => characterId)).toEqual(ids(15, 30));
    expect(changes.moved.every(({ ownerId }) => ownerId === bob.userId)).toBe(true);
    expect(await harem(alice)).toEqual([...ids(0, 15), ...ids(30, 33)]);
    expect(await harem(bob)).toEqual([...ids(50, 52), ...ids(15, 30)]);
  });

  it("gives the whole harem to a member not seen before", async () => {
    await claimAll(alice, ids(0, 20));

    await stub.recordPageGift(alice.userId, bob, [1, 2]);

    expect(await harem(alice)).toEqual([]);
    expect(await harem(bob)).toEqual(ids(0, 20));
  });

  it("finds the pages of characters that were given themselves", async () => {
    const given = ids(0, 20).toReversed();
    await claimAll(alice, ids(0, 20));
    await stub.recordGift(bob, names(given));

    await stub.recordPageGift(bob.userId, alice, [2]);

    expect(await harem(alice)).toEqual(given.slice(15));
  });

  it("changes nothing for a giver without that page", async () => {
    await claimAll(alice, ids(0, 3));

    expect(await stub.recordPageGift(alice.userId, bob, [2])).toEqual({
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
    await stub.recordClaim(alice, "3", 40);
    await stub.recordClaim(bob, "9", 700);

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
