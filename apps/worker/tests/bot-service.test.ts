import {
  AddRegistrationResponse,
  ApiError,
  ListRegistrationsResponse,
  RecordClaimResponse,
  RemoveRegistrationResponse,
} from "@mudae-watcher/service-contract";
import type { ClaimedCharacter, GuildUser, Registration } from "@mudae-watcher/service-contract";
import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { botService } from "../src/bot-service.ts";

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

class MemoryGuild {
  readonly users = new Map<string, GuildUser>();
  readonly characters = new Map<
    string,
    ClaimedCharacter & { ownerId: string; claimedAt: number }
  >();

  recordClaim(user: GuildUser, character: ClaimedCharacter) {
    this.users.set(user.userId, user);
    const owned = { ...character, ownerId: user.userId, claimedAt };
    this.characters.set(character.characterId, owned);
    return owned;
  }
}

const app = new Hono<{ Bindings: Env }>().route("/bot", botService);

let store: MemoryRegistrations;
let guilds: Map<string, MemoryGuild>;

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
      character: { ...character, ownerId: user.userId, claimedAt: "2026-12-05T12:00:00.000Z" },
    });
    expect(guilds.get(guildId)?.users.get(user.userId)).toEqual(user);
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
