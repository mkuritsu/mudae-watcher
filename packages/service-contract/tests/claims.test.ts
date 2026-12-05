import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  ClaimedCharacter,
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

const character = { characterId: "7097270", name: "Some Character", series: "Some Series" };

describe("RecordClaimRequest", () => {
  it("accepts a claim", () => {
    expect(RecordClaimRequest.parse({ user, character })).toStrictEqual({ user, character });
  });

  it.each([
    ["an http avatar", { user: { ...user, avatarUrl: "http://example.com/a.png" }, character }],
    ["an empty series", { user, character: { ...character, series: "" } }],
    ["a character ID that is not numeric", { user, character: { ...character, characterId: "x" } }],
  ])("rejects %s", (_, body) => {
    expect(RecordClaimRequest.safeParse(body).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(
    Object.entries({
      GuildUser,
      ClaimedCharacter,
      RecordClaimParams,
      RecordClaimRequest,
      OwnedCharacter,
      RecordClaimResponse,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
