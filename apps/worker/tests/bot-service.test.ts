import {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  OwnershipChanges,
  RecordClaimResponse,
  RecordHaremPageResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import type {
  ClaimedCharacter,
  GuildUser,
  RecordHaremPageRequest,
  Registration,
} from "@mudae-watcher/service-contract";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { botService } from "../src/bot-service.ts";
import { fetchCharacterImage } from "../src/character-image.ts";
import type { OwnershipPlan } from "../src/ownership.ts";
import { planDivorce, planGift, planTrade } from "../src/ownership.ts";

vi.mock(import("../src/character-image.ts"), async (importOriginal) => ({
  ...(await importOriginal()),
  fetchCharacterImage: vi.fn(),
}));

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

type StoredCharacter = ClaimedCharacter & {
  ownerId: string;
  claimedAt: number;
  imageUrl: string | null;
};

class MemoryGuild {
  readonly users = new Map<string, GuildUser>();
  readonly characters = new Map<string, StoredCharacter>();

  private readonly findByName = (name: string) =>
    [...this.characters.values()].filter((character) => character.name === name);

  private apply(plan: OwnershipPlan<StoredCharacter>) {
    const moved = plan.moves.map(({ character, ownerId }) => {
      const updated = { ...character, ownerId, claimedAt };
      this.characters.set(character.characterId, updated);
      return updated;
    });
    for (const character of plan.removals) {
      this.characters.delete(character.characterId);
    }
    return { moved, removed: plan.removals, unknown: plan.unknown };
  }

  recordDivorce(userId: string, characterName: string) {
    return this.apply(planDivorce(userId, characterName, this.findByName));
  }

  recordGift(recipient: GuildUser, characterNames: ReadonlyArray<string>) {
    this.users.set(recipient.userId, recipient);
    return this.apply(planGift(recipient.userId, characterNames, this.findByName));
  }

  recordTrade(sides: readonly [ReadonlyArray<string>, ReadonlyArray<string>]) {
    return this.apply(planTrade(sides, this.findByName));
  }

  recordClaim(user: GuildUser, character: ClaimedCharacter) {
    this.users.set(user.userId, user);
    const imageUrl = this.characters.get(character.characterId)?.imageUrl ?? null;
    const owned = { ...character, ownerId: user.userId, claimedAt, imageUrl };
    this.characters.set(character.characterId, owned);
    return owned;
  }

  setCharacterImage(characterId: string, imageUrl: string) {
    const character = this.characters.get(characterId);
    if (!character) {
      return false;
    }
    this.characters.set(characterId, { ...character, imageUrl });
    return true;
  }
}

const app = new Hono<{ Bindings: Env }>().route("/bot", botService);

const browser = { fetch };

let store: MemoryRegistrations;
let guilds: Map<string, MemoryGuild>;
let background: Array<Promise<unknown>>;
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
  background = [];
  haremPages = [];
  vi.mocked(fetchCharacterImage).mockReset();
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
      BROWSER: browser,
    },
    {
      waitUntil: (promise) => background.push(promise),
      passThroughOnException: () => {},
      props: {},
    },
  );
}

function post(body: unknown) {
  return request("/bot/registrations", {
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
    const response = await request("/bot/registrations", {}, authorization);

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(ApiError.parse(await response.json())).toEqual({ error: "Unauthorized" });
  });

  it("still responds 401 when the app has its own error handler", async () => {
    const withErrorHandler = new Hono<{ Bindings: Env }>()
      .route("/bot", botService)
      .onError((_, c) => c.json({ error: "Internal server error" } satisfies ApiError, 500));

    const response = await withErrorHandler.request(
      "/bot/registrations",
      {},
      { ENVIRONMENT: "production", API_TOKEN: token, REGISTRATIONS: { getByName: () => store } },
    );

    expect(response.status).toBe(401);
  });
});

describe("local environment", () => {
  it('accepts "undefined" as the token', async () => {
    const response = await request("/bot/registrations", {}, "Bearer undefined", "local");

    expect(response.status).toBe(200);
  });

  it("rejects the API_TOKEN", async () => {
    const response = await request("/bot/registrations", {}, `Bearer ${token}`, "local");

    expect(response.status).toBe(401);
  });
});

describe("deployed environment without API_TOKEN", () => {
  it('fails instead of accepting "undefined"', async () => {
    const response = await app.request(
      "/bot/registrations",
      { headers: { authorization: "Bearer undefined" } },
      { ENVIRONMENT: "production", REGISTRATIONS: { getByName: () => store } },
    );

    expect(response.status).toBe(500);
  });
});

describe("GET /registrations", () => {
  it("lists every registration", async () => {
    store.add(guildId);

    const response = await request("/bot/registrations");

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
    const response = await request("/bot/registrations", { method: "POST", body: "nope" });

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

    const response = await request(`/bot/registrations/${guildId}`, { method: "DELETE" });

    expect(response.status).toBe(200);
    expect(RemoveRegistrationResponse.parse(await response.json())).toEqual({ removed: true });
    expect(store.registrations.size).toBe(0);
  });

  it("reports when nothing was registered", async () => {
    const response = await request(`/bot/registrations/${guildId}`, { method: "DELETE" });

    expect(RemoveRegistrationResponse.parse(await response.json())).toEqual({ removed: false });
  });
});

