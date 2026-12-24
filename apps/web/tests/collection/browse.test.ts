import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import type { CollectionView } from "../../src/collection/browse.ts";
import {
  browseCollection,
  countSeries,
  enabledSeries,
  filterByGender,
  filterByKakera,
  filterBySeries,
  seriesFilterFor,
  sortCharacters,
} from "../../src/collection/browse.ts";

function character(
  id: string,
  name: string,
  series: string,
  day: number,
  kakera: number | null = null,
): CollectionCharacter {
  const claimedAt = `2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`;
  return {
    id,
    name,
    uniqueName: name,
    series,
    gender: "female",
    claimedAt,
    imageUrl: null,
    kakera,
    kakeraUpdatedAt: kakera === null ? null : claimedAt,
  };
}

const frieren = character("1", "Frieren", "Sousou no Frieren", 3, 1200);
const fern = character("2", "Fern", "Sousou no Frieren", 5, 450);
const megumin = character("3", "Megumin", "KonoSuba", 1, 800);
const aqua = character("4", "Aqua", "KonoSuba", 4);
const sadayo = character("5", "Sadayo Kawakami", "Persona 5", 2, 60);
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
  hiddenGenders: [],
  kakeraMin: undefined,
  kakeraMax: undefined,
};

describe("filterByGender", () => {
  const kazuma = { ...character("6", "Kazuma", "KonoSuba", 6), gender: "male" as const };
  const unknown = { ...character("7", "Chomusuke", "KonoSuba", 7), gender: null };
  const mixed = [aqua, kazuma, unknown];

  it("keeps everyone while no gender is hidden", () => {
    expect(names(filterByGender(mixed, []))).toEqual(["Aqua", "Kazuma", "Chomusuke"]);
  });

  it("leaves out the hidden genders and the unknown ones", () => {
    expect(names(filterByGender(mixed, ["female"]))).toEqual(["Kazuma"]);
    expect(names(filterByGender(mixed, ["other"]))).toEqual(["Aqua", "Kazuma"]);
    expect(names(browseCollection(mixed, { ...view, hiddenGenders: ["male"] }))).toEqual(["Aqua"]);
  });
});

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

  it("sorts by kakera, most first unless asked otherwise", () => {
    expect(names(sortCharacters(all, "kakera"))).toEqual([
      "Frieren",
      "Megumin",
      "Fern",
      "Sadayo Kawakami",
      "Aqua",
    ]);
    expect(names(sortCharacters(all, "kakera", "asc"))).toEqual([
      "Sadayo Kawakami",
      "Fern",
      "Megumin",
      "Frieren",
      "Aqua",
    ]);
  });

  it("puts characters without a kakera value last either way, by name", () => {
    const unvalued = [character("6", "Zero", "S", 1), character("7", "Alpha", "S", 1)];
    const sorted = [...unvalued, fern, megumin];

    expect(names(sortCharacters(sorted, "kakera"))).toEqual(["Megumin", "Fern", "Alpha", "Zero"]);
    expect(names(sortCharacters(sorted, "kakera", "asc"))).toEqual([
      "Fern",
      "Megumin",
      "Alpha",
      "Zero",
    ]);
  });

  it("breaks kakera ties by name", () => {
    const tied = [character("6", "Zero", "S", 1, 100), character("7", "Alpha", "S", 1, 100)];

    expect(names(sortCharacters(tied, "kakera"))).toEqual(["Zero", "Alpha"]);
    expect(names(sortCharacters(tied, "kakera", "asc"))).toEqual(["Alpha", "Zero"]);
  });
});

describe("filterByKakera", () => {
  const open = { kakeraMin: undefined, kakeraMax: undefined };

  it("keeps everything, even characters without a value, while the range is open", () => {
    expect(filterByKakera(all, open)).toEqual(all);
  });

  it("keeps the values within the range, both ends included", () => {
    expect(names(filterByKakera(all, { kakeraMin: 450, kakeraMax: 800 }))).toEqual([
      "Fern",
      "Megumin",
    ]);
  });

  it("leaves either end open", () => {
    expect(names(filterByKakera(all, { ...open, kakeraMin: 800 }))).toEqual(["Frieren", "Megumin"]);
    expect(names(filterByKakera(all, { ...open, kakeraMax: 450 }))).toEqual([
      "Fern",
      "Sadayo Kawakami",
    ]);
  });

  it("drops characters without a value once a bound is set", () => {
    expect(names(filterByKakera(all, { ...open, kakeraMin: 0 }))).not.toContain("Aqua");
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

describe("browseCollection", () => {
  it("sorts by claim date, newest first, by default", () => {
    expect(names(browseCollection(all, view))).toEqual([
      "Fern",
      "Aqua",
      "Frieren",
      "Sadayo Kawakami",
      "Megumin",
    ]);
  });

  it("takes another default sort, which a search and a chosen sort replace", () => {
    const search = { ...view, query: "fern" };

    expect(browseCollection(all, view, "kakera")).toEqual(sortCharacters(all, "kakera"));
    expect(names(browseCollection(all, search, "kakera"))[0]).toBe("Fern");
    expect(browseCollection(all, { ...view, sort: "name" }, "kakera")).toEqual(
      sortCharacters(all, "name"),
    );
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

  it("filters by series and kakera together", () => {
    expect(
      names(browseCollection(all, { ...view, hiddenSeries: ["KonoSuba"], kakeraMin: 100 })),
    ).toEqual(["Fern", "Frieren"]);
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
