import {
  AddMemberResponse,
  ApiError,
  BrowseCatalogResponse,
  GetCollectionResponse,
  GetMeResponse,
  ListAddableMembersResponse,
  ListGuildsResponse,
  ListMembersResponse,
  StartSyncResponse,
} from "@mudae-watcher/api-contract";
import type {
  BotAnswer,
  BotRequest,
  GuildUser,
  Registration,
} from "@mudae-watcher/service-contract";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sha256Hex } from "../../src/auth/crypto.ts";
import type { SessionTokens, StoredSession } from "../../src/auth/session.ts";
import { SESSION_TTL_MS } from "../../src/auth/session.ts";
import type { CachedGuild } from "../../src/auth/sessions.ts";
import type { CatalogCharacter } from "../../src/catalog/catalog.ts";
import type {
  GuildCatalogQuery,
  GuildUserWithStats,
  ListedCharacter,
  OwnedCharacter,
} from "../../src/guilds/guild.ts";
import { webService } from "../../src/routes/web.ts";
import type { SyncRecord } from "../../src/syncs/state.ts";
import { isRequesterSync, newSync } from "../../src/syncs/state.ts";

const origin = "https://watcher.example";
const clientId = "1234567890";
const clientSecret = "shh";
const accessToken = "discord-access-token";
const refreshToken = "discord-refresh-token";
const userId = "80351110224678912";
const sessionId = "5".repeat(64);

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;

const registered = "200000000000000002";
const unregistered = "300000000000000003";

const discordUser = {
  id: userId,
  username: "nelly",
  global_name: "Nelly",
  discriminator: "0",
  avatar: "8342729096ea3675442027381ff50dfe",
};

class MemorySessions {
  readonly sessions = new Map<string, StoredSession>();
  readonly memberships = new Map<string, { guilds: Array<CachedGuild>; checkedAt: number }>();

  guilds(idHash: string, checkedAfter: number) {
    const membership = this.memberships.get(idHash);
    return membership && membership.checkedAt > checkedAfter ? membership.guilds : undefined;
  }

  saveGuilds(idHash: string, guilds: Array<CachedGuild>) {
    this.memberships.set(idHash, { guilds: [...guilds], checkedAt: Date.now() });
  }

  create(idHash: string, session: StoredSession) {
    this.sessions.set(idHash, session);
  }

  get(idHash: string) {
    const session = this.sessions.get(idHash);
    return session && session.expiresAt > Date.now() ? session : undefined;
  }

  renew(idHash: string, previousRefreshToken: string, tokens: SessionTokens) {
    const session = this.sessions.get(idHash);
    if (session?.refreshToken !== previousRefreshToken) {
      return false;
    }
    this.sessions.set(idHash, { ...session, ...tokens });
    return true;
  }

  delete(idHash: string) {
    this.sessions.delete(idHash);
  }
}

class MemorySyncs {
  readonly records: Array<SyncRecord> = [];
  readonly questions: Array<BotRequest> = [];
  bot: ((request: BotRequest) => BotAnswer | null) | null = null;

  askBot(request: BotRequest) {
    this.questions.push(request);
    return this.bot ? this.bot(request) : null;
  }

  private active(guildId: string, userId: string, requesterId: string) {
    return this.records.find((record) => isRequesterSync(record, guildId, userId, requesterId));
  }

  startHarem(guildId: string, forUser: string, requesterId: string) {
    const existing = this.active(guildId, forUser, requesterId);
    if (existing) {
      return { ok: false, record: existing };
    }
    const record = newSync(
      { id: `sync-${this.records.length}`, guildId, userId: forUser, requesterId, user: null },
      Date.now(),
    );
    this.records.push(record);
    return { ok: true, record };
  }

  cancel(guildId: string, forUser: string, requesterId: string) {
    const index = this.records.findIndex((record) =>
      isRequesterSync(record, guildId, forUser, requesterId),
    );
    return index !== -1 && this.records.splice(index, 1).length > 0;
  }
}

const app = new Hono<{ Bindings: Env }>().route("/api", webService);

let registrations: Array<Registration>;
let characters: Array<OwnedCharacter>;
let users: Array<GuildUserWithStats>;
let listed: Array<ListedCharacter>;
let catalogQueries: Array<GuildCatalogQuery>;
let syncs: MemorySyncs;
let guildNames: Array<string>;
let sessions: MemorySessions;
let discord: ReturnType<typeof vi.fn<(request: Request) => Response | Promise<Response>>>;

