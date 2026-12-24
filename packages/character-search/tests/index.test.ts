import { describe, expect, it } from "vite-plus/test";

import { foldText, matchesWord, searchCharacters, searchWords } from "../src/index.ts";

const characters = [
  { name: "Megumin", series: "KonoSuba" },
  { name: "Aqua", series: "KonoSuba" },
  { name: "Frieren", series: "Sousou no Frieren" },
  { name: "Sadayo Kawakami", series: "Persona 5" },
  { name: "Émilia", series: "Re:Zero" },
];

function found(query: string) {
  return searchCharacters(characters, query).map(({ name }) => name);
}

describe("searchCharacters", () => {
  it("finds characters by name, despite typos", () => {
    expect(found("frieren")[0]).toBe("Frieren");
    expect(found("megmin")).toEqual(["Megumin"]);
  });

  it("finds characters by series in the same search", () => {
    expect(found("konosuba").toSorted()).toEqual(["Aqua", "Megumin"]);
  });

  it("matches anywhere in a name, ignoring case and accents", () => {
    expect(found("kawakami")).toEqual(["Sadayo Kawakami"]);
    expect(found("emilia")).toEqual(["Émilia"]);
  });

  it("finds nothing for an unrelated query", () => {
    expect(found("zzzzzz")).toEqual([]);
  });
});

describe("foldText", () => {
  it("ignores case and accents", () => {
    expect(foldText("Pokémon")).toBe("pokemon");
  });
});

describe("searchWords", () => {
  it("splits a search into its different words", () => {
    expect(searchWords("  Rem  Pokémon rem ")).toEqual(["rem", "pokemon"]);
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("matchesWord", () => {
  it("finds a word anywhere, and one of a letter or two only at the start", () => {
    expect(matchesWord("Hatsune Miku", "miku")).toBe(true);
    expect(matchesWord("Émilia", "em")).toBe(true);
    expect(matchesWord("Rem", "em")).toBe(false);
  });
});
