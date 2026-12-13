import { describe, expect, it } from "vite-plus/test";

import {
  mentionsOwnershipChange,
  parseOwnershipChange,
  parsePageGiftOffer,
} from "../../src/mudae/ownership.ts";

const kakeraEmoji = "<:kakera:469835869059153940>";

describe("parseOwnershipChange: divorces", () => {
  it.each([
    [`💔 **Professor Layton** and **cute_beagle_91130** are now divorced. 💔 (+54${kakeraEmoji})`],
    ["Professor Layton and cute_beagle_91130 are now divorced."],
    ["Professor Layton and cute_beagle_91130 are now divorced. (+1,234 kakera)"],
  ])("reads the character and the username from %j", (content) => {
    expect(parseOwnershipChange(content)).toEqual({
      kind: "divorce",
      characterName: "Professor Layton",
      username: "cute_beagle_91130",
    });
  });

  it("keeps an “and” that belongs to the character’s name", () => {
    expect(
      parseOwnershipChange("💔 **Bonnie and Clyde** and **some.one** are now divorced. 💔"),
    ).toEqual({ kind: "divorce", characterName: "Bonnie and Clyde", username: "some.one" });
  });

  it("ignores the divorce confirmation prompt", () => {
    const prompt =
      "**Professor Layton**: Do you confirm the divorce? (y/n/yes/no)\nCharacters divorced by $divorce are also removed from the $restorelist (+54:kakera:if you confirm)";

    expect(parseOwnershipChange(prompt)).toBeNull();
  });
});

describe("parseOwnershipChange: gifts", () => {
  it("reads the character and the recipient's mention", () => {
    expect(parseOwnershipChange("**Megumi Sakura** given to <@123456789012345678>")).toEqual({
      kind: "gift",
      characterNames: ["Megumi Sakura"],
      recipientId: "123456789012345678",
    });
  });

  it("reads several characters", () => {
    expect(
      parseOwnershipChange("🎁 **Megumi Sakura, Tsubame Koyasu** given to <@!123456789012345678>!"),
    ).toEqual({
      kind: "gift",
      characterNames: ["Megumi Sakura", "Tsubame Koyasu"],
      recipientId: "123456789012345678",
    });
  });

  it("ignores the gift confirmation prompt and kakera gifts", () => {
    expect(
      parseOwnershipChange(
        "<@123456789012345678>, **someone** wants to give you **Megumi Sakura**. Do you confirm? (y/n/yes/no)",
      ),
    ).toBeNull();
    expect(
      parseOwnershipChange(
        `<@123456789012345678> just gifted 1${kakeraEmoji} to <@223456789012345678>`,
      ),
    ).toBeNull();
  });
});

describe("page gifts", () => {
  it.each([
    ["**Harem page(s) n°1** given to <@123456789012345678>", [1]],
    ["**Harem page(s) n°1**, **2** given to <@123456789012345678>", [1, 2]],
    ["**Harem page(s) n°3**, **10**, **12** given to <@123456789012345678>", [3, 10, 12]],
  ])("reads the pages and the recipient from %j", (content, pages) => {
    expect(parseOwnershipChange(content)).toEqual({
      kind: "page-gift",
      pages,
      recipientId: "123456789012345678",
    });
  });

  it.each([
    ["**Harem page(s) n°1**", [1]],
    ["**Harem page(s) n°1**, **2**, **3**", [1, 2, 3]],
  ])("reads who offers %j", (list, pages) => {
    const offer = `<@123456789012345678>, **some_one__2** wants to give you ${list}. Do you confirm? (y/n/yes/no)\n(Enhanced multitrade: this gift is free)`;

    expect(parsePageGiftOffer(offer)).toEqual({
      pages,
      recipientId: "123456789012345678",
      giverUsername: "some_one__2",
    });
    expect(parseOwnershipChange(offer)).toBeNull();
  });

  it("ignores offers of named characters", () => {
    expect(
      parsePageGiftOffer(
        "<@123456789012345678>, **someone** wants to give you **Megumi Sakura**. Do you confirm? (y/n/yes/no)",
      ),
    ).toBeNull();
  });
});

describe("parseOwnershipChange: trades", () => {
  it("reads both sides of the exchange", () => {
    expect(parseOwnershipChange("The exchange is over: Tsubame Koyasu vs Megumi Sakura")).toEqual({
      kind: "trade",
      sides: [["Tsubame Koyasu"], ["Megumi Sakura"]],
    });
  });

  it("reads several characters and drops kakera", () => {
    expect(
      parseOwnershipChange(
        `**The exchange is over**: **Tsubame Koyasu, Professor Layton** vs **1,000${kakeraEmoji}**`,
      ),
    ).toEqual({ kind: "trade", sides: [["Tsubame Koyasu", "Professor Layton"], []] });
  });

  it("ignores the trade's earlier steps", () => {
    expect(parseOwnershipChange("Type the name(s) of the character(s) to trade:")).toBeNull();
  });
});

describe("mentionsOwnershipChange", () => {
  it.each([
    ["a divorce", "Someone and someone are now divorced!"],
    ["a gift", "Someone given to <@123>"],
    ["a trade", "The exchange is over."],
  ])("flags %s", (_, content) => {
    expect(mentionsOwnershipChange(content)).toBe(true);
  });

  it("does not flag a roll", () => {
    expect(mentionsOwnershipChange("Some Series\n**120**")).toBe(false);
  });
});
