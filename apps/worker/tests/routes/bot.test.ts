import {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  OwnershipChanges,
  RecordClaimResponse,
  RecordHaremPageResponse,
  RecordRollsResponse,
  RecordTradeResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import type {
  GuildUser,
  RecordHaremPageRequest,
  Registration,
} from "@mudae-watcher/service-contract";
import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import type { CatalogCharacter } from "../../src/catalog/catalog.ts";
import { charactersNamed, indexByName } from "../../src/catalog/character-names.ts";
import type { OwnedCharacter, RolledCharacter } from "../../src/guilds/guild.ts";
import type { OwnershipPlan } from "../../src/guilds/ownership.ts";
import { planDivorce, planGift, planPageGift, planTrade } from "../../src/guilds/ownership.ts";
import { botService } from "../../src/routes/bot.ts";

const at = "2026-12-05T12:00:00.000Z";
const token = "test-token-0123456789";
const guildId = "123456789012345678";

class MemoryRegistrations {
  readonly registrations = new Map<string, Registration>();

  list() {
    return [...this.registrations.values()];
  }

  has(id: string) {
    return this.registrations.has(id);
  }

  add(id: string) {
    const existing = this.registrations.get(id);
    if (existing) {
      return { registration: existing, created: false };
    }
    const registration = { guildId: id, registeredAt: "2026-12-04T12:00:00.000Z" };
    this.registrations.set(id, registration);
    return { registration, created: true };
  }

  remove(id: string) {
    return this.registrations.delete(id);
  }
}

const claimedAt = Date.parse("2026-12-05T12:00:00.000Z");
const kakeraUpdatedAt = Date.parse("2026-12-05T11:00:00.000Z");

const imageUrl = "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png";

const character: CatalogCharacter = {
  characterId: "7097270",
  name: "Some Character",
  uniqueName: "Some Character",
  series: "Some Series",
  gender: "female",
  imageUrl,
};
const partnerCharacter: CatalogCharacter = {
  characterId: "7097271",
  name: "Other Character",
  uniqueName: "Other Character {OS}",
  series: "Other Series",
  gender: "male",
  imageUrl: "https://mudae.net/uploads/7097271/a.png",
};
const catalog = new Map(
  [character, partnerCharacter].map((entry) => [entry.characterId, entry] as const),
);

class MemoryGuild {
  readonly users = new Map<string, GuildUser>();
  readonly claims = new Map<string, OwnedCharacter>();
  readonly rolls: Array<RolledCharacter> = [];

  private readonly findByName = (name: string) =>
    charactersNamed(name, indexByName(this.claims.values()));

  private apply(plan: OwnershipPlan<OwnedCharacter>) {
    const moved = plan.moves.map(({ character: moving, ownerId }) => {
      const updated = { ...moving, ownerId, claimedAt };
      this.claims.set(moving.characterId, updated);
      return updated;
    });
    for (const removed of plan.removals) {
      this.claims.delete(removed.characterId);
    }
    return { moved, removed: plan.removals, unknown: plan.unknown };
  }

  recordRolls(rolls: ReadonlyArray<RolledCharacter>) {
    this.rolls.push(...rolls);
    return rolls.length;
  }

  recordDivorce(userId: string, characterName: string) {
    return this.apply(planDivorce(userId, characterName, this.findByName));
  }

  recordGift(recipient: GuildUser, characterNames: ReadonlyArray<string>) {
    this.users.set(recipient.userId, recipient);
    return this.apply(planGift(recipient.userId, characterNames, this.findByName));
  }

  recordPageGift(giverId: string, recipient: GuildUser, pages: ReadonlyArray<number>) {
    this.users.set(recipient.userId, recipient);
    const harem = [...this.claims.values()].filter(({ ownerId }) => ownerId === giverId);
    return this.apply(planPageGift(recipient.userId, pages, harem));
  }

  recordTrade(sides: readonly [ReadonlyArray<string>, ReadonlyArray<string>]) {
    return { ...this.apply(planTrade(sides, this.findByName)), completedTrades: 0 };
  }

  recordClaim(user: GuildUser, characterId: string, kakera: number) {
    const known = catalog.get(characterId);
    if (!known) {
      return { status: "unknown-character" } as const;
    }
    this.users.set(user.userId, user);
    const claimed = { ...known, ownerId: user.userId, claimedAt, kakera, kakeraUpdatedAt };
    this.claims.set(characterId, claimed);
    return { status: "claimed", character: claimed } as const;
  }
}

const app = new Hono<{ Bindings: Env }>().route("/api/bot", botService);

let store: MemoryRegistrations;
let guilds: Map<string, MemoryGuild>;
let haremPages: Array<{ syncId: string; page: RecordHaremPageRequest }>;

const syncsStub = {
  recordHaremPage: (syncId: string, page: RecordHaremPageRequest) => {
    haremPages.push({ syncId, page });
    return syncId === "listening";
  },
};

function guildStub(id: string) {
  const existing = guilds.get(id);
  if (existing) {
    return existing;
  }
  const created = new MemoryGuild();
  guilds.set(id, created);
  return created;
}

beforeEach(() => {
  store = new MemoryRegistrations();
  guilds = new Map();
  haremPages = [];
});

function request(
  path: string,
  init: RequestInit = {},
  authorization = `Bearer ${token}`,
  environment = "production",
) {
  const headers = new Headers(init.headers);
  headers.set("authorization", authorization);
  return app.request(
    path,
    { ...init, headers },
    {
      ENVIRONMENT: environment,
      API_TOKEN: token,
      REGISTRATIONS: { getByName: () => store },
      GUILDS: { getByName: guildStub },
      SYNCS: { getByName: () => syncsStub },
    },
    {
      waitUntil: () => {},
      passThroughOnException: () => {},
      props: {},
    },
  );
}

function post(body: unknown) {
  return request("/api/bot/registrations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("authentication", () => {
  it.each([
    ["no token", ""],
    ["a wrong token", "Bearer nope"],
    ["a malformed header", token],
  ])("rejects requests with %s", async (_, authorization) => {
    const response = await request("/api/bot/registrations", {}, authorization);

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(ApiError.parse(await response.json())).toEqual({ error: "Unauthorized" });
  });

  it("still responds 401 when the app has its own error handler", async () => {
    const withErrorHandler = new Hono<{ Bindings: Env }>()
      .route("/api/bot", botService)
      .onError((_, c) => c.json({ error: "Internal server error" } satisfies ApiError, 500));

    const response = await withErrorHandler.request(
      "/api/bot/registrations",
      {},
      { ENVIRONMENT: "production", API_TOKEN: token, REGISTRATIONS: { getByName: () => store } },
    );

    expect(response.status).toBe(401);
  });
});

describe("local environment", () => {
  it('accepts "undefined" as the token', async () => {
    const response = await request("/api/bot/registrations", {}, "Bearer undefined", "local");

    expect(response.status).toBe(200);
  });

  it("rejects the API_TOKEN", async () => {
    const response = await request("/api/bot/registrations", {}, `Bearer ${token}`, "local");

    expect(response.status).toBe(401);
  });
});

describe("deployed environment without API_TOKEN", () => {
  it('fails instead of accepting "undefined"', async () => {
    const response = await app.request(
      "/api/bot/registrations",
      { headers: { authorization: "Bearer undefined" } },
      { ENVIRONMENT: "production", REGISTRATIONS: { getByName: () => store } },
    );

    expect(response.status).toBe(500);
  });
});

describe("GET /registrations", () => {
  it("lists every registration", async () => {
    store.add(guildId);

    const response = await request("/api/bot/registrations");

    expect(response.status).toBe(200);
    expect(ListRegistrationsResponse.parse(await response.json())).toEqual({
      registrations: [{ guildId, registeredAt: "2026-12-04T12:00:00.000Z" }],
    });
  });
});

describe("POST /registrations", () => {
  it("creates a registration", async () => {
    const response = await post({ guildId });

    expect(response.status).toBe(201);
    expect(AddRegistrationResponse.parse(await response.json())).toMatchObject({
      created: true,
      registration: { guildId },
    });
    expect(store.registrations.has(guildId)).toBe(true);
  });

  it("is idempotent", async () => {
    await post({ guildId });
    const response = await post({ guildId });

    expect(response.status).toBe(200);
    expect(AddRegistrationResponse.parse(await response.json())).toMatchObject({ created: false });
  });

  it("rejects a body that is not JSON", async () => {
    const response = await request("/api/bot/registrations", { method: "POST", body: "nope" });

    expect(response.status).toBe(400);
    expect(ApiError.parse(await response.json())).toEqual({
      error: "Request body must be valid JSON",
    });
    expect(store.registrations.size).toBe(0);
  });

  it.each([{}, { guildId: 123_456_789_012_345_680 }])(
    "rejects an invalid body %j",
    async (body) => {
      const response = await post(body);

      expect(response.status).toBe(400);
      expect(ApiError.safeParse(await response.json()).success).toBe(true);
      expect(store.registrations.size).toBe(0);
    },
  );
});

describe("DELETE /registrations/:guildId", () => {
  it("removes a registration", async () => {
    store.add(guildId);

    const response = await request(`/api/bot/registrations/${guildId}`, { method: "DELETE" });

    expect(response.status).toBe(200);
    expect(RemoveRegistrationResponse.parse(await response.json())).toEqual({ removed: true });
    expect(store.registrations.size).toBe(0);
  });

  it("reports when nothing was registered", async () => {
    const response = await request(`/api/bot/registrations/${guildId}`, { method: "DELETE" });

    expect(RemoveRegistrationResponse.parse(await response.json())).toEqual({ removed: false });
  });
});

const user: GuildUser = {
  userId: "223456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};
function postClaim(body: unknown, id = guildId) {
  return request(`/api/bot/guilds/${id}/claims`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const claim = { user, characterId: character.characterId, kakera: 345, at };

describe("POST /guilds/:guildId/claims", () => {
  it("stores the claimer and the claim in the guild", async () => {
    store.add(guildId);

    const response = await postClaim(claim);

    expect(response.status).toBe(200);
    expect(RecordClaimResponse.parse(await response.json())).toEqual({
      status: "claimed",
      character: owned(character, user.userId, 345),
    });
    expect(guilds.get(guildId)?.users.get(user.userId)).toEqual(user);
  });

  it("records nothing for a character the catalog does not have", async () => {
    store.add(guildId);

    const response = await postClaim({ user, characterId: "1", kakera: 345, at });

    expect(response.status).toBe(200);
    expect(RecordClaimResponse.parse(await response.json())).toEqual({
      status: "unknown-character",
    });
    expect(guilds.get(guildId)?.users.size).toBe(0);
  });

  it("rejects a guild that is not registered", async () => {
    const response = await postClaim(claim);

    expect(response.status).toBe(404);
    expect(ApiError.parse(await response.json())).toEqual({
      error: `Guild ${guildId} is not registered`,
    });
    expect(guilds.size).toBe(0);
  });

  it.each([
    {},
    { user },
    { user, characterId: "x", kakera: 345, at },
    { user, character, kakera: 345, at },
    { user, characterId: character.characterId, kakera: 345 },
    { user, characterId: character.characterId, at },
    { user, characterId: character.characterId, kakera: "345", at },
  ])("rejects an invalid body %j", async (body) => {
    store.add(guildId);

    const response = await postClaim(body);

    expect(response.status).toBe(400);
    expect(ApiError.safeParse(await response.json()).success).toBe(true);
    expect(guilds.size).toBe(0);
  });

  it("rejects a body that is not JSON", async () => {
    store.add(guildId);

    const response = await request(`/api/bot/guilds/${guildId}/claims`, {
      method: "POST",
      body: "nope",
    });

    expect(response.status).toBe(400);
  });
});

const partner: GuildUser = {
  userId: "323456789012345678",
  username: "partner",
  displayName: "Partner",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
};
function postTo(path: string, body: unknown, id = guildId) {
  return request(`/api/bot/guilds/${id}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function guildWithBothCollections() {
  store.add(guildId);
  await postClaim(claim);
  await postClaim({ user: partner, characterId: partnerCharacter.characterId, kakera: 87, at });
  return guildStub(guildId);
}

const owned = (stored: CatalogCharacter, ownerId: string, kakera: number) => ({
  characterId: stored.characterId,
  name: stored.name,
  uniqueName: stored.uniqueName,
  series: stored.series,
  imageUrl: stored.imageUrl,
  ownerId,
  claimedAt: "2026-12-05T12:00:00.000Z",
  kakera,
  kakeraUpdatedAt: "2026-12-05T11:00:00.000Z",
});

describe("POST /guilds/:guildId/divorces", () => {
  it("removes the character from the user's collection", async () => {
    const memory = await guildWithBothCollections();

    const response = await postTo("divorces", {
      userId: user.userId,
      characterName: character.uniqueName,
      at,
    });

    expect(response.status).toBe(200);
    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [],
      removed: [owned(character, user.userId, 345)],
      unknown: [],
    });
    expect(memory.claims.has(character.characterId)).toBe(false);
  });

  it("reports a character the user does not own", async () => {
    await guildWithBothCollections();

    const response = await postTo("divorces", {
      userId: user.userId,
      characterName: partnerCharacter.uniqueName,
      at,
    });

    expect(OwnershipChanges.parse(await response.json()).unknown).toEqual([
      partnerCharacter.uniqueName,
    ]);
  });
});

describe("POST /guilds/:guildId/gifts", () => {
  it("moves the characters to the recipient and saves them", async () => {
    const memory = await guildWithBothCollections();
    const recipient = { ...partner, userId: "423456789012345678", username: "recipient" };

    const response = await postTo("gifts", {
      recipient,
      characterNames: [character.uniqueName, "Unseen Character"],
      at,
    });

    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [owned(character, recipient.userId, 345)],
      removed: [],
      unknown: ["Unseen Character"],
    });
    expect(memory.users.get(recipient.userId)).toEqual(recipient);
  });

  it("rejects a gift of no characters", async () => {
    await guildWithBothCollections();

    const response = await postTo("gifts", { recipient: partner, characterNames: [], at });

    expect(response.status).toBe(400);
  });
});

describe("POST /guilds/:guildId/page-gifts", () => {
  it("moves the giver's pages to the recipient", async () => {
    const memory = await guildWithBothCollections();

    const response = await postTo("page-gifts", {
      giverId: user.userId,
      recipient: partner,
      pages: [1, 2],
      at,
    });

    expect(response.status).toBe(200);
    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [owned(character, partner.userId, 345)],
      removed: [],
      unknown: ["page 2"],
    });
    expect(memory.claims.get(character.characterId)?.ownerId).toBe(partner.userId);
  });

  it("rejects a gift of no pages", async () => {
    await guildWithBothCollections();

    const response = await postTo("page-gifts", {
      giverId: user.userId,
      recipient: partner,
      pages: [],
      at,
    });

    expect(response.status).toBe(400);
  });
});

describe("POST /guilds/:guildId/trades", () => {
  it("swaps the characters of both sides", async () => {
    const memory = await guildWithBothCollections();

    const response = await postTo("trades", {
      sides: [[character.uniqueName], ["Other Character (OS)"]],
      at,
    });

    expect(RecordTradeResponse.parse(await response.json())).toEqual({
      moved: [owned(character, partner.userId, 345), owned(partnerCharacter, user.userId, 87)],
      removed: [],
      unknown: [],
      completedTrades: 0,
    });
    expect(memory.claims.get(character.characterId)?.ownerId).toBe(partner.userId);
  });

  it("rejects a guild that is not registered", async () => {
    const response = await postTo("trades", { sides: [[character.uniqueName], []], at });

    expect(response.status).toBe(404);
    expect(guilds.size).toBe(0);
  });
});

describe("POST /guilds/:guildId/rolls", () => {
  const roll = { at, user, characterId: character.characterId, kakera: 345 };

  it("stores the batch in the guild", async () => {
    store.add(guildId);

    const response = await postTo("rolls", { rolls: [roll, { ...roll, user: null }] });

    expect(response.status).toBe(200);
    expect(RecordRollsResponse.parse(await response.json())).toEqual({ recorded: 2 });
    expect(guilds.get(guildId)?.rolls).toEqual([
      { ...roll, at: Date.parse(at) },
      { ...roll, at: Date.parse(at), user: null },
    ]);
  });

  it("rejects an empty batch", async () => {
    store.add(guildId);

    expect((await postTo("rolls", { rolls: [] })).status).toBe(400);
  });

  it("rejects a guild that is not registered", async () => {
    expect((await postTo("rolls", { rolls: [roll] })).status).toBe(404);
  });
});

function postPage(syncId: string, body: unknown) {
  return request(`/api/bot/syncs/${syncId}/pages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /syncs/:syncId/pages", () => {
  const page = {
    user: {
      userId: "123456789012345678",
      username: "someone",
      displayName: "Someone",
      avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
    },
    channelId: "200000000000000002",
    messageId: "300000000000000003",
    page: 1,
    pageCount: 2,
    characters: [
      { name: "Rem", kakera: 1234 },
      { name: "Emilia", kakera: null },
    ],
  };

  it("hands the page to the sync", async () => {
    const response = await postPage("listening", page);

    expect(response.status).toBe(200);
    expect(RecordHaremPageResponse.parse(await response.json())).toEqual({ accepted: true });
    expect(haremPages).toEqual([{ syncId: "listening", page }]);
  });

  it("tells the bot when the sync stopped listening", async () => {
    const response = await postPage("finished", page);

    expect(RecordHaremPageResponse.parse(await response.json())).toEqual({ accepted: false });
  });

  it("rejects a malformed page", async () => {
    const response = await postPage("listening", { ...page, page: 0 });

    expect(response.status).toBe(400);
    expect(haremPages).toEqual([]);
  });
});

describe("GET /syncs/socket", () => {
  it("expects a WebSocket upgrade", async () => {
    const response = await request("/api/bot/syncs/socket");

    expect(response.status).toBe(426);
  });
});
