import type { APIEmbed } from "discord.js";
import { describe, expect, it } from "vite-plus/test";

import {
  characterPageUrl,
  parseCharacterClaim,
  parseCharacterId,
  parseCharacterRoll,
  parseKakera,
  parseSeries,
} from "../../src/mudae/roll.ts";

const imageUrl = "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png";
const kakeraEmoji = "<:kakera:469835869059153940>";

const unclaimedRoll: APIEmbed = {
  author: { name: "Some Character" },
  description: `Some Series\n**120**${kakeraEmoji}\nReact with any emoji to claim!`,
  image: { url: imageUrl },
};

const claimedRoll: APIEmbed = {
  author: { name: "Some Character" },
  description: `Some Series\n**120**${kakeraEmoji}`,
  image: { url: imageUrl },
  footer: { text: "Belongs to someone" },
};

const claimedInfoEmbed: APIEmbed = {
  author: { name: "Some Character" },
  description: `Some Series\nAnimanga roulette · **120**${kakeraEmoji}\nClaim Rank: #1,234\nLike Rank: #2,345`,
  image: { url: imageUrl },
  footer: { text: "Belongs to someone ~~ 1 / 3" },
};

describe("parseCharacterId", () => {
  it("extracts the character ID from a mudae.net image URL", () => {
    expect(parseCharacterId(imageUrl)).toBe("7097270");
  });

  it("rejects images hosted elsewhere", () => {
    expect(parseCharacterId("https://i.imgur.com/7097270/abc.png")).toBeNull();
    expect(parseCharacterId("https://mudae.net/other/7097270/abc.png")).toBeNull();
  });
});

describe("characterPageUrl", () => {
  it("builds the mudae.net character page URL", () => {
    expect(characterPageUrl("7097270")).toBe("https://mudae.net/character/7097270");
  });
});

describe("parseKakera", () => {
  it("reads the kakera value", () => {
    expect(parseKakera(`Series\n**120**${kakeraEmoji}`)).toBe(120);
  });

  it("handles thousands separators", () => {
    expect(parseKakera(`**1,091**${kakeraEmoji}`)).toBe(1091);
  });

  it("returns null without a kakera value", () => {
    expect(parseKakera("Some Series")).toBeNull();
  });
});

describe("parseSeries", () => {
  it("reads the line above the kakera value", () => {
    expect(parseSeries(`Some Series\n**120**${kakeraEmoji}\nReact with any emoji to claim!`)).toBe(
      "Some Series",
    );
  });

  it("joins a series that wraps onto several lines", () => {
    expect(parseSeries(`A Very Long\nSeries Name\n**120**${kakeraEmoji}`)).toBe(
      "A Very Long Series Name",
    );
  });

  it("returns null without a series or a kakera line", () => {
    expect(parseSeries(`**120**${kakeraEmoji}`)).toBeNull();
    expect(parseSeries("Some Series")).toBeNull();
  });
});

describe("parseCharacterRoll", () => {
  it("parses an unclaimed roll", () => {
    expect(parseCharacterRoll([unclaimedRoll])).toEqual({
      characterId: "7097270",
      characterName: "Some Character",
      series: "Some Series",
      kakeraValue: 120,
      claimedBy: null,
    });
  });

  it("ignores $im-style info embeds", () => {
    expect(parseCharacterRoll([claimedInfoEmbed])).toBeNull();
  });

  it("ignores rolls without a series", () => {
    expect(
      parseCharacterRoll([{ ...unclaimedRoll, description: `**120**${kakeraEmoji}` }]),
    ).toBeNull();
  });

  it("ignores messages without exactly one character embed", () => {
    expect(parseCharacterRoll([])).toBeNull();
    expect(parseCharacterRoll([unclaimedRoll, unclaimedRoll])).toBeNull();
    expect(parseCharacterRoll([{ description: "$tu output" }])).toBeNull();
    expect(
      parseCharacterRoll([{ ...unclaimedRoll, image: { url: "https://example.com/a.png" } }]),
    ).toBeNull();
  });
});

describe("parseCharacterClaim", () => {
  it("detects a claimed roll and who claimed it", () => {
    expect(parseCharacterClaim([claimedRoll])).toEqual({
      characterId: "7097270",
      characterName: "Some Character",
      series: "Some Series",
      kakeraValue: 120,
      claimedBy: "someone",
    });
  });

  it("ignores unclaimed rolls and info embeds", () => {
    expect(parseCharacterClaim([unclaimedRoll])).toBeNull();
    expect(parseCharacterClaim([claimedInfoEmbed])).toBeNull();
  });
});