beforeEach(() => {
  registrations = [{ guildId: registered, registeredAt: "2026-12-04T12:00:00.000Z" }];
  sessions = new MemorySessions();
  characters = [];
  users = [];
  listed = [];
  catalogQueries = [];
  syncs = new MemorySyncs();
  guildNames = [];
  discord = vi.fn<(request: Request) => Response | Promise<Response>>(() =>
    Response.json({ message: "unexpected request" }, { status: 500 }),
  );
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(discord(new Request(input, init))),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function env(overrides: Partial<Env> = {}) {
  return {
    ENVIRONMENT: "production",
    DISCORD_CLIENT_ID: clientId,
    DISCORD_CLIENT_SECRET: clientSecret,
    REGISTRATIONS: {
      getByName: () => ({
        list: () => registrations,
        has: (id: string) => registrations.some(({ guildId }) => guildId === id),
      }),
    },
    GUILDS: {
      getByName: (name: string) => {
        guildNames.push(name);
        return {
          listCollection: (ownerId: string) =>
            characters.filter((character) => character.ownerId === ownerId),
          browseCatalog: (query: GuildCatalogQuery) => {
            catalogQueries.push(query);
            return {
              characters: listed,
              total: listed.length,
              claimed: listed.filter(({ claim }) => claim !== null).length,
              genders: [{ gender: "female", total: listed.length, claimed: 1 }],
            };
          },
          listUsers: () => users,
          getUser: (id: string): GuildUser | undefined => users.find((user) => user.userId === id),
          addUser: (user: GuildUser): GuildUserWithStats => {
            const added = {
              ...user,
              characterCount:
                users.find(({ userId: id }) => id === user.userId)?.characterCount ?? 0,
            };
            users = [...users.filter(({ userId: id }) => id !== user.userId), added];
            return added;
          },
        };
      },
    },
    SESSIONS: { getByName: () => sessions },
    SYNCS: { getByName: () => syncs },
    ...overrides,
  };
}

function request(path: string, init: RequestInit = {}, environment = env()) {
  return app.request(new URL(path, origin), init, environment);
}

async function storeSession(overrides: Partial<StoredSession> = {}, id = sessionId) {
  const session: StoredSession = {
    userId,
    accessToken,
    refreshToken,
    accessExpiresAt: Date.now() + 7 * DAY_MS,
    expiresAt: Date.now() + SESSION_TTL_MS,
    ...overrides,
  };
  sessions.create(await sha256Hex(id), session);
  return session;
}

async function storedSession(id = sessionId) {
  return sessions.sessions.get(await sha256Hex(id));
}

function withSession(id = sessionId): RequestInit {
  return { headers: { cookie: `__Host-session=${id}` } };
}

function cookies(response: Response) {
  return new Map(
    response.headers.getSetCookie().map((cookie) => {
      const [pair = "", ...attributes] = cookie.split("; ");
      const [name = "", value = ""] = pair.split("=");
      return [name, { value, attributes }];
    }),
  );
}

function maxAge(attributes: Array<string> | undefined) {
  return Number(
    attributes?.find((attribute) => attribute.startsWith("Max-Age="))?.slice("Max-Age=".length),
  );
}

function onDiscord(routes: Record<string, () => Response>) {
  discord.mockImplementation((req) => {
    const route = routes[new URL(req.url).pathname.slice("/api/v10".length)];
    return route ? route() : Response.json({ message: "unexpected request" }, { status: 500 });
  });
}

function discordRequests(path: string) {
  return discord.mock.calls
    .map(([req]) => req)
    .filter((req) => new URL(req.url).pathname === `/api/v10${path}`);
}

async function formBody(req: Request | undefined) {
  return Object.fromEntries(new URLSearchParams(await req?.text()));
}

function tokenResponse(
  scope = "identify guilds",
  tokens = { access: accessToken, refresh: refreshToken },
) {
  return Response.json({
    access_token: tokens.access,
    token_type: "Bearer",
    expires_in: 604_800,
    refresh_token: tokens.refresh,
    scope,
  });
}

function invalidGrant() {
  return Response.json({ error: "invalid_grant" }, { status: 400 });
}

const MANAGE_GUILD = String(1 << 5);

function guild(id: string, name: string, icon: string | null = null, permissions = "0") {
  return { id, name, icon, owner: false, permissions, features: [] };
}

function callback(query: string, stateCookie: string | undefined, url = origin) {
  return app.request(
    new URL(`/api/auth/callback?${query}`, url),
    { headers: stateCookie === undefined ? {} : { cookie: `oauth_state=${stateCookie}` } },
    env(),
  );
}

function logout(cookie: string | undefined) {
  return request("/api/auth/logout", {
    method: "POST",
    headers: cookie === undefined ? { origin } : { cookie, origin },
  });
}

describe("GET /api/auth/login", () => {
  it("redirects to Discord with a state bound to a cookie", async () => {
    const response = await request("/api/auth/login");

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: clientId,
      response_type: "code",
      redirect_uri: `${origin}/api/auth/callback`,
      scope: "identify guilds",
    });

    const state = cookies(response).get("oauth_state");
    expect(state?.value).toBe(location.searchParams.get("state"));
    expect(state?.value).toMatch(/^[\da-f]{64}$/);
    expect(state?.attributes).toEqual(
      expect.arrayContaining([
        "Max-Age=600",
        "Path=/api/auth",
        "HttpOnly",
        "Secure",
        "SameSite=Lax",
      ]),
    );
  });

  it("uses a different state every time", async () => {
    const first = cookies(await request("/api/auth/login")).get("oauth_state");
    const second = cookies(await request("/api/auth/login")).get("oauth_state");

    expect(first?.value).not.toBe(second?.value);
  });

  it("does not mark cookies Secure over plain http (local development)", async () => {
    const response = await app.request("http://localhost:5173/api/auth/login", {}, env());

    expect(cookies(response).get("oauth_state")?.attributes).not.toContain("Secure");
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "http://localhost:5173/api/auth/callback",
    );
  });

  it("skips Discord while the session is still valid", async () => {
    await storeSession();

    const response = await request("/api/auth/login", withSession());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard");
    expect(cookies(response).has("oauth_state")).toBe(false);
    expect(discord).not.toHaveBeenCalled();
  });

  it("goes to Discord when the session cookie is stale", async () => {
    const response = await request("/api/auth/login", withSession());

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(cookies(response).has("oauth_state")).toBe(true);
  });

  it("goes to Discord when Discord no longer accepts the session", async () => {
    await storeSession({ accessExpiresAt: Date.now() + 60_000 });
    onDiscord({ "/oauth2/token": invalidGrant });

    const response = await request("/api/auth/login", withSession());

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(await storedSession()).toBeUndefined();
  });

  it("fails when the Discord application is not configured", async () => {
    const response = await request("/api/auth/login", {}, env({ DISCORD_CLIENT_SECRET: "" }));

    expect(response.status).toBe(500);
  });
});

