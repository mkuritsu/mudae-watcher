import type { RecordPageGiftRequest, RecordTradeRequest } from "@mudae-watcher/service-contract";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createApiService, isTransient } from "../src/api-service.ts";

const at = "2026-12-05T12:00:00.000Z";
const guildId = "123456789012345678";
const registration = { guildId, registeredAt: "2026-12-04T12:00:00.000Z" };

const pageGift: RecordPageGiftRequest = {
  giverId: "323456789012345678",
  recipient: {
    userId: "223456789012345678",
    username: "someone",
    displayName: "Someone",
    avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  },
  pages: [1, 2],
  at,
};

type RecordedRequest = { method: string; url: string; headers: Headers; body: string | null };

function fakeFetch(status: number, body: unknown) {
  const requests: Array<RecordedRequest> = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
      body: await request.text().then((text) => text || null),
    });
    return Response.json(body, { status });
  };
  const api = createApiService({ baseUrl: "https://worker.test", token: "secret", fetch: fetchFn });
  return { api, requests };
}

// Each call answers with the next outcome: a status code, or a network failure.
function flakyFetch(outcomes: Array<number | "unreachable">, body: unknown) {
  let calls = 0;
  const fetchFn: typeof fetch = async () => {
    const outcome = outcomes[Math.min(calls, outcomes.length - 1)] ?? "unreachable";
    calls += 1;
    await Promise.resolve();
    if (outcome === "unreachable") {
      throw new TypeError("fetch failed");
    }
    return Response.json(outcome === 200 ? body : { error: "Oops" }, { status: outcome });
  };
  const api = createApiService({
    baseUrl: "https://worker.test",
    token: "secret",
    fetch: fetchFn,
    sleep: () => Promise.resolve(),
  });
  return { api, calls: () => calls };
}

