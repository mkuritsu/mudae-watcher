import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  HttpError,
  getMe,
  isUnauthorized,
  listGuilds,
  logout,
  parseSyncEvent,
  syncSocketUrl,
} from "../src/api.ts";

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
    const guilds = [
      { id: "100000000000000001", name: "A", iconUrl: null, registered: true, canManage: false },
    ];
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

describe("syncSocketUrl", () => {
  it("opens the member's socket on the page's own host", () => {
    expect(syncSocketUrl("1", "2", "https://watcher.example/servers/1")).toBe(
      "wss://watcher.example/api/guilds/1/members/2/syncs/socket",
    );
    expect(syncSocketUrl("1", "2", "http://localhost:5173/servers/1")).toBe(
      "ws://localhost:5173/api/guilds/1/members/2/syncs/socket",
    );
  });
});

describe("parseSyncEvent", () => {
  it("reads the worker's updates", () => {
    expect(parseSyncEvent(JSON.stringify({ type: "syncs", syncs: [] }))).toEqual({
      type: "syncs",
      syncs: [],
    });
  });

  it("reads the characters a sync added", () => {
    const characters = [
      {
        id: "1",
        name: "Rem",
        uniqueName: "Rem",
        series: "Re:Zero",
        gender: "female",
        claimedAt: "2026-12-06T12:00:00.000Z",
        imageUrl: null,
        kakera: 1234,
        kakeraUpdatedAt: "2026-12-06T12:00:00.000Z",
      },
    ];

    expect(
      parseSyncEvent(JSON.stringify({ type: "characters", syncId: "sync-1", characters })),
    ).toEqual({ type: "characters", syncId: "sync-1", characters });
  });

  it.each([["not json"], [JSON.stringify({ type: "other" })], [new ArrayBuffer(1)]])(
    "ignores anything else",
    (data) => {
      expect(parseSyncEvent(data)).toBeNull();
    },
  );
});
