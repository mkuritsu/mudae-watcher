import { describe, expect, it } from "vite-plus/test";

import {
  characterSearchUrl,
  nameKey,
  pickCharacter,
  retryAfterMs,
  searchQueries,
} from "../src/character-search.ts";

// Rows as mudae.net's search for "Rem" lists them (exact matches first, most claimed first).
const rows = [
  {
    href: "/character/4190198/Rem",
    name: "Rem",
    fullName: "Rem",
    series: "Re:Zero kara Hajimeru Isekai Seikatsu",
    image: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
  },
  {
    href: "/character/7695482/Rem%20Galeu",
    name: "Rem Galeu",
    fullName: "Rem Galeu",
    series: "Isekai Maou to Shoukan Shoujo no Dorei Majutsu",
    image: "https://mudae.net/uploads/7695482/eYU8DCl~U3dDCgA.png",
  },
  {
    href: "/character/8196583/Rem%20%7BDN%7D",
    name: "Rem",
    fullName: "Rem {DN}",
    series: "Death Note",
    image: "https://mudae.net/uploads/8196583/xyBarO3~DsecWR1.png",
  },
];

describe("characterSearchUrl", () => {
  it("searches characters for an exact match", () => {
    expect(characterSearchUrl("Rem {DN}")).toBe(
      "https://mudae.net/search?type=character&name=Rem+%7BDN%7D&exactMatch=true",
    );
  });
});

describe("nameKey", () => {
  it("ignores case, spacing and Unicode forms", () => {
    expect(nameKey("  Satoru   GOJO ")).toBe("satoru gojo");
    expect(nameKey("Ｒｅｍ")).toBe("rem");
  });
});

describe("pickCharacter", () => {
  it("picks the most claimed character with the name", () => {
    expect(pickCharacter("rem", rows)).toEqual({
      characterId: "4190198",
      name: "Rem",
      series: "Re:Zero kara Hajimeru Isekai Seikatsu",
      imageUrl: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
    });
  });

  it("picks a character by Mudae's unique name", () => {
    expect(pickCharacter("Rem {DN}", rows)).toMatchObject({
      characterId: "8196583",
      name: "Rem",
      series: "Death Note",
    });
  });

  it("reads the character page a search with one result redirects to", () => {
    const page = {
      href: "/character/3821493/Lan%20Fan",
      name: "Lan Fan",
      fullName: "Lan Fan",
      series: "Fullmetal Alchemist",
      image: "https://mudae.net/uploads/3821493/FbAq2PJ~KTn0MNy.png",
    };

    expect(pickCharacter("Lan Fan", [page])).toEqual({
      characterId: "3821493",
      name: "Lan Fan",
      series: "Fullmetal Alchemist",
      imageUrl: "https://mudae.net/uploads/3821493/FbAq2PJ~KTn0MNy.png",
    });
  });

  it("reads a character page behind the adult content gate from its title", () => {
    const gated = {
      href: "/character/9594377/Quiet%20Aqua",
      name: "",
      fullName: "Quiet Aqua",
      series: "",
      image: "https://mudae.net/uploads/9594377/RvoDSC4~zH0zwwa.png",
      title: "Quiet Aqua | Twin Quiet -Shinsou Sennou Yugamerareta Seigi - Mudae",
    };

    expect(pickCharacter("Quiet Aqua", [gated])).toEqual({
      characterId: "9594377",
      name: "Quiet Aqua",
      series: "Twin Quiet -Shinsou Sennou Yugamerareta Seigi",
      imageUrl: "https://mudae.net/uploads/9594377/RvoDSC4~zH0zwwa.png",
    });
  });

  it("finds an adult character the table hides, from the page's JSON", () => {
    const hidden = {
      href: "/character/5367277/",
      name: "Satsuki",
      fullName: "Satsuki {SK3G}",
      series: "Sasete Kureru 3 no Gimai",
      image: "https://mudae.net/uploads/5367277/kedO-gt~7pjcqmn2w87.png",
    };
    const other = { ...hidden, href: "/character/7577516/", fullName: "Satsuki {BA}" };

    expect(pickCharacter("Satsuki (SK3G)", [other, hidden])).toMatchObject({
      characterId: "5367277",
      name: "Satsuki",
      series: "Sasete Kureru 3 no Gimai",
    });
  });

  it("matches a series tag written in parentheses to Mudae's braces", () => {
    expect(pickCharacter("Rem (DN)", rows)).toMatchObject({ characterId: "8196583" });
  });

  it("refuses a lone result with another name", () => {
    const page = {
      href: "/character/7695482/Rem%20Galeu",
      name: "Rem Galeu",
      fullName: "Rem Galeu",
      series: "Isekai Maou to Shoukan Shoujo no Dorei Majutsu",
      image: null,
    };

    expect(pickCharacter("Galeu", [page])).toBeNull();
  });

  it("ignores names that only contain the search", () => {
    expect(pickCharacter("Galeu", rows)).toBeNull();
  });

  it("keeps a character whose cover is not one of its uploads, without the cover", () => {
    const [first] = rows;

    expect(pickCharacter("Rem", [{ ...first, image: "https://example.com/x.png" }])).toMatchObject({
      characterId: "4190198",
      imageUrl: null,
    });
  });

  it("skips rows it cannot read", () => {
    expect(pickCharacter("Rem", [{ href: "/series/1/Rem", name: "Rem" }, null])).toBeNull();
  });
});

describe("searchQueries", () => {
  it("searches a parenthesised series tag in braces first", () => {
    expect(searchQueries("Kokoro (OP)")).toEqual(["Kokoro {OP}", "Kokoro (OP)"]);
    expect(searchQueries("Satsuki(SK3G)")).toEqual(["Satsuki {SK3G}", "Satsuki(SK3G)"]);
  });

  it("searches other names as they are", () => {
    expect(searchQueries("Rem {DN}")).toEqual(["Rem {DN}"]);
    expect(searchQueries("Lan Fan")).toEqual(["Lan Fan"]);
  });
});

describe("retryAfterMs", () => {
  const now = Date.parse("2026-12-06T12:00:00.000Z");

  it("reads seconds", () => {
    expect(retryAfterMs("120", now)).toBe(120_000);
  });

  it("reads an HTTP date", () => {
    expect(retryAfterMs("Sun, 06 Dec 2026 12:01:30 GMT", now)).toBe(90_000);
    expect(retryAfterMs("Sun, 06 Dec 2026 11:00:00 GMT", now)).toBe(0);
  });

  it("is null without a header it can read", () => {
    expect(retryAfterMs(undefined, now)).toBeNull();
    expect(retryAfterMs("", now)).toBeNull();
    expect(retryAfterMs("soon", now)).toBeNull();
  });
});
