import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { CollectionView } from "../../src/collection/browse.ts";
import {
  browseCollection,
  countSeries,
  enabledSeries,
  filterBySeries,
  searchCharacters,
  seriesFilterFor,
  sortCharacters,
} from "../../src/collection/browse.ts";

function character(id: string, name: string, series: string, day: number): CollectionCharacter {
  return {
    id,
    name,
    series,
    claimedAt: `2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`,
    imageUrl: null,
  };
}

const frieren = character("1", "Frieren", "Sousou no Frieren", 3);
const fern = character("2", "Fern", "Sousou no Frieren", 5);
const megumin = character("3", "Megumin", "KonoSuba", 1);
const aqua = character("4", "Aqua", "KonoSuba", 4);
const sadayo = character("5", "Sadayo Kawakami", "Persona 5", 2);
const all = [frieren, fern, megumin, aqua, sadayo];

function names(characters: ReadonlyArray<CollectionCharacter>) {
  return characters.map(({ name }) => name);
}

const view: CollectionView = {
  query: "",
  sort: undefined,
  order: undefined,
  onlySeries: [],
  hiddenSeries: [],
};

describe("sortCharacters", () => {
  it("sorts by name, A to Z or Z to A", () => {
    expect(names(sortCharacters(all, "name"))).toEqual([
      "Aqua",
      "Fern",
      "Frieren",
      "Megumin",
      "Sadayo Kawakami",
    ]);
    expect(names(sortCharacters(all, "name", "desc"))).toEqual([
      "Sadayo Kawakami",
      "Megumin",
      "Frieren",
      "Fern",
      "Aqua",
    ]);
  });

  it("sorts by series, then by name within a series", () => {
    expect(names(sortCharacters(all, "series"))).toEqual([
      "Aqua",
      "Megumin",
      "Sadayo Kawakami",
      "Fern",
      "Frieren",
    ]);
    expect(names(sortCharacters(all, "series", "desc"))).toEqual([
      "Frieren",
      "Fern",
      "Sadayo Kawakami",
      "Megumin",
      "Aqua",
    ]);
  });

  it("sorts by claim date, newest first unless asked otherwise", () => {
    expect(names(sortCharacters(all, "claimed"))).toEqual([
      "Fern",
      "Aqua",
      "Frieren",
      "Sadayo Kawakami",
      "Megumin",
    ]);
    expect(names(sortCharacters(all, "claimed", "asc"))).toEqual([
      "Megumin",
      "Sadayo Kawakami",
      "Frieren",
      "Aqua",
      "Fern",
    ]);
  });

  it("ignores case and accents and orders numbers naturally", () => {
    const sorted = sortCharacters(
      [
        character("6", "émilia", "S", 1),
        character("7", "Echidna", "S", 1),
        character("8", "Unit 10", "S", 1),
        character("9", "Unit 9", "S", 1),
      ],
      "name",
    );

    expect(names(sorted)).toEqual(["Echidna", "émilia", "Unit 9", "Unit 10"]);
  });
});

describe("filterBySeries", () => {
  it("keeps only the chosen series", () => {
    expect(names(filterBySeries(all, ["KonoSuba", "Persona 5"], []))).toEqual([
      "Megumin",
      "Aqua",
      "Sadayo Kawakami",
    ]);
  });

  it("hides series", () => {
    expect(names(filterBySeries(all, [], ["Sousou no Frieren"]))).toEqual([
      "Megumin",
      "Aqua",
      "Sadayo Kawakami",
    ]);
  });

  it("hides a series even when it is also chosen", () => {
    expect(names(filterBySeries(all, ["KonoSuba"], ["KonoSuba"]))).toEqual([]);
  });
});

describe("searchCharacters", () => {
  it("finds characters by name, despite typos", () => {
    expect(names(searchCharacters(all, "frieren"))[0]).toBe("Frieren");
    expect(names(searchCharacters(all, "megmin"))).toEqual(["Megumin"]);
  });

  it("finds characters by series in the same search", () => {
    expect(names(searchCharacters(all, "konosuba")).toSorted()).toEqual(["Aqua", "Megumin"]);
  });

  it("matches anywhere in a name, ignoring case and accents", () => {
    expect(names(searchCharacters(all, "kawakami"))).toEqual(["Sadayo Kawakami"]);
    expect(names(searchCharacters([character("6", "Émilia", "Re:Zero", 1)], "emilia"))).toEqual([
      "Émilia",
    ]);
  });

  it("finds nothing for an unrelated query", () => {
    expect(searchCharacters(all, "zzzzzz")).toEqual([]);
  });
});

describe("browseCollection", () => {
  it("sorts by name by default", () => {
    expect(names(browseCollection(all, view))).toEqual([
      "Aqua",
      "Fern",
      "Frieren",
      "Megumin",
      "Sadayo Kawakami",
    ]);
  });

  it("lists a search's best matches first unless a sort is chosen", () => {
    const search = { ...view, query: "fern" };

    expect(names(browseCollection(all, search))[0]).toBe("Fern");
    expect(names(browseCollection(all, { ...search, query: "sousou", sort: "name" }))).toEqual([
      "Fern",
      "Frieren",
    ]);
  });

  it("searches only the series the filters keep", () => {
    expect(
      names(
        browseCollection(all, { ...view, query: "frieren", hiddenSeries: ["Sousou no Frieren"] }),
      ),
    ).toEqual([]);
  });

  it("ignores a blank search", () => {
    expect(browseCollection(all, { ...view, query: "   " })).toHaveLength(all.length);
  });
});

describe("countSeries", () => {
  it("counts each series, the most collected first, then by name", () => {
    expect(countSeries(all)).toEqual([
      { series: "KonoSuba", count: 2 },
      { series: "Sousou no Frieren", count: 2 },
      { series: "Persona 5", count: 1 },
    ]);
  });
});

describe("series selection", () => {
  const series = ["A", "B", "C", "D", "E"];

  it("enables every series without filters", () => {
    expect([...enabledSeries(series, [], [])]).toEqual(series);
  });

  it("writes down the hidden series when most are shown", () => {
    expect(seriesFilterFor(series, new Set(["A", "B", "C", "D"]))).toEqual({
      onlySeries: [],
      hiddenSeries: ["E"],
    });
  });

  it("writes down the shown series when most are hidden", () => {
    expect(seriesFilterFor(series, new Set(["B"]))).toEqual({
      onlySeries: ["B"],
      hiddenSeries: [],
    });
  });

  it("writes nothing down when every series is shown", () => {
    expect(seriesFilterFor(series, new Set(series))).toEqual({ onlySeries: [], hiddenSeries: [] });
  });

  it("hides every series when none is enabled", () => {
    expect(seriesFilterFor(series, new Set())).toEqual({ onlySeries: [], hiddenSeries: series });
  });

  it("reads back what it wrote", () => {
    const enabled = new Set(["A", "C"]);
    const { onlySeries, hiddenSeries } = seriesFilterFor(series, enabled);

    expect(enabledSeries(series, onlySeries, hiddenSeries)).toEqual(enabled);
  });
});
