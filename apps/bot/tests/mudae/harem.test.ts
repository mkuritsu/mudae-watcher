import { describe, expect, it } from "vite-plus/test";

import { haremCommandOwner, parseHaremLine, parseHaremPage } from "../../src/mudae/harem.ts";

// Not yet checked against a real `$mm`: shaped like the harem embeds third-party Mudae tools read
// (a name per line, a "page / pages" footer). Replace with an anonymised sample when there is one.
const harem = {
  author: { name: "someone's harem", icon_url: "https://cdn.discordapp.com/embed/avatars/0.png" },
  description: "Rem\nMegumin\nSatoru Gojo",
  footer: { text: "2 / 7" },
  thumbnail: { url: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png" },
};

describe("haremCommandOwner", () => {
  const sender = "111";

  it.each(["$mm", "$MM", " $mm ", "$harem", "$mymarry"])("reads %j as the sender's", (content) => {
    expect(haremCommandOwner(content, sender)).toBe(sender);
  });

  it.each(["$mm <@222>", "$mm <@!222>", "$harem  <@222>", "$MM <@222> "])(
    "reads %j as the mentioned member's",
    (content) => {
      expect(haremCommandOwner(content, sender)).toBe("222");
    },
  );

  it.each([
    "$mmk",
    "$mm Re:Zero",
    "$mm <@222> Re:Zero",
    "$mm <@222> <@333>",
    "$mm <@&222>",
    "$mm @someone",
    "$mm 2",
    "mm",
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
    ["Rem **1,234** ka", "Rem"],
    ["Rem · <:chaoskey:690110264166842421> (**12**)", "Rem"],
    ["Rem - https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png", "Rem"],
    ["Rem {DN}", "Rem {DN}"],
    ["Kamado Tanjirou", "Kamado Tanjirou"],
  ])("reads %j as %j", (line, name) => {
    expect(parseHaremLine(line)).toBe(name);
  });

  it.each(["", "   ", "**Total value: 12,345** <:kakera:469835869059153940>", "1,234 ka"])(
    "skips %j",
    (line) => {
      expect(parseHaremLine(line)).toBeNull();
    },
  );
});

describe("parseHaremPage", () => {
  it("reads the page and its names", () => {
    expect(parseHaremPage([harem])).toEqual({
      page: 2,
      pageCount: 7,
      names: ["Rem", "Megumin", "Satoru Gojo"],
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