describe("GET /api/auth/callback", () => {
  const state = "a".repeat(64);

  it("exchanges the code and starts a session that only the server knows the tokens of", async () => {
    onDiscord({
      "/oauth2/token": () => tokenResponse(),
      "/users/@me": () => Response.json(discordUser),
    });

    const response = await callback(`code=the-code&state=${state}`, state);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard");

    expect(await formBody(discordRequests("/oauth2/token")[0])).toEqual({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: `${origin}/api/auth/callback`,
    });
    expect(discordRequests("/users/@me")[0]?.headers.get("authorization")).toBe(
      `Bearer ${accessToken}`,
    );

    const sent = cookies(response);
    const session = sent.get("__Host-session");
    expect(session?.value).toMatch(/^[\da-f]{64}$/);
    expect(session?.attributes).toEqual(
      expect.arrayContaining(["Path=/", "HttpOnly", "Secure", "SameSite=Lax"]),
    );
    expect(maxAge(session?.attributes)).toBeGreaterThan(SESSION_TTL_SECONDS - 10);
    expect(maxAge(session?.attributes)).toBeLessThanOrEqual(SESSION_TTL_SECONDS);
    expect(response.headers.getSetCookie().join("\n")).not.toContain(accessToken);
    expect(sent.get("oauth_state")?.attributes).toContain("Max-Age=0");

    expect(sessions.sessions.has(session?.value ?? "")).toBe(false);
    expect(await storedSession(session?.value)).toMatchObject({
      userId,
      accessToken,
      refreshToken,
    });
  });

  it("uses an unprefixed, non-Secure session cookie over plain http (local development)", async () => {
    onDiscord({
      "/oauth2/token": () => tokenResponse(),
      "/users/@me": () => Response.json(discordUser),
    });

    const response = await callback(`code=the-code&state=${state}`, state, "http://localhost:5173");

    const session = cookies(response).get("session");
    expect(session?.value).toMatch(/^[\da-f]{64}$/);
    expect(session?.attributes).not.toContain("Secure");
  });

  it("reports a cancelled login", async () => {
    const response = await callback(`error=access_denied&state=${state}`, state);

    expect(response.headers.get("location")).toBe("/?loginError=cancelled");
    expect(discord).not.toHaveBeenCalled();
  });

  it.each([
    ["a mismatched state", `code=the-code&state=${"b".repeat(64)}`, state],
    ["a missing state cookie", `code=the-code&state=${state}`, undefined],
    ["a missing state", "code=the-code", state],
    ["a missing code", `state=${state}`, state],
  ])("rejects %s", async (_, query, stateCookie) => {
    const response = await callback(query, stateCookie);

    expect(response.headers.get("location")).toBe("/?loginError=failed");
    expect(cookies(response).has("__Host-session")).toBe(false);
    expect(discord).not.toHaveBeenCalled();
  });

  it.each([
    ["Discord rejects the code", { "/oauth2/token": invalidGrant }],
    ["the guilds scope was not granted", { "/oauth2/token": () => tokenResponse("identify") }],
    ["the user cannot be fetched", { "/oauth2/token": () => tokenResponse() }],
  ])("fails when %s", async (_, routes) => {
    onDiscord(routes);

    const response = await callback(`code=the-code&state=${state}`, state);

    expect(response.headers.get("location")).toBe("/?loginError=failed");
    expect(cookies(response).has("__Host-session")).toBe(false);
    expect(sessions.sessions.size).toBe(0);
  });
});

describe("POST /api/auth/logout", () => {
  it("ends the session and clears the cookie without revoking the Discord grant", async () => {
    await storeSession();

    const response = await logout(`__Host-session=${sessionId}`);

    expect(response.status).toBe(204);
    expect(cookies(response).get("__Host-session")?.attributes).toContain("Max-Age=0");
    expect(await storedSession()).toBeUndefined();
    expect(discord).not.toHaveBeenCalled();
  });

  it("succeeds without a session", async () => {
    const response = await logout(undefined);

    expect(response.status).toBe(204);
    expect(discord).not.toHaveBeenCalled();
  });

  it("rejects cross-site form posts", async () => {
    await storeSession();

    const response = await request("/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: `__Host-session=${sessionId}`,
        origin: "https://evil.example",
        "content-type": "application/x-www-form-urlencoded",
      },
    });

    expect(response.status).toBe(403);
    expect(await storedSession()).toBeDefined();
  });
});

