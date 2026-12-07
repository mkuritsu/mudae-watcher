import { describe, expect, it } from "vite-plus/test";

import { haremCommandOwner, parseHaremLine, parseHaremPage } from "../../src/mudae/harem.ts";

// Not yet checked against a real `$mmk`: shaped like the harem embeds third-party Mudae tools read
// (a name per line with its kakera value, a "page / pages" footer). Replace with an anonymised
// sample when there is one.
const harem = {
  author: { name: "someone's harem", icon_url: "https://cdn.discordapp.com/embed/avatars/0.png" },
  description: "Rem - **1,234** ka\nMegumin - **87** ka\nSatoru Gojo",
  footer: { text: "2 / 7" },
  thumbnail: { url: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png" },
};

describe("haremCommandOwner", () => {
  const sender = "111";

  it.each(["$mmk", "$MMK", " $mmk ", "$haremk", "$mymarryk"])(
    "reads %j as the sender's",
    (content) => {
      expect(haremCommandOwner(content, sender)).toBe(sender);
    },
  );

  it.each(["$mmk <@222>", "$mmk <@!222>", "$haremk  <@222>", "$MMK <@222> "])(
    "reads %j as the mentioned member's",
    (content) => {
      expect(haremCommandOwner(content, sender)).toBe("222");
    },
  );

  it.each([
    "$mm",
    "$mm <@222>",
    "$mmks",
    "$mmk Re:Zero",
    "$mmk <@222> Re:Zero",
    "$mmk <@222> <@333>",
    "$mmk <@&222>",
    "$mmk @someone",
    "$mmk 2",
    "mmk",
    "$m",
  ])("rejects %j", (content) => {
    expect(haremCommandOwner(content, sender)).toBeNull();
  });
});

describe("parseHaremLine", () => {
  it.each([
    ["Rem", "Rem"],
    ["**Rem**", "Rem"],
    ["💞 Rem", "Rem"],
    ["Rem <:kakera:469835869059153940>", "Rem"],
    ["Rem · <:chaoskey:690110264166842421> (**12**)", "Rem"],
    ["Rem - https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png", "Rem"],
    ["Rem {DN}", "Rem {DN}"],
    ["Kamado Tanjirou", "Kamado Tanjirou"],
    ["2B", "2B"],
  ])("reads %j as %j without a kakera value", (line, name) => {
    expect(parseHaremLine(line)).toEqual({ name, kakera: null });
  });

  it.each([
    ["Rem **1,234** ka", "Rem", 1234],
    ["Rem - 1234 ka", "Rem", 1234],
    ["Rem · **345** ka", "Rem", 345],
    ["Rem (345 ka)", "Rem", 345],
    ["**Rem** 345<:kakera:469835869059153940>", "Rem", 345],
    ["Rem | **1.234** <:kakera:469835869059153940>", "Rem", 1234],
    ["💞 Rem {DN} - 87 ka", "Rem {DN}", 87],
    ["2B - 500 ka", "2B", 500],
    ["Rem · <:chaoskey:690110264166842421> (**12**) · 345 ka", "Rem", 345],
    ["Rem 345 ka · <:chaoskey:690110264166842421> (**12**)", "Rem", 345],
    ["345 ka · Rem", "Rem", 345],
    ["Rem - 345 ka - https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png", "Rem", 345],
  ])("reads %j as %j worth %d kakera", (line, name, kakera) => {
    expect(parseHaremLine(line)).toEqual({ name, kakera });
  });

  it.each([
    "",
    "   ",
    "**Total value: 12,345** <:kakera:469835869059153940>",
    "Total value: 12,345 ka",
    "1,234 ka",
  ])("skips %j", (line) => {
    expect(parseHaremLine(line)).toBeNull();
  });
});

describe("parseHaremPage", () => {
  it("reads the page and its names", () => {
    expect(parseHaremPage([harem])).toEqual({
      page: 2,
      pageCount: 7,
      characters: [
        { name: "Rem", kakera: 1234 },
        { name: "Megumin", kakera: 87 },
        { name: "Satoru Gojo", kakera: null },
      ],
      imageUrl: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
    });
  });

  it("reads a harem without a thumbnail", () => {
    const { thumbnail: _, ...bare } = harem;

    expect(parseHaremPage([bare])?.imageUrl).toBeNull();
  });

  it("ignores a thumbnail that is not an https URL", () => {
    expect(
      parseHaremPage([{ ...harem, thumbnail: { url: "attachment://cover.png" } }])?.imageUrl,
    ).toBeNull();
  });

  it("reads a harem without a page counter as its only page", () => {
    expect(parseHaremPage([{ ...harem, footer: { text: "" } }])).toMatchObject({
      page: 1,
      pageCount: 1,
    });
  });

  it("reads an empty harem as a page without characters", () => {
    expect(
      parseHaremPage([{ ...harem, description: "(No results)", footer: { text: "" } }]),
    ).toMatchObject({ page: 1, pageCount: 1, characters: [] });
  });

  it("ignores a character roll", () => {
    const roll = {
      author: { name: "Rem" },
      description: "Re:Zero kara Hajimeru Isekai Seikatsu\n**1,234**<:kakera:469835869059153940>",
      image: { url: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png" },
    };

    expect(parseHaremPage([roll])).toBeNull();
  });

  it.each([
    ["no embed", []],
    ["two embeds", [harem, harem]],
    ["an embed without a list", [{ ...harem, description: "" }]],
    ["a page past the count", [{ ...harem, footer: { text: "8 / 7" } }]],
  ])("ignores %s", (_, embeds) => {
    expect(parseHaremPage(embeds)).toBeNull();
  });
});
