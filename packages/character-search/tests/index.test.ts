import { describe, expect, it } from "vite-plus/test";

import { foldText, searchCharacters } from "../src/index.ts";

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
