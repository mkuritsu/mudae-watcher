import { ApiError, GetMeResponse, ListGuildsResponse } from "@mudae-watcher/api-contract";
import type { Registration } from "@mudae-watcher/service-contract";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { webService } from "../src/web-service.ts";

const origin = "https://watcher.example";
const clientId = "1234567890";
const clientSecret = "shh";
const accessToken = "discord-access-token";

const registered = "200000000000000002";
const unregistered = "300000000000000003";

const app = new Hono<{ Bindings: Env }>().route("/api", webService);

let registrations: Array<Registration>;
let discord: ReturnType<typeof vi.fn<(request: Request) => Response | Promise<Response>>>;

beforeEach(() => {
  registrations = [{ guildId: registered, registeredAt: "2026-12-04T12:00:00.000Z" }];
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
    REGISTRATIONS: { getByName: () => ({ list: () => registrations }) },
    ...overrides,
  };
}

function request(path: string, init: RequestInit = {}, environment = env()) {
  return app.request(new URL(path, origin), init, environment);
}

function withToken(token = accessToken): RequestInit {
  return { headers: { cookie: `discord_token=${token}` } };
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

function onDiscord(path: string, response: () => Response) {
  discord.mockImplementation((req) =>
    new URL(req.url).pathname === `/api/v10${path}`
      ? response()
      : Response.json({ message: "unexpected request" }, { status: 500 }),
  );
}

function tokenResponse(scope = "identify guilds") {
  return Response.json({
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: 604_800,
    refresh_token: "refresh",
    scope,
  });
}

function guild(id: string, name: string, icon: string | null = null) {
  return { id, name, icon, owner: false, permissions: "0", features: [] };
}

function callback(query: string, stateCookie: string | undefined) {
  return request(`/api/auth/callback?${query}`, {
    headers: stateCookie === undefined ? {} : { cookie: `oauth_state=${stateCookie}` },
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

  it("fails when the Discord application is not configured", async () => {
    const response = await request("/api/auth/login", {}, env({ DISCORD_CLIENT_SECRET: "" }));

    expect(response.status).toBe(500);
  });
});

describe("GET /api/auth/callback", () => {
  const state = "a".repeat(64);

  it("exchanges the code and stores the access token in a cookie", async () => {
    onDiscord("/oauth2/token", () => tokenResponse());

    const response = await callback(`code=the-code&state=${state}`, state);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard");

    const exchange = discord.mock.calls[0]?.[0];
    expect(exchange?.method).toBe("POST");
    expect(Object.fromEntries(new URLSearchParams(await exchange?.text()))).toEqual({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: `${origin}/api/auth/callback`,
    });

    const sent = cookies(response);
    expect(sent.get("discord_token")?.value).toBe(accessToken);
    expect(sent.get("discord_token")?.attributes).toEqual(
      expect.arrayContaining(["Path=/", "HttpOnly", "Secure", "SameSite=Lax"]),
    );
    const maxAge = Number(
      sent
        .get("discord_token")
        ?.attributes.find((attribute) => attribute.startsWith("Max-Age="))
        ?.slice("Max-Age=".length),
    );
    expect(maxAge).toBeGreaterThan(604_790);
    expect(maxAge).toBeLessThanOrEqual(604_800);
    expect(sent.get("oauth_state")?.attributes).toContain("Max-Age=0");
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
    expect(cookies(response).has("discord_token")).toBe(false);
    expect(discord).not.toHaveBeenCalled();
  });

  it("fails when Discord rejects the code", async () => {
    onDiscord("/oauth2/token", () => Response.json({ error: "invalid_grant" }, { status: 400 }));

    const response = await callback(`code=stale&state=${state}`, state);

    expect(response.headers.get("location")).toBe("/?loginError=failed");
    expect(cookies(response).has("discord_token")).toBe(false);
  });

  it("fails when the guilds scope was not granted", async () => {
    onDiscord("/oauth2/token", () => tokenResponse("identify"));

    const response = await callback(`code=the-code&state=${state}`, state);

    expect(response.headers.get("location")).toBe("/?loginError=failed");
    expect(cookies(response).has("discord_token")).toBe(false);
  });
});

describe("POST /api/auth/logout", () => {
  it("clears the token cookie", async () => {
    const response = await request("/api/auth/logout", {
      method: "POST",
      headers: { cookie: `discord_token=${accessToken}`, origin },
    });

    expect(response.status).toBe(204);
    expect(cookies(response).get("discord_token")?.attributes).toContain("Max-Age=0");
  });

  it("rejects cross-site form posts", async () => {
    const response = await request("/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: `discord_token=${accessToken}`,
        origin: "https://evil.example",
        "content-type": "application/x-www-form-urlencoded",
      },
    });

    expect(response.status).toBe(403);
  });
});

