import type { ImportedCharacter } from "@mudae-watcher/api-contract";
import { ApiError, ImportCatalogResponse } from "@mudae-watcher/api-contract";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sha256Hex } from "../../src/auth/crypto.ts";
import type { StoredSession } from "../../src/auth/session.ts";
import type { CatalogCharacter } from "../../src/catalog/catalog.ts";
import { adminService } from "../../src/routes/admin.ts";

const adminId = "343915488562380803";
const sessionId = "5".repeat(64);

const zeroTwo: ImportedCharacter = {
  id: "2706259",
  name: "Zero Two",
  uniqueName: "Zero Two",
  series: "DARLING in the FRANXX",
  gender: "female",
  imageUrl: "https://mudae.net/uploads/2706259/2eBVJqB~iyyYBDe.png",
};
const rem: ImportedCharacter = {
  id: "4190198",
  name: "Rem",
  uniqueName: "Rem {Re:Zero kara Hajimeru Isekai Seikatsu}",
  series: "Re:Zero kara Hajimeru Isekai Seikatsu",
  gender: "female",
  imageUrl: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
};
const ndjson = `${JSON.stringify(zeroTwo)}\n${JSON.stringify(rem)}\n`;

let saved: Map<string, CatalogCharacter>;
let failSaves: boolean;
let sessions: Map<string, StoredSession>;

beforeEach(() => {
  saved = new Map();
  failSaves = false;
  sessions = new Map();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const env = {
  ENVIRONMENT: "production",
  DISCORD_CLIENT_ID: "1234567890",
  DISCORD_CLIENT_SECRET: "shh",
  SESSIONS: { getByName: () => ({ get: (idHash: string) => sessions.get(idHash) }) },
  CATALOG: {
    getByName: () => ({
      upsertCharacters: (batch: Array<CatalogCharacter>) => {
        if (failSaves) {
          throw new Error("UNIQUE constraint failed: characters.unique_name");
        }
        for (const character of batch) {
          saved.set(character.characterId, character);
        }
      },
      countCharacters: () => saved.size,
    }),
  },
};

const app = new Hono<{ Bindings: Env }>().route("/api/admin", adminService);

async function logIn(userId: string) {
  sessions.set(await sha256Hex(sessionId), {
    userId,
    accessToken: "discord-access-token",
    refreshToken: "discord-refresh-token",
    accessExpiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
}

function importCatalog({
  body = ndjson,
  contentType = "application/x-ndjson",
  loggedIn = true,
} = {}) {
  const headers = new Headers({ "content-type": contentType });
  if (loggedIn) {
    headers.set("cookie", `__Host-session=${sessionId}`);
  }
  return app.request(
    "https://watcher.example/api/admin/catalog/characters",
    { method: "POST", headers, body },
    env,
  );
}

async function importAs(userId: string, options: Parameters<typeof importCatalog>[0] = {}) {
  await logIn(userId);
  return importCatalog(options);
}

describe("POST /api/admin/catalog/characters", () => {
  it("imports the characters and reports the catalog's size", async () => {
    const response = await importAs(adminId);

    expect(response.status).toBe(200);
    expect(ImportCatalogResponse.parse(await response.json())).toEqual({ imported: 2, total: 2 });
    expect([...saved.values()]).toEqual(
      [zeroTwo, rem].map(({ id, ...character }) => ({ characterId: id, ...character })),
    );
  });

  it("accepts a content type with parameters", async () => {
    const response = await importAs(adminId, {
      contentType: "application/x-ndjson; charset=utf-8",
    });

    expect(response.status).toBe(200);
  });

  it("hides the route from everyone else", async () => {
    const response = await importAs("80351110224678912");

    expect(response.status).toBe(404);
    expect(saved.size).toBe(0);
  });

  it("needs a login", async () => {
    const response = await importCatalog({ loggedIn: false });

    expect(response.status).toBe(401);
    expect(saved.size).toBe(0);
  });

  it("is never cached", async () => {
    const response = await importAs(adminId);

    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("only takes NDJSON", async () => {
    const response = await importAs(adminId, { contentType: "application/json" });

    expect(response.status).toBe(415);
    expect(saved.size).toBe(0);
  });

  it("names the first invalid line and how many characters were saved", async () => {
    const response = await importAs(adminId, { body: `${JSON.stringify(zeroTwo)}\nnot json\n` });

    expect(response.status).toBe(400);
    expect(ApiError.parse(await response.json())).toEqual({
      error: "Line 2: not valid JSON (0 characters were saved before it)",
    });
  });

  it("reports a batch the catalog refused", async () => {
    failSaves = true;

    const response = await importAs(adminId);

    expect(response.status).toBe(500);
    expect(ApiError.parse(await response.json())).toEqual({
      error:
        "Lines 1–2 were not saved: UNIQUE constraint failed: characters.unique_name (0 characters were saved before it)",
    });
  });
});
