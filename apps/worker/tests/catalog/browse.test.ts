import { describe, expect, it } from "vite-plus/test";

import { containsPattern, searchSeries, trigramQuery } from "../../src/catalog/browse.ts";

describe("trigramQuery", () => {
  it("asks for any three letters in a row, each once", () => {
    expect(trigramQuery("nanana")).toBe('"nan" OR "ana"');
  });

  it("quotes what would be query syntax", () => {
    expect(trigramQuery('a"b')).toBe('"a""b"');
  });

  it("composes accents, so each letter counts once", () => {
    expect(trigramQuery("poké")).toBe('"pok" OR "oké"');
  });

  it("has nothing to ask for a shorter search", () => {
    expect(trigramQuery("ai")).toBeNull();
  });
});

describe("containsPattern", () => {
  it("escapes the wildcards", () => {
    expect(containsPattern("5%")).toBe(String.raw`%5\%%`);
  });
});

describe("searchSeries", () => {
  const series = [
    { series: "Dead Air", count: 9 },
    { series: "Air Gear", count: 5 },
    { series: "Pokémon", count: 4 },
    { series: "Air", count: 2 },
  ];

  function found(search: string) {
    return searchSeries(series, search).map((entry) => entry.series);
  }

  it("puts the closest first, then those with most characters", () => {
    expect(found("air")).toEqual(["Air", "Air Gear", "Dead Air"]);
  });

  it("ignores case and accents", () => {
    expect(found("POKEMON")).toEqual(["Pokémon"]);
  });

  it("lists every series without a search", () => {
    expect(found("")).toEqual(series.map((entry) => entry.series));
  });
});