describe("GET /api/me", () => {
  const discordUser = {
    id: "80351110224678912",
    username: "nelly",
    global_name: "Nelly",
    discriminator: "0",
    avatar: "8342729096ea3675442027381ff50dfe",
  };

  it("requires a login", async () => {
    const response = await request("/api/me");

    expect(response.status).toBe(401);
    expect(ApiError.parse(await response.json())).toEqual({ error: "Not logged in" });
    expect(discord).not.toHaveBeenCalled();
  });

  it("returns the Discord user", async () => {
    onDiscord("/users/@me", () => Response.json(discordUser));

    const response = await request("/api/me", withToken());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(GetMeResponse.parse(await response.json())).toEqual({
      user: {
        id: discordUser.id,
        username: "nelly",
        displayName: "Nelly",
        avatarUrl: `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.webp?size=128`,
      },
    });
    expect(discord.mock.calls[0]?.[0].headers.get("authorization")).toBe(`Bearer ${accessToken}`);
  });

  it.each([
    ["a migrated username", "0", 5],
    ["a legacy discriminator", "1337", 2],
  ])("falls back to the default avatar for %s", async (_, discriminator, index) => {
    onDiscord("/users/@me", () =>
      Response.json({ ...discordUser, global_name: null, discriminator, avatar: null }),
    );

    const { user } = GetMeResponse.parse(await (await request("/api/me", withToken())).json());

    expect(user.displayName).toBe("nelly");
    expect(user.avatarUrl).toBe(`https://cdn.discordapp.com/embed/avatars/${index}.png`);
  });

  it("logs out when Discord rejects the token", async () => {
    onDiscord("/users/@me", () => Response.json({ message: "401: Unauthorized" }, { status: 401 }));

    const response = await request("/api/me", withToken());

    expect(response.status).toBe(401);
    expect(cookies(response).get("discord_token")?.attributes).toContain("Max-Age=0");
  });

  it("rejects a malformed token cookie without calling Discord", async () => {
    const response = await request("/api/me", withToken("bad%0D%0Atoken"));

    expect(response.status).toBe(401);
    expect(discord).not.toHaveBeenCalled();
  });
});

describe("GET /api/guilds", () => {
  it("lists the user's guilds, registered ones first, then by name", async () => {
    const otherRegistered = "100000000000000001";
    registrations.push({ guildId: otherRegistered, registeredAt: "2026-12-04T12:00:00.000Z" });
    onDiscord("/users/@me/guilds", () =>
      Response.json([
        guild("400000000000000004", "anime club"),
        guild(registered, "Zeta Harem", "a_animated"),
        guild(unregistered, "Book Club", "abc"),
        guild(otherRegistered, "alpha"),
      ]),
    );

    const response = await request("/api/guilds", withToken());

    expect(response.status).toBe(200);
    expect(ListGuildsResponse.parse(await response.json()).guilds).toEqual([
      { id: otherRegistered, name: "alpha", iconUrl: null, registered: true },
      {
        id: registered,
        name: "Zeta Harem",
        iconUrl: `https://cdn.discordapp.com/icons/${registered}/a_animated.webp?size=256`,
        registered: true,
      },
      { id: "400000000000000004", name: "anime club", iconUrl: null, registered: false },
      {
        id: unregistered,
        name: "Book Club",
        iconUrl: `https://cdn.discordapp.com/icons/${unregistered}/abc.webp?size=256`,
        registered: false,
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
    onDiscord("/users/@me/guilds", () =>
      Response.json({ message: "nope" }, { status: discordStatus }),
    );

    const response = await request("/api/guilds", withToken());

    expect(response.status).toBe(status);
    expect(ApiError.safeParse(await response.json()).success).toBe(true);
  });

  it("treats an unexpected Discord response as unavailable", async () => {
    onDiscord("/users/@me/guilds", () => Response.json({ guilds: [] }));

    const response = await request("/api/guilds", withToken());

    expect(response.status).toBe(502);
  });

  it("treats a network failure as unavailable", async () => {
    discord.mockImplementation(() => {
      throw new TypeError("fetch failed");
    });

    const response = await request("/api/guilds", withToken());

    expect(response.status).toBe(502);
  });
});

describe("GET /api/health", () => {
  it("responds", async () => {
    const response = await request("/api/health");

    expect(response.status).toBe(200);
  });
});
