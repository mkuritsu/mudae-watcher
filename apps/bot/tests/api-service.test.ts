import type { RecordTradeRequest } from "@mudae-watcher/service-contract";
import { describe, expect, it } from "vite-plus/test";

import { createApiService } from "../src/api-service.ts";

const guildId = "123456789012345678";
const registration = { guildId, registeredAt: "2026-12-04T12:00:00.000Z" };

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

describe("createApiService", () => {
  it("lists registrations with the bearer token", async () => {
    const { api, requests } = fakeFetch(200, { registrations: [registration] });

    await expect(api.listRegistrations()).resolves.toEqual([registration]);
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe("https://worker.test/bot/registrations");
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
    expect(requests[0]?.url).toBe(`https://worker.test/bot/registrations/${guildId}`);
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
    expect(requests[0]?.url).toBe(`https://worker.test/bot/guilds/${guildId}/claims`);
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
      }),
    ).resolves.toEqual({ status: "unknown-character" });
  });

  describe("ownership changes", () => {
    const changes = { moved: [], removed: [], unknown: ["Some Character"] };

    it("records a divorce", async () => {
      const divorce = { userId: "223456789012345678", characterName: "Some Character" };
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordDivorce(guildId, divorce)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/bot/guilds/${guildId}/divorces`);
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
      };
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordGift(guildId, gift)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/bot/guilds/${guildId}/gifts`);
    });

    it("records a trade", async () => {
      const trade: RecordTradeRequest = { sides: [["Some Character"], ["Other Character"]] };
      const { api, requests } = fakeFetch(200, changes);

      await expect(api.recordTrade(guildId, trade)).resolves.toEqual(changes);
      expect(requests[0]?.url).toBe(`https://worker.test/bot/guilds/${guildId}/trades`);
      expect(requests[0]?.body).toBe(JSON.stringify(trade));
    });
  });

  it("records a $mmk page", async () => {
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
    expect(requests[0]?.url).toBe("https://worker.test/bot/syncs/sync%2F1/pages");
    expect(requests[0]?.body).toBe(JSON.stringify(page));
  });

  it("surfaces the worker's error message", async () => {
    const { api } = fakeFetch(401, { error: "Unauthorized" });

    await expect(api.listRegistrations()).rejects.toThrow(
      "GET /bot/registrations failed with 401: Unauthorized",
    );
  });

  it("rejects responses that do not match the contract", async () => {
    const { api } = fakeFetch(200, { registrations: [{ guildId: "nope" }] });

    await expect(api.listRegistrations()).rejects.toThrow();
  });
});
