import { describe, expect, it } from "vite-plus/test";

import { haremCommandOwner, parseHaremLine, parseHaremPage } from "../../src/mudae/harem.ts";

// Not yet checked against a real `$mmkm`: shaped like the harem embeds third-party Mudae tools read
// (a name per line with its kakera value, a "page / pages" footer). Replace with an anonymised
// sample when there is one.
const harem = {
  author: { name: "someone's harem", icon_url: "https://cdn.discordapp.com/embed/avatars/0.png" },
  description: "Rem - **1,234** ka\nMegumin - **87** ka\nSatoru Gojo",
  footer: { text: "2 / 7" },
  thumbnail: { url: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png" },
};

// A name as Mudae would write it if it escapes Discord's markdown.
function escaped(name: string): string {
  return name.replaceAll(/[\\*_~`|>]/g, String.raw`\$&`);
}

describe("haremCommandOwner", () => {
  const sender = "111";

  it.each(["$mmkm", "$MMKM", " $mmkm ", "$haremkm", "$mymarrykm"])(
    "reads %j as the sender's",
    (content) => {
      expect(haremCommandOwner(content, sender)).toBe(sender);
    },
  );

  it.each(["$mmkm <@222>", "$mmkm <@!222>", "$haremkm  <@222>", "$MMKM <@222> "])(
    "reads %j as the mentioned member's",
    (content) => {
      expect(haremCommandOwner(content, sender)).toBe("222");
    },
  );

  it.each([
    "$mm",
    "$mm <@222>",
    "$mmk",
    "$mmk <@222>",
    "$mmkms",
    "$mmkm Re:Zero",
    "$mmkm <@222> Re:Zero",
    "$mmkm <@222> <@333>",
    "$mmkm <@&222>",
    "$mmkm @someone",
    "$mmkm 2",
    "mmkm",
    "$m",
  ])("rejects %j", (content) => {
    expect(haremCommandOwner(content, sender)).toBeNull();
  });
});

describe("parseHaremLine", () => {
  it.each([
    ["Rem", "Rem"],
    ["**Rem**", "Rem"],
    ["💞 Rem", "💞 Rem"],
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
    ["💞 Rem {DN} - 87 ka", "💞 Rem {DN}", 87],
    ["Sakura Miko · 345 ka | not for trade", "Sakura Miko", 345],
    ["**DECO*27** · **1,234** ka", "DECO*27", 1234],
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

  // Catalog names made of the characters Mudae's markup uses.
  const names = [
    "*Luna",
    "Ratte*",
    "DECO*27",
    "U*SA*HA*NA",
    "Pissf****t",
    "~~REDACTED~~",
    "%__^^&(",
    "(´･ω･`)",
    "(Vriska)",
    "-null-",
    "Iris -another-",
    "ν-No.13-",
    "Chihya-",
    "●●|●●●●●|●●|●",
    String.raw`+\L.L./+`,
    "WALL·E",
    "Sky Striker Ace - Raye",
    "Nidoran♂",
    "Princess♂",
    "The Stanley Parable Adventure Line™",
    "❤️meow❤️",
    "🎀OMGkawaii🎀Angel-chan",
    "🪨 {BAPBAP}",
    "Amane (P*P)",
  ];

  it.each(
    names.flatMap((name) => [
      [name, name],
      [escaped(name), name],
    ]),
  )("keeps the name in %j whole", (written, name) => {
    expect(parseHaremLine(written)).toEqual({ name, kakera: null });
    expect(parseHaremLine(`**${written}** · **1,234** ka`)).toEqual({ name, kakera: 1234 });
    expect(parseHaremLine(`${written} - 87 ka - https://mudae.net/uploads/1/a.png`)).toEqual({
      name,
      kakera: 87,
    });
    expect(parseHaremLine(`${written} | 345 <:kakera:469835869059153940>`)).toEqual({
      name,
      kakera: 345,
    });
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
