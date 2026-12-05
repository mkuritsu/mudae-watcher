import { describe, expect, it } from "vite-plus/test";

import type { FoundCharacter } from "../../src/mudae/search.ts";
import { characterSearchUrl, parseCharacterSearch, pickCharacter } from "../../src/mudae/search.ts";

// Trimmed response of https://mudae.net/api/search?type=character&name=Rem
const remSearch = {
  type: "character",
  more: true,
  total: 1089,
  results: [
    {
      name: "Rem",
      series: "Re:Zero kara Hajimeru Isekai Seikatsu",
      gender: "Female",
      image: "https://mudae.net/uploads/4190198/bZZfHPc~bFtvJih.png",
      picsCount: 370,
      gifsCount: 10,
      rank: 2,
      idChar: "4190198",
      idSeries: "7415436",
      adult: false,
      aliases: "Remrin | Remrinrin | Perfect Maid {RZ} | レム",
      newCharacter: false,
      preupdateCharacter: false,
      siteCharacter: false,
    },
    {
      name: "Rem Galeu",
      series: "Isekai Maou to Shoukan Shoujo no Dorei Majutsu",
      gender: "Female",
      image: "https://mudae.net/uploads/7695482/eYU8DCl~U3dDCgA.png",
      picsCount: 40,
      gifsCount: 5,
      rank: 1997,
      idChar: "7695482",
      idSeries: "8237883",
      adult: false,
      aliases: "Rem Galleu",
      newCharacter: false,
      preupdateCharacter: false,
      siteCharacter: false,
    },
    {
      name: "Rem {DN}",
      series: "Death Note",
      gender: "Female",
      image: "https://mudae.net/uploads/8196583/xyBarO3~DsecWR1.png",
      picsCount: 11,
      gifsCount: 1,
      rank: 3267,
      idChar: "8196583",
      idSeries: "8758987",
      adult: false,
      aliases: "レム {DN}",
      newCharacter: false,
      preupdateCharacter: false,
      siteCharacter: false,
    },
  ],
};

const rem: FoundCharacter = {
  characterId: "4190198",
  characterName: "Rem",
  series: "Re:Zero kara Hajimeru Isekai Seikatsu",
};
const remGaleu: FoundCharacter = {
  characterId: "7695482",
  characterName: "Rem Galeu",
  series: "Isekai Maou to Shoukan Shoujo no Dorei Majutsu",
};
const remDeathNote: FoundCharacter = {
  characterId: "8196583",
  characterName: "Rem {DN}",
  series: "Death Note",
};

describe("characterSearchUrl", () => {
  it("searches mudae.net's characters by name", () => {
    expect(characterSearchUrl("Rem {DN}").href).toBe(
      "https://mudae.net/api/search?type=character&name=Rem+%7BDN%7D",
    );
  });
});

describe("parseCharacterSearch", () => {
  it("keeps each result's ID, name and series", () => {
    expect(parseCharacterSearch(remSearch)).toEqual([rem, remGaleu, remDeathNote]);
  });

  it("parses a search without results", () => {
    expect(parseCharacterSearch({ type: "character", more: false, total: 0, results: [] })).toEqual(
      [],
    );
  });

  it("rejects a response that is not a character search", () => {
    expect(() => parseCharacterSearch({ error: "Too many requests" })).toThrow();
    expect(() =>
      parseCharacterSearch({ results: [{ name: "Rem", series: "Re:Zero", idChar: "abc" }] }),
    ).toThrow();
  });
});

describe("pickCharacter", () => {
  const results = [rem, remGaleu, remDeathNote];

  it("prefers the character named exactly as searched, ignoring case and spaces", () => {
    expect(pickCharacter(results, " rem {dn} ")).toBe(remDeathNote);
    expect(pickCharacter(results, "Rem Galeu")).toBe(remGaleu);
  });

  it("falls back to the most relevant result", () => {
    expect(pickCharacter(results, "Remrin")).toBe(rem);
  });

  it("returns null without results", () => {
    expect(pickCharacter([], "Rem")).toBeNull();
  });
});