describe("createApiService", () => {
  it("lists registrations with the bearer token", async () => {
    const { api, requests } = fakeFetch(200, { registrations: [registration] });

    await expect(api.listRegistrations()).resolves.toEqual([registration]);
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe("https://worker.test/api/bot/registrations");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer secret");
  });

  it("adds a registration", async () => {
    const { api, requests } = fakeFetch(201, { registration, created: true });

    await expect(api.addRegistration(guildId)).resolves.toEqual({ registration, created: true });
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("content-type")).toBe("application/json");
    expect(requests[0]?.body).toBe(JSON.stringify({ guildId }));
  });

  it("removes a registration", async () => {
    const { api, requests } = fakeFetch(200, { removed: true });

    await expect(api.removeRegistration(guildId)).resolves.toBe(true);
    expect(requests[0]?.method).toBe("DELETE");
    expect(requests[0]?.url).toBe(`https://worker.test/api/bot/registrations/${guildId}`);
  });

  it("records a claim", async () => {
    const claim = {
      user: {
        userId: "223456789012345678",
        username: "someone",
        displayName: "Someone",
        avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
      },
      characterId: "7097270",
      kakera: 345,
      at,
    };
    const character = {
      characterId: claim.characterId,
      name: "Some Character",
      uniqueName: "Some Character",
      series: "Some Series",
      ownerId: claim.user.userId,
      claimedAt: "2026-12-05T12:00:00.000Z",
      imageUrl: null,
      kakera: claim.kakera,
      kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
    };
    const { api, requests } = fakeFetch(200, { status: "claimed", character });

    await expect(api.recordClaim(guildId, claim)).resolves.toEqual({
      status: "claimed",
      character,
    });
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/claims`);
    expect(requests[0]?.body).toBe(JSON.stringify(claim));
  });

  it("reports a claim of a character the catalog does not have", async () => {
    const { api } = fakeFetch(200, { status: "unknown-character" });

    await expect(
      api.recordClaim(guildId, {
        user: {
          userId: "223456789012345678",
          username: "someone",
          displayName: "Someone",
          avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
        },
        characterId: "7097270",
        kakera: 345,
        at,
      }),
    ).resolves.toEqual({ status: "unknown-character" });
  });

  describe("ownership changes", () => {
    const changes = { moved: [], removed: [], unknown: ["Some Character"] };

    it("records a divorce", async () => {
      const divorce = { userId: "223456789012345678", characterName: "Some Character", at };
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordDivorce(guildId, divorce)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/divorces`);
      expect(requests[0]?.body).toBe(JSON.stringify(divorce));
    });

    it("records a gift", async () => {
      const gift = {
        recipient: {
          userId: "223456789012345678",
          username: "someone",
          displayName: "Someone",
          avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
        },
        characterNames: ["Some Character"],
        at,
      };
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordGift(guildId, gift)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/gifts`);
    });

    it("records a page gift", async () => {
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordPageGift(guildId, pageGift)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/page-gifts`);
      expect(requests[0]?.body).toBe(JSON.stringify(pageGift));
    });

    it("records a trade", async () => {
      const trade: RecordTradeRequest = { sides: [["Some Character"], ["Other Character"]], at };
      const { api, requests } = fakeFetch(200, { ...changes, completedTrades: 1 });

      await expect(api.recordTrade(guildId, trade)).resolves.toEqual({
        ...changes,
        completedTrades: 1,
      });
      expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/trades`);
      expect(requests[0]?.body).toBe(JSON.stringify(trade));
    });
  });

  it("records a batch of rolls", async () => {
    const rolls = [{ at, userId: null, characterId: "7097270", kakera: 345 }];
    const { api, requests } = fakeFetch(200, { recorded: 1 });

    await expect(api.recordRolls(guildId, rolls)).resolves.toBe(1);
    expect(requests[0]?.url).toBe(`https://worker.test/api/bot/guilds/${guildId}/rolls`);
    expect(requests[0]?.body).toBe(JSON.stringify({ rolls }));
  });

  it("records a $mmkm page", async () => {
    const page = {
      user: {
        userId: "223456789012345678",
        username: "someone",
        displayName: "Someone",
        avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
      },
      channelId: "1",
      messageId: "2",
      page: 1,
      pageCount: 1,
      characters: [{ name: "Rem", kakera: 1234 }],
    };
    const { api, requests } = fakeFetch(200, { accepted: true });

    await expect(api.recordHaremPage("sync/1", page)).resolves.toBe(true);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe("https://worker.test/api/bot/syncs/sync%2F1/pages");
    expect(requests[0]?.body).toBe(JSON.stringify(page));
  });

  it("surfaces the worker's error message", async () => {
    const { api } = fakeFetch(401, { error: "Unauthorized" });

    await expect(api.listRegistrations()).rejects.toThrow(
      "GET /api/bot/registrations failed with 401: Unauthorized",
    );
  });

  it("rejects responses that do not match the contract", async () => {
    const { api } = fakeFetch(200, { registrations: [{ guildId: "nope" }] });

    await expect(api.listRegistrations()).rejects.toThrow();
  });

  describe("retries", () => {
    const changes = { moved: [], removed: [], unknown: [] };

    beforeEach(() => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      return () => {
        vi.restoreAllMocks();
      };
    });

    it("retries registrations while the worker is unreachable or failing", async () => {
      const { api, calls } = flakyFetch(["unreachable", 503, 500, 200], { registrations: [] });

      await expect(api.listRegistrations()).resolves.toEqual([]);
      expect(calls()).toBe(4);
    });

    it("gives up on registrations after eight attempts", async () => {
      const { api, calls } = flakyFetch([503], { registrations: [] });

      const error: unknown = await api.listRegistrations().catch((error_: unknown) => error_);
      expect(isTransient(error)).toBe(true);
      expect(calls()).toBe(8);
    });

    it("gives up on a Mudae message's request after four attempts", async () => {
      const { api, calls } = flakyFetch(["unreachable"], changes);

      await expect(
        api.recordDivorce(guildId, { userId: "223456789012345678", characterName: "Rem", at }),
      ).rejects.toThrow("could not reach the worker");
      expect(calls()).toBe(4);
    });

    it("never resends a trade", async () => {
      const { api, calls } = flakyFetch([503, 200], changes);

      await expect(api.recordTrade(guildId, { sides: [["Rem"], ["Ram"]], at })).rejects.toThrow(
        "failed with 503",
      );
      expect(calls()).toBe(1);
    });

    it("never resends a page gift", async () => {
      const { api, calls } = flakyFetch([503, 200], changes);

      await expect(api.recordPageGift(guildId, pageGift)).rejects.toThrow("failed with 503");
      expect(calls()).toBe(1);
    });

    it("does not retry a request the worker rejected", async () => {
      const { api, calls } = flakyFetch([401, 200], { registrations: [] });

      const error: unknown = await api.listRegistrations().catch((error_: unknown) => error_);
      expect(isTransient(error)).toBe(false);
      expect(calls()).toBe(1);
    });
  });
});