describe("GET /api/me", () => {
  it("requires a login", async () => {
    const response = await request("/api/me");

    expect(response.status).toBe(401);
    expect(ApiError.parse(await response.json())).toEqual({ error: "Not logged in" });
    expect(discord).not.toHaveBeenCalled();
  });

  it("returns the Discord user of the session", async () => {
    await storeSession();
    onDiscord({ "/users/@me": () => Response.json(discordUser) });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(GetMeResponse.parse(await response.json())).toEqual({
      user: {
        id: userId,
        username: "nelly",
        displayName: "Nelly",
        avatarUrl: `https://cdn.discordapp.com/avatars/${userId}/${discordUser.avatar}.webp?size=128`,
      },
    });
    expect(discord.mock.calls[0]?.[0].headers.get("authorization")).toBe(`Bearer ${accessToken}`);
  });

  it.each([
    ["a migrated username", "0", 5],
    ["a legacy discriminator", "1337", 2],
  ])("falls back to the default avatar for %s", async (_, discriminator, index) => {
    await storeSession();
    onDiscord({
      "/users/@me": () =>
        Response.json({ ...discordUser, global_name: null, discriminator, avatar: null }),
    });

    const { user } = GetMeResponse.parse(await (await request("/api/me", withSession())).json());

    expect(user.displayName).toBe("nelly");
    expect(user.avatarUrl).toBe(`https://cdn.discordapp.com/embed/avatars/${index}.png`);
  });

  it.each([
    ["an unknown session", async () => {}],
    ["an expired session", () => storeSession({ expiresAt: Date.now() - 1 })],
  ])("rejects %s and clears its cookie", async (_, setup) => {
    await setup();

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(401);
    expect(cookies(response).get("__Host-session")?.attributes).toContain("Max-Age=0");
    expect(discord).not.toHaveBeenCalled();
  });

  it.each([
    ["a malformed session cookie", { cookie: "__Host-session=bad%0D%0Atoken" }],
    ["an unprefixed session cookie over https", { cookie: `session=${sessionId}` }],
  ])("rejects %s without calling Discord", async (_, headers) => {
    await storeSession();

    const response = await request("/api/me", { headers });

    expect(response.status).toBe(401);
    expect(discord).not.toHaveBeenCalled();
  });

  it("ends the session when Discord rejects the token", async () => {
    await storeSession();
    onDiscord({
      "/users/@me": () => Response.json({ message: "401: Unauthorized" }, { status: 401 }),
    });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(401);
    expect(cookies(response).get("__Host-session")?.attributes).toContain("Max-Age=0");
    expect(await storedSession()).toBeUndefined();
  });
});

