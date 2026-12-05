import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  GuildParams,
  OwnershipChanges,
  RecordDivorceRequest,
  RecordGiftRequest,
  RecordTradeRequest,
} from "../src/ownership.ts";

const recipient = {
  userId: "123456789012345678",
  username: "someone",
  displayName: "Someone",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

describe("RecordGiftRequest", () => {
  it("accepts a gift of several characters", () => {
    const gift = { recipient, characterNames: ["Megumi Sakura", "Tsubame Koyasu"] };

    expect(RecordGiftRequest.parse(gift)).toStrictEqual(gift);
  });

  it.each([
    ["no characters", { recipient, characterNames: [] }],
    ["an empty name", { recipient, characterNames: [""] }],
  ])("rejects %s", (_, body) => {
    expect(RecordGiftRequest.safeParse(body).success).toBe(false);
  });
});

describe("RecordTradeRequest", () => {
  it("accepts a trade where one side gives nothing", () => {
    const trade = { sides: [["Megumi Sakura"], []] };

    expect(RecordTradeRequest.parse(trade)).toStrictEqual(trade);
  });

  it("rejects more than two sides", () => {
    expect(RecordTradeRequest.safeParse({ sides: [["A"], ["B"], ["C"]] }).success).toBe(false);
  });
});

describe("compiled schemas", () => {
  it.each(
    Object.entries({
      GuildParams,
      RecordDivorceRequest,
      RecordGiftRequest,
      RecordTradeRequest,
      OwnershipChanges,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