const user: GuildUser = {
  userId: "223456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};
const character: ClaimedCharacter = {
  characterId: "7097270",
  name: "Some Character",
  series: "Some Series",
};

const imageUrl = "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png";

function postClaim(body: unknown, id = guildId) {
  return request(`/bot/guilds/${id}/claims`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /guilds/:guildId/claims", () => {
  it("stores the claimer and the character in the guild", async () => {
    store.add(guildId);

    const response = await postClaim({ user, character });

    expect(response.status).toBe(200);
    expect(RecordClaimResponse.parse(await response.json())).toEqual({
      character: {
        ...character,
        ownerId: user.userId,
        claimedAt: "2026-12-05T12:00:00.000Z",
        imageUrl: null,
      },
    });
    expect(guilds.get(guildId)?.users.get(user.userId)).toEqual(user);
  });

  it("stores the character's image from mudae.net after answering", async () => {
    store.add(guildId);
    vi.mocked(fetchCharacterImage).mockResolvedValue(imageUrl);

    await postClaim({ user, character });
    await Promise.all(background);

    expect(fetchCharacterImage).toHaveBeenCalledWith(browser, character.characterId);
    expect(guilds.get(guildId)?.characters.get(character.characterId)?.imageUrl).toBe(imageUrl);
  });

  it("does not fetch an image the character already has", async () => {
    store.add(guildId);
    vi.mocked(fetchCharacterImage).mockResolvedValue(imageUrl);
    await postClaim({ user, character });
    await Promise.all(background);

    const response = await postClaim({ user, character });

    expect(RecordClaimResponse.parse(await response.json()).character.imageUrl).toBe(imageUrl);
    expect(fetchCharacterImage).toHaveBeenCalledTimes(1);
  });

  it("still records the claim when the image cannot be fetched", async () => {
    store.add(guildId);
    vi.mocked(fetchCharacterImage).mockRejectedValue(new Error("blocked"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await postClaim({ user, character });
    await Promise.all(background);

    expect(response.status).toBe(200);
    expect(guilds.get(guildId)?.characters.get(character.characterId)?.imageUrl).toBe(null);
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("rejects a guild that is not registered", async () => {
    const response = await postClaim({ user, character });

    expect(response.status).toBe(404);
    expect(ApiError.parse(await response.json())).toEqual({
      error: `Guild ${guildId} is not registered`,
    });
    expect(guilds.size).toBe(0);
  });

  it.each([{}, { user }, { user, character: { ...character, series: "" } }])(
    "rejects an invalid body %j",
    async (body) => {
      store.add(guildId);

      const response = await postClaim(body);

      expect(response.status).toBe(400);
      expect(ApiError.safeParse(await response.json()).success).toBe(true);
      expect(guilds.size).toBe(0);
    },
  );

  it("rejects a body that is not JSON", async () => {
    store.add(guildId);

    const response = await request(`/bot/guilds/${guildId}/claims`, {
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
const partnerCharacter: ClaimedCharacter = {
  characterId: "7097271",
  name: "Other Character",
  series: "Other Series",
};

function postTo(path: string, body: unknown, id = guildId) {
  return request(`/bot/guilds/${id}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function guildWithBothCollections() {
  store.add(guildId);
  vi.mocked(fetchCharacterImage).mockResolvedValue(imageUrl);
  await postClaim({ user, character });
  await postClaim({ user: partner, character: partnerCharacter });
  await Promise.all(background);
  return guildStub(guildId);
}

const owned = (stored: ClaimedCharacter, ownerId: string) => ({
  ...stored,
  ownerId,
  claimedAt: "2026-12-05T12:00:00.000Z",
  imageUrl,
});

describe("POST /guilds/:guildId/divorces", () => {
  it("removes the character from the user's collection", async () => {
    const memory = await guildWithBothCollections();

    const response = await postTo("divorces", {
      userId: user.userId,
      characterName: character.name,
    });

    expect(response.status).toBe(200);
    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [],
      removed: [owned(character, user.userId)],
      unknown: [],
    });
    expect(memory.characters.has(character.characterId)).toBe(false);
  });

  it("reports a character the user does not own", async () => {
    await guildWithBothCollections();

    const response = await postTo("divorces", {
      userId: user.userId,
      characterName: partnerCharacter.name,
    });

    expect(OwnershipChanges.parse(await response.json()).unknown).toEqual([partnerCharacter.name]);
  });
});

describe("POST /guilds/:guildId/gifts", () => {
  it("moves the characters to the recipient and saves them", async () => {
    const memory = await guildWithBothCollections();
    const recipient = { ...partner, userId: "423456789012345678", username: "recipient" };

    const response = await postTo("gifts", {
      recipient,
      characterNames: [character.name, "Unseen Character"],
    });

    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [owned(character, recipient.userId)],
      removed: [],
      unknown: ["Unseen Character"],
    });
    expect(memory.users.get(recipient.userId)).toEqual(recipient);
  });

  it("rejects a gift of no characters", async () => {
    await guildWithBothCollections();

    const response = await postTo("gifts", { recipient: partner, characterNames: [] });

    expect(response.status).toBe(400);
  });
});

describe("POST /guilds/:guildId/trades", () => {
  it("swaps the characters of both sides", async () => {
    const memory = await guildWithBothCollections();

    const response = await postTo("trades", {
      sides: [[character.name], [partnerCharacter.name]],
    });

    expect(OwnershipChanges.parse(await response.json())).toEqual({
      moved: [owned(character, partner.userId), owned(partnerCharacter, user.userId)],
      removed: [],
      unknown: [],
    });
    expect(memory.characters.get(character.characterId)?.ownerId).toBe(partner.userId);
  });

  it("rejects a guild that is not registered", async () => {
    const response = await postTo("trades", { sides: [[character.name], []] });

    expect(response.status).toBe(404);
    expect(guilds.size).toBe(0);
  });
});

function postPage(syncId: string, body: unknown) {
  return request(`/bot/syncs/${syncId}/pages`, {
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
    names: ["Rem", "Emilia"],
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
    const response = await request("/bot/syncs/socket");

    expect(response.status).toBe(426);
  });
});