describe("token refresh", () => {
  const renewed = { access: "renewed-access-token", refresh: "renewed-refresh-token" };

  it("leaves a token that is far from expiring alone", async () => {
    await storeSession({ accessExpiresAt: Date.now() + 2 * DAY_MS });
    onDiscord({ "/users/@me": () => Response.json(discordUser) });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(discordRequests("/oauth2/token")).toEqual([]);
  });

  it("refreshes a token about to expire and extends the session", async () => {
    await storeSession({
      accessExpiresAt: Date.now() + DAY_MS / 2,
      expiresAt: Date.now() + DAY_MS,
    });
    onDiscord({
      "/oauth2/token": () => tokenResponse(undefined, renewed),
      "/users/@me": () => Response.json(discordUser),
    });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(await formBody(discordRequests("/oauth2/token")[0])).toEqual({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    expect(discordRequests("/users/@me")[0]?.headers.get("authorization")).toBe(
      `Bearer ${renewed.access}`,
    );

    const stored = await storedSession();
    expect(stored).toMatchObject({ accessToken: renewed.access, refreshToken: renewed.refresh });
    expect(stored?.accessExpiresAt).toBeGreaterThan(Date.now() + 6 * DAY_MS);
    expect(stored?.expiresAt).toBeGreaterThan(Date.now() + SESSION_TTL_MS - 10_000);

    const session = cookies(response).get("__Host-session");
    expect(session?.value).toBe(sessionId);
    expect(maxAge(session?.attributes)).toBeGreaterThan(SESSION_TTL_SECONDS - 10);
  });

  it("refreshes an already expired token", async () => {
    await storeSession({ accessExpiresAt: Date.now() - DAY_MS });
    onDiscord({
      "/oauth2/token": () => tokenResponse(undefined, renewed),
      "/users/@me": () => Response.json(discordUser),
    });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(await storedSession()).toMatchObject({ accessToken: renewed.access });
  });

  it("ends the session when Discord rejects the refresh token", async () => {
    await storeSession({ accessExpiresAt: Date.now() + DAY_MS / 2 });
    onDiscord({ "/oauth2/token": invalidGrant });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(401);
    expect(cookies(response).get("__Host-session")?.attributes).toContain("Max-Age=0");
    expect(await storedSession()).toBeUndefined();
  });

  it("uses the tokens of a concurrent refresh that won the race", async () => {
    await storeSession({ accessExpiresAt: Date.now() + DAY_MS / 2 });
    onDiscord({ "/users/@me": () => Response.json(discordUser) });
    discord.mockImplementationOnce(async () => {
      const idHash = await sha256Hex(sessionId);
      sessions.renew(idHash, refreshToken, {
        accessToken: renewed.access,
        refreshToken: renewed.refresh,
        accessExpiresAt: Date.now() + 7 * DAY_MS,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      return invalidGrant();
    });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(discordRequests("/users/@me")[0]?.headers.get("authorization")).toBe(
      `Bearer ${renewed.access}`,
    );
    expect(await storedSession()).toMatchObject({ refreshToken: renewed.refresh });
  });

  it("keeps using a still valid token while Discord is unavailable", async () => {
    await storeSession({ accessExpiresAt: Date.now() + DAY_MS / 2 });
    onDiscord({
      "/oauth2/token": () => Response.json({ message: "nope" }, { status: 500 }),
      "/users/@me": () => Response.json(discordUser),
    });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await storedSession()).toMatchObject({ accessToken, refreshToken });
  });

  it("keeps the session but fails when an expired token cannot be refreshed", async () => {
    await storeSession({ accessExpiresAt: Date.now() - 1 });
    onDiscord({ "/oauth2/token": () => Response.json({ message: "slow down" }, { status: 429 }) });

    const response = await request("/api/me", withSession());

    expect(response.status).toBe(503);
    expect(await storedSession()).toBeDefined();
  });
});

describe("GET /api/guilds", () => {
  it("lists the user's guilds, registered ones first, then by name", async () => {
    await storeSession();
    const otherRegistered = "100000000000000001";
    registrations.push({ guildId: otherRegistered, registeredAt: "2026-12-04T12:00:00.000Z" });
    onDiscord({
      "/users/@me/guilds": () =>
        Response.json([
          guild("400000000000000004", "anime club"),
          guild(registered, "Zeta Harem", "a_animated", MANAGE_GUILD),
          guild(unregistered, "Book Club", "abc"),
          { ...guild(otherRegistered, "alpha"), owner: true },
        ]),
    });

    const response = await request("/api/guilds", withSession());

    expect(response.status).toBe(200);
    expect(ListGuildsResponse.parse(await response.json()).guilds).toEqual([
      { id: otherRegistered, name: "alpha", iconUrl: null, registered: true, canManage: true },
      {
        id: registered,
        name: "Zeta Harem",
        iconUrl: `https://cdn.discordapp.com/icons/${registered}/a_animated.webp?size=256`,
        registered: true,
        canManage: true,
      },
      {
        id: "400000000000000004",
        name: "anime club",
        iconUrl: null,
        registered: false,
        canManage: false,
      },
      {
        id: unregistered,
        name: "Book Club",
        iconUrl: `https://cdn.discordapp.com/icons/${unregistered}/abc.webp?size=256`,
        registered: false,
        canManage: false,
      },
    ]);
  });

  it("requires a login", async () => {
    const response = await request("/api/guilds");

    expect(response.status).toBe(401);
  });

  it.each([
    [401, 401],
    [429, 503],
    [500, 502],
  ])("maps a Discord %i to %i", async (discordStatus, status) => {
    await storeSession();
    onDiscord({
      "/users/@me/guilds": () => Response.json({ message: "nope" }, { status: discordStatus }),
    });

    const response = await request("/api/guilds", withSession());

    expect(response.status).toBe(status);
    expect(ApiError.safeParse(await response.json()).success).toBe(true);
  });

  it("treats an unexpected Discord response as unavailable", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json({ guilds: [] }) });

    const response = await request("/api/guilds", withSession());

    expect(response.status).toBe(502);
  });

  it("treats a network failure as unavailable", async () => {
    await storeSession();
    discord.mockImplementation(() => {
      throw new TypeError("fetch failed");
    });

    const response = await request("/api/guilds", withSession());

    expect(response.status).toBe(502);
  });
});

const otherId = "90000000000000009";
const collectionPath = (userIdInPath: string, guildId = registered) =>
  `/api/guilds/${guildId}/members/${userIdInPath}/collection`;

describe("GET /api/guilds/:guildId/members/:userId/collection", () => {
  const claimedAt = Date.parse("2026-12-05T12:00:00.000Z");

  it("lists the logged-in user's characters in the guild, without asking Discord", async () => {
    await storeSession();
    characters = [
      {
        characterId: "7097270",
        name: "Mine",
        uniqueName: "Mine {S}",
        series: "Series",
        gender: "female",
        ownerId: userId,
        claimedAt,
        imageUrl: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png",
        kakera: 345,
        kakeraUpdatedAt: claimedAt,
      },
      {
        characterId: "1",
        name: "Theirs",
        uniqueName: "Theirs",
        series: "Series",
        gender: "female",
        ownerId: "1",
        claimedAt,
        imageUrl: "https://mudae.net/uploads/1/a.png",
        kakera: null,
        kakeraUpdatedAt: null,
      },
    ];

    const response = await request(collectionPath(userId), withSession());

    expect(response.status).toBe(200);
    expect(GetCollectionResponse.parse(await response.json())).toEqual({
      characters: [
        {
          id: "7097270",
          name: "Mine",
          uniqueName: "Mine {S}",
          series: "Series",
          gender: "female",
          claimedAt: "2026-12-05T12:00:00.000Z",
          imageUrl: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png",
          kakera: 345,
          kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
        },
      ],
    });
    expect(guildNames).toEqual([registered]);
    expect(discord).not.toHaveBeenCalled();
  });

  it("lists another member's characters to a member of the guild", async () => {
    await storeSession();
    memberOf();
    characters = [
      {
        characterId: "1",
        name: "Theirs",
        uniqueName: "Theirs",
        series: "Series",
        gender: "female",
        ownerId: otherId,
        claimedAt,
        imageUrl: "https://mudae.net/uploads/1/a.png",
        kakera: null,
        kakeraUpdatedAt: null,
      },
    ];

    const response = await request(collectionPath(otherId), withSession());

    expect(response.status).toBe(200);
    expect(GetCollectionResponse.parse(await response.json()).characters).toMatchObject([
      { id: "1", name: "Theirs" },
    ]);
  });

  it("hides another member's characters from someone outside the guild", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(collectionPath(otherId), withSession());

    expect(response.status).toBe(404);
    expect(guildNames).toEqual([]);
  });

  it("answers 404 for a guild that is not registered, without touching its storage", async () => {
    await storeSession();

    const response = await request(collectionPath(userId, unregistered), withSession());

    expect(response.status).toBe(404);
    expect(ApiError.parse(await response.json())).toEqual({ error: "Server not found" });
    expect(guildNames).toEqual([]);
  });

  it("requires a login", async () => {
    const response = await request(collectionPath(userId));

    expect(response.status).toBe(401);
  });
});

