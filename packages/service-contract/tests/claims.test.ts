import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  GuildUser,
  OwnedCharacter,
  RecordClaimParams,
  RecordClaimRequest,
  RecordClaimResponse,
} from "../src/claims.ts";

const user = {
  userId: "123456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

const characterId = "7097270";

describe("RecordClaimRequest", () => {
  it("accepts a claim", () => {
    expect(RecordClaimRequest.parse({ user, characterId })).toStrictEqual({ user, characterId });
  });

  it.each([
    ["an http avatar", { user: { ...user, avatarUrl: "http://example.com/a.png" }, characterId }],
    ["a character ID that is not numeric", { user, characterId: "x" }],
    ["no character ID", { user }],
  ])("rejects %s", (_, body) => {
    expect(RecordClaimRequest.safeParse(body).success).toBe(false);
  });
});

describe("RecordClaimResponse", () => {
  const character = {
    characterId,
    name: "Some Character",
    uniqueName: "Some Character",
    series: "Some Series",
    ownerId: user.userId,
    claimedAt: "2026-12-05T12:00:00.000Z",
    imageUrl: null,
  };

  it("reads a recorded claim", () => {
    expect(RecordClaimResponse.parse({ status: "claimed", character })).toStrictEqual({
      status: "claimed",
      character,
    });
  });

  it("reads a character the catalog does not have", () => {
    expect(RecordClaimResponse.parse({ status: "unknown-character" })).toStrictEqual({
      status: "unknown-character",
    });
  });

  it("rejects a claim without its character", () => {
    expect(RecordClaimResponse.safeParse({ status: "claimed" }).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(
    Object.entries({
      GuildUser,
      RecordClaimParams,
      RecordClaimRequest,
      OwnedCharacter,
      RecordClaimResponse,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
