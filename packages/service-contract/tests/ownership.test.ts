import { describe, expect, it } from "vite-plus/test";
import { compile } from "zod";

import {
  GuildParams,
  OwnershipChanges,
  RecordDivorceRequest,
  RecordGiftRequest,
  RecordPageGiftRequest,
  RecordTradeRequest,
  RecordTradeResponse,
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

describe("RecordPageGiftRequest", () => {
  const giverId = "223456789012345678";

  it("accepts a gift of several pages", () => {
    const gift = { giverId, recipient, pages: [1, 2] };

    expect(RecordPageGiftRequest.parse(gift)).toStrictEqual(gift);
  });

  it.each([
    ["no pages", []],
    ["a page before the first", [0]],
  ])("rejects %s", (_, pages) => {
    expect(RecordPageGiftRequest.safeParse({ giverId, recipient, pages }).success).toBe(false);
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
      RecordPageGiftRequest,
      RecordTradeRequest,
      RecordTradeResponse,
      OwnershipChanges,
    }),
  )("%s uses only compilable features", (_, schema) => {
    expect(() => compile(schema, { strict: true })).not.toThrow();
  });
});