function memberOf(permissions = "0") {
  onDiscord({
    "/users/@me/guilds": () => Response.json([guild(registered, "Zeta Harem", null, permissions)]),
    "/users/@me": () => Response.json(discordUser),
  });
}

const sessionCookie = `__Host-session=${sessionId}`;

function sameSite(method: string): RequestInit {
  return { method, headers: { cookie: sessionCookie, origin } };
}

const syncsPath = (userIdInPath: string, guildId = registered) =>
  `/api/guilds/${guildId}/members/${userIdInPath}/syncs`;

const otherUser: GuildUserWithStats = {
  userId: otherId,
  username: "rem",
  displayName: "Rem",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
  characterCount: 3,
};

describe("GET /api/guilds/:guildId/catalog", () => {
  const path = `/api/guilds/${registered}/catalog`;
  const rem: CatalogCharacter = {
    characterId: "4190198",
    name: "Rem",
    uniqueName: "Rem",
    series: "Re:Zero",
    gender: "female",
    imageUrl: "https://mudae.net/uploads/4190198/a.png",
  };

  it("lists a page of characters, claimed in the guild or not", async () => {
    await storeSession();
    memberOf();
    const kakeraUpdatedAt = "2026-12-05T12:00:00.000Z";
    listed = [
      {
        ...rem,
        claim: { owner: otherUser, kakera: 900, kakeraUpdatedAt: Date.parse(kakeraUpdatedAt) },
      },
      { ...rem, characterId: "2", claim: null },
    ];

    const response = await request(
      `${path}?search=+rem+&sort=series&order=desc&page=2&pageSize=84&claimed=yes&series=Re%3AZero&series=A%26B&hideGender=male&hideGender=other`,
      withSession(),
    );

    expect(response.status).toBe(200);
    expect(BrowseCatalogResponse.parse(await response.json())).toMatchObject({
      characters: [
        {
          id: "4190198",
          owner: { id: otherId, displayName: "Rem", avatarUrl: otherUser.avatarUrl },
          kakera: 900,
          kakeraUpdatedAt,
        },
        { id: "2", owner: null, kakera: null, kakeraUpdatedAt: null },
      ],
      total: 2,
      claimed: 1,
      genders: [{ gender: "female", total: 2, claimed: 1 }],
    });
    expect(catalogQueries).toEqual([
      {
        search: "rem",
        sort: "series",
        order: "desc",
        page: 2,
        pageSize: 84,
        series: ["Re:Zero", "A&B"],
        hideGender: ["male", "other"],
        claimed: "yes",
      },
    ]);
  });

  it("leaves out the characters of whoever is logged in", async () => {
    await storeSession();
    memberOf();

    await request(`${path}?mine=hide`, withSession());

    expect(catalogQueries).toMatchObject([{ hiddenOwnerId: userId }]);
  });

  it("lists the first page of everything by default", async () => {
    await storeSession();
    memberOf();

    await request(path, withSession());

    expect(catalogQueries).toEqual([
      { search: "", order: "asc", page: 1, pageSize: 60, series: [], hideGender: [] },
    ]);
  });

  it.each([
    "page=0",
    "page=x",
    "pageSize=101",
    "sort=claimed",
    "claimed=maybe",
    "hideGender=unknown",
    "mine=maybe",
    `search=${"a".repeat(101)}`,
  ])("refuses %s", async (search) => {
    await storeSession();
    memberOf();

    const response = await request(`${path}?${search}`, withSession());

    expect(response.status).toBe(400);
    expect(catalogQueries).toEqual([]);
  });

  it("is hidden from someone outside the guild", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(path, withSession());

    expect(response.status).toBe(404);
    expect(catalogQueries).toEqual([]);
  });

  it("requires a login, and so does its list of series", async () => {
    expect((await request(path)).status).toBe(401);
    expect((await request("/api/catalog/series")).status).toBe(401);
  });
});

