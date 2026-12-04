import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { HttpError, getMe, isUnauthorized, listGuilds, logout } from "../src/api.ts";

const user = {
  id: "80351110224678912",
  username: "nelly",
  displayName: "Nelly",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

let respond: (path: string, init: RequestInit | undefined) => Response;
const calls: Array<{ path: string; method: string }> = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method ?? "GET" });
    return Promise.resolve(respond(path, init));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const signal = new AbortController().signal;

describe("getMe", () => {
  it("returns the logged-in user", async () => {
    respond = () => Response.json({ user });

    await expect(getMe(signal)).resolves.toEqual(user);
    expect(calls).toEqual([{ path: "/api/me", method: "GET" }]);
  });

  it("returns null for visitors", async () => {
    respond = () => Response.json({ error: "Not logged in" }, { status: 401 });

    await expect(getMe(signal)).resolves.toBeNull();
  });

  it("throws other errors with the API's message", async () => {
    respond = () => Response.json({ error: "Could not reach Discord" }, { status: 502 });

    const error: unknown = await getMe(signal).catch((error_: unknown) => error_);

    expect(HttpError.is(error) && error.status).toBe(502);
    expect(HttpError.is(error) && error.message).toBe("Could not reach Discord");
  });

  it("rejects a response that does not match the contract", async () => {
    respond = () => Response.json({ user: { id: "nope" } });

    await expect(getMe(signal)).rejects.toThrow();
  });
});

describe("listGuilds", () => {
  it("returns the guilds", async () => {
    const guilds = [{ id: "100000000000000001", name: "A", iconUrl: null, registered: true }];
    respond = () => Response.json({ guilds });

    await expect(listGuilds(signal)).resolves.toEqual(guilds);
  });

  it("flags an expired login", async () => {
    respond = () => new Response("nope", { status: 401, statusText: "Unauthorized" });

    const error: unknown = await listGuilds(signal).catch((error_: unknown) => error_);

    expect(isUnauthorized(error)).toBe(true);
    expect(HttpError.is(error) && error.message).toBe("Unauthorized");
  });
});

describe("logout", () => {
  it("posts to the logout endpoint", async () => {
    respond = () => new Response(null, { status: 204 });

    await logout();

    expect(calls).toEqual([{ path: "/api/auth/logout", method: "POST" }]);
  });
});