describe("GET /api/guilds/:guildId/members", () => {
  it("lists the members the bot has seen play", async () => {
    await storeSession();
    memberOf();
    users = [otherUser];

    const response = await request(`/api/guilds/${registered}/members`, withSession());

    expect(response.status).toBe(200);
    expect(ListMembersResponse.parse(await response.json())).toEqual({
      members: [
        {
          id: otherId,
          username: "rem",
          displayName: "Rem",
          avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
          characterCount: 3,
        },
      ],
    });
  });

  it("asks Discord about the user's guilds once every few minutes", async () => {
    await storeSession();
    memberOf();

    await request(`/api/guilds/${registered}/members`, withSession());
    await request(collectionPath(otherId), withSession());
    expect(discordRequests("/users/@me/guilds")).toHaveLength(1);

    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] });
    try {
      await request(`/api/guilds/${registered}/members`, withSession());
    } finally {
      vi.useRealTimers();
    }
    expect(discordRequests("/users/@me/guilds")).toHaveLength(2);
  });

  it("reuses the guilds the dashboard just listed", async () => {
    await storeSession();
    memberOf();

    await request("/api/guilds", withSession());
    const response = await request(`/api/guilds/${registered}/members`, withSession());

    expect(response.status).toBe(200);
    expect(discordRequests("/users/@me/guilds")).toHaveLength(1);
  });

  it("answers 404 when the user is not in the guild", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(`/api/guilds/${registered}/members`, withSession());

    expect(response.status).toBe(404);
  });
});

const newcomerId = "70000000000000007";

function serverUser(id: string, displayName: string): GuildUser {
  return {
    userId: id,
    username: displayName.toLowerCase(),
    displayName,
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/2.png",
  };
}

function managerOf() {
  onDiscord({
    "/users/@me/guilds": () => Response.json([guild(registered, "Zeta Harem", null, MANAGE_GUILD)]),
  });
}

describe("GET /api/guilds/:guildId/addable-members", () => {
  const path = `/api/guilds/${registered}/addable-members`;

  it("lists the server's members, as the bot sees them, that it has not seen play", async () => {
    await storeSession();
    managerOf();
    users = [otherUser];
    syncs.bot = () => ({
      kind: "members",
      members: [
        serverUser(otherId, "Rem"),
        serverUser(newcomerId, "Zed"),
        serverUser("60000000000000006", "alma"),
      ],
    });

    const response = await request(path, withSession());

    expect(response.status).toBe(200);
    expect(ListAddableMembersResponse.parse(await response.json()).members).toEqual([
      {
        id: "60000000000000006",
        username: "alma",
        displayName: "alma",
        avatarUrl: "https://cdn.discordapp.com/embed/avatars/2.png",
      },
      {
        id: newcomerId,
        username: "zed",
        displayName: "Zed",
        avatarUrl: "https://cdn.discordapp.com/embed/avatars/2.png",
      },
    ]);
    expect(syncs.questions).toEqual([{ kind: "list-members", guildId: registered }]);
  });

  it("answers 503 while the bot is not connected", async () => {
    await storeSession();
    managerOf();

    const response = await request(path, withSession());

    expect(response.status).toBe(503);
    expect(ApiError.safeParse(await response.json()).success).toBe(true);
  });

  it("answers 502 when the bot could not ask Discord", async () => {
    await storeSession();
    managerOf();
    syncs.bot = () => ({ kind: "failed" });

    const response = await request(path, withSession());

    expect(response.status).toBe(502);
  });

  it("is only for the server's admins", async () => {
    await storeSession();
    memberOf();

    const response = await request(path, withSession());

    expect(response.status).toBe(403);
    expect(ApiError.parse(await response.json())).toEqual({ error: "Only admins can add members" });
    expect(syncs.questions).toEqual([]);
  });

  it("answers 404 to someone outside the server", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(path, withSession());

    expect(response.status).toBe(404);
  });
});

describe("POST /api/guilds/:guildId/members", () => {
  const path = `/api/guilds/${registered}/members`;

  function add(body: unknown) {
    return request(path, {
      method: "POST",
      headers: { cookie: sessionCookie, origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("adds a member of the server, as the bot sees them", async () => {
    await storeSession();
    managerOf();
    syncs.bot = () => ({ kind: "member", member: serverUser(newcomerId, "Zed") });

    const response = await add({ userId: newcomerId });

    expect(response.status).toBe(201);
    expect(AddMemberResponse.parse(await response.json()).member).toMatchObject({
      id: newcomerId,
      username: "zed",
      displayName: "Zed",
      characterCount: 0,
    });
    expect(syncs.questions).toEqual([
      { kind: "get-member", guildId: registered, userId: newcomerId },
    ]);
    expect(users.map(({ userId: id }) => id)).toEqual([newcomerId]);
  });

  it("answers 404 for someone who is not in the server", async () => {
    await storeSession();
    managerOf();
    syncs.bot = () => ({ kind: "member", member: null });

    const response = await add({ userId: newcomerId });

    expect(response.status).toBe(404);
    expect(users).toEqual([]);
  });

  it("answers 503 while the bot is not connected", async () => {
    await storeSession();
    managerOf();

    const response = await add({ userId: newcomerId });

    expect(response.status).toBe(503);
    expect(users).toEqual([]);
  });

  it("rejects a body without a user ID", async () => {
    await storeSession();
    managerOf();

    const response = await add({ userId: "nelly" });

    expect(response.status).toBe(400);
    expect(syncs.questions).toEqual([]);
  });

  it("is only for the server's admins", async () => {
    await storeSession();
    memberOf();

    const response = await add({ userId: newcomerId });

    expect(response.status).toBe(403);
    expect(users).toEqual([]);
  });
});

describe("POST /api/guilds/:guildId/members/:userId/syncs", () => {
  it("starts listening for the user's $mmkm", async () => {
    await storeSession();
    memberOf();

    const response = await request(syncsPath(userId), sameSite("POST"));

    expect(response.status).toBe(201);
    expect(StartSyncResponse.parse(await response.json()).sync).toMatchObject({
      status: "waiting",
      userId,
      requesterId: userId,
    });
  });

  it("starts listening for the user's $mmkm of another member's harem", async () => {
    await storeSession();
    memberOf();
    users = [otherUser];

    const response = await request(syncsPath(otherId), sameSite("POST"));

    expect(response.status).toBe(201);
    expect(StartSyncResponse.parse(await response.json()).sync).toMatchObject({
      status: "waiting",
      userId: otherId,
      requesterId: userId,
    });
  });

  it("answers 404 for someone the bot never saw play", async () => {
    await storeSession();
    memberOf();

    const response = await request(syncsPath(otherId), sameSite("POST"));

    expect(response.status).toBe(404);
    expect(ApiError.parse(await response.json())).toEqual({ error: "Member not found" });
    expect(syncs.records).toEqual([]);
  });

  it("answers 409 while a sync is running", async () => {
    await storeSession();
    memberOf();
    const init = sameSite("POST");
    await request(syncsPath(userId), init);

    const response = await request(syncsPath(userId), init);

    expect(response.status).toBe(409);
    expect(syncs.records).toHaveLength(1);
  });

  it("starts the user's sync while another member syncs the same collection", async () => {
    await storeSession();
    memberOf();
    users = [otherUser];
    syncs.startHarem(registered, otherId, otherId);

    const response = await request(syncsPath(otherId), sameSite("POST"));

    expect(response.status).toBe(201);
    expect(syncs.records.map(({ requesterId }) => requesterId)).toEqual([otherId, userId]);
  });

  it("answers 404 when the user is not in the guild", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(syncsPath(userId), sameSite("POST"));

    expect(response.status).toBe(404);
    expect(syncs.records).toEqual([]);
  });

  it("answers 404 for a guild that is not registered", async () => {
    await storeSession();
    onDiscord({
      "/users/@me/guilds": () => Response.json([guild(unregistered, "Book Club")]),
    });

    const response = await request(syncsPath(userId, unregistered), sameSite("POST"));

    expect(response.status).toBe(404);
  });
});

describe("DELETE /api/guilds/:guildId/members/:userId/syncs/current", () => {
  it("cancels the user's sync", async () => {
    await storeSession();
    syncs.startHarem(registered, userId, userId);

    const response = await request(`${syncsPath(userId)}/current`, sameSite("DELETE"));

    expect(response.status).toBe(204);
    expect(syncs.records).toEqual([]);
  });

  it("cancels the sync the user started of another member's collection", async () => {
    await storeSession();
    syncs.startHarem(registered, otherId, userId);

    const response = await request(`${syncsPath(otherId)}/current`, sameSite("DELETE"));

    expect(response.status).toBe(204);
    expect(syncs.records).toEqual([]);
  });

  it("leaves alone a sync someone else started of the user's collection", async () => {
    await storeSession();
    syncs.startHarem(registered, userId, otherId);

    const response = await request(`${syncsPath(userId)}/current`, sameSite("DELETE"));

    expect(response.status).toBe(404);
    expect(syncs.records).toHaveLength(1);
  });

  it("leaves alone a sync someone else started of someone else's collection", async () => {
    await storeSession();
    syncs.startHarem(registered, otherId, "70000000000000007");

    const response = await request(`${syncsPath(otherId)}/current`, sameSite("DELETE"));

    expect(response.status).toBe(404);
    expect(syncs.records).toHaveLength(1);
  });

  it("answers 404 without a sync", async () => {
    await storeSession();

    const response = await request(`${syncsPath(userId)}/current`, sameSite("DELETE"));

    expect(response.status).toBe(404);
  });
});

describe("GET /api/guilds/:guildId/members/:userId/syncs/socket", () => {
  it("expects a WebSocket upgrade", async () => {
    await storeSession();

    const response = await request(`${syncsPath(userId)}/socket`, withSession());

    expect(response.status).toBe(426);
  });

  it("refuses another site's page", async () => {
    await storeSession();

    const response = await request(`${syncsPath(userId)}/socket`, {
      headers: { cookie: sessionCookie, upgrade: "websocket", origin: "https://evil.example" },
    });

    expect(response.status).toBe(403);
  });

  it("hides another member's syncs from someone outside the guild", async () => {
    await storeSession();
    onDiscord({ "/users/@me/guilds": () => Response.json([]) });

    const response = await request(`${syncsPath(otherId)}/socket`, {
      headers: { cookie: sessionCookie, upgrade: "websocket", origin },
    });

    expect(response.status).toBe(404);
  });

  it("requires a login", async () => {
    const response = await request(`${syncsPath(userId)}/socket`, {
      headers: { upgrade: "websocket", origin },
    });

    expect(response.status).toBe(401);
  });
});

describe("GET /api/health", () => {
  it("responds", async () => {
    const response = await request("/api/health");

    expect(response.status).toBe(200);
  });
});
