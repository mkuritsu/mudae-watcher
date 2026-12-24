import type { BrowseCatalogQuery } from "@mudae-watcher/api-contract";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import type { CatalogCharacter, CharacterFilter, SortValues } from "../../src/catalog/catalog.ts";

let catalogCount = 0;
let stub: ReturnType<typeof env.CATALOG.getByName>;

function character(characterId: string, name: string, series: string): CatalogCharacter {
  return {
    characterId,
    name,
    uniqueName: `${name} {${characterId}}`,
    series,
    gender: "female",
    imageUrl: "https://mudae.net/uploads/1/a.png",
  };
}

async function browse(query: Partial<BrowseCatalogQuery> = {}, filter?: CharacterFilter) {
  const { characters, total } = await stub.browse(
    { search: "", order: "asc", series: [], hideGender: [], page: 1, pageSize: 60, ...query },
    filter,
  );
  return { names: characters.map(({ name }) => name), total };
}

beforeEach(async () => {
  catalogCount += 1;
  stub = env.CATALOG.getByName(`catalog-${catalogCount}`);
  await stub.upsertCharacters([
    character("1", "Rem", "Re:Zero"),
    character("2", "Emilia", "Re:Zero"),
    character("3", "Hatsune Miku", "VOCALOID"),
    character("4", "Pokémon Trainer", "Pokémon Stadium"),
    character("5", "ai", "Air"),
  ]);
});

describe("browse", () => {
  it("lists every character by name, ignoring case", async () => {
    expect(await browse()).toEqual({
      names: ["ai", "Emilia", "Hatsune Miku", "Pokémon Trainer", "Rem"],
      total: 5,
    });
  });

  it("sorts by series, either way", async () => {
    expect((await browse({ sort: "series", order: "desc" })).names).toEqual([
      "Hatsune Miku",
      "Rem",
      "Emilia",
      "Pokémon Trainer",
      "ai",
    ]);
  });

  it("only lists the series wanted, also in a search", async () => {
    expect(await browse({ series: ["Re:Zero", "Air"] })).toEqual({
      names: ["ai", "Emilia", "Rem"],
      total: 3,
    });
    expect(await browse({ series: ["VOCALOID"], search: "rem" })).toEqual({ names: [], total: 0 });
  });

  it("keeps only some characters, or only the others", async () => {
    const only: CharacterFilter = { ids: ["1", "3"], keep: "only" };
    const others: CharacterFilter = { ids: ["1", "3"], keep: "others" };

    expect(await browse({}, only)).toEqual({ names: ["Hatsune Miku", "Rem"], total: 2 });
    expect(await browse({}, others)).toEqual({
      names: ["ai", "Emilia", "Pokémon Trainer"],
      total: 3,
    });
    expect(await browse({ series: ["Re:Zero"] }, others)).toEqual({ names: ["Emilia"], total: 1 });
    expect((await browse({ search: "re:zero" })).total).toBe(2);
    expect((await browse({ search: "re:zero" }, only)).names).toEqual(["Rem"]);
    expect((await browse({ search: "re" }, others)).names).toEqual(["Emilia"]);
    expect((await browse({}, { ids: [], keep: "only" })).total).toBe(0);
    expect((await browse({}, { ids: [], keep: "others" })).total).toBe(5);
  });

  it("leaves out the genders hidden, and the unknown ones with them", async () => {
    await stub.upsertCharacters([
      { ...character("2", "Emilia", "Re:Zero"), gender: "male" },
      { ...character("3", "Hatsune Miku", "VOCALOID"), gender: "other" },
      { ...character("4", "Pokémon Trainer", "Pokémon Stadium"), gender: null },
    ]);

    expect((await browse()).total).toBe(5);
    expect(await browse({ hideGender: ["male"] })).toEqual({
      names: ["ai", "Hatsune Miku", "Rem"],
      total: 3,
    });
    expect(await browse({ hideGender: ["female", "other"] })).toEqual({
      names: ["Emilia"],
      total: 1,
    });
    expect(await browse({ hideGender: ["female", "male", "other"] })).toEqual({
      names: [],
      total: 0,
    });
    const reZero = { series: ["Re:Zero"] };
    expect((await browse(reZero)).total).toBe(2);
    expect(await browse({ ...reZero, hideGender: ["male"] })).toEqual({ names: ["Rem"], total: 1 });
    expect((await browse({ search: "re:zero" })).total).toBe(2);
    expect((await browse({ search: "re:zero", hideGender: ["female"] })).names).toEqual(["Emilia"]);
    expect(await browse({ hideGender: ["other"] }, { ids: ["1", "4"], keep: "others" })).toEqual({
      names: ["ai", "Emilia"],
      total: 2,
    });
  });

  it("counts each gender's characters and those claimed", async () => {
    await stub.upsertCharacters([
      { ...character("2", "Emilia", "Re:Zero"), gender: "male" },
      { ...character("3", "Hatsune Miku", "VOCALOID"), gender: "other" },
      { ...character("4", "Pokémon Trainer", "Pokémon Stadium"), gender: null },
    ]);
    const count = async (query: Partial<BrowseCatalogQuery>, filter?: CharacterFilter) => {
      const { total, claimed, genders } = await stub.browse(
        { search: "", order: "asc", series: [], hideGender: [], page: 1, pageSize: 1, ...query },
        filter,
        undefined,
        ["1", "2", "4"],
      );
      return [
        [total, claimed],
        ...genders.map((gender) => [gender.gender, gender.total, gender.claimed]),
      ];
    };
    const reZero = [
      [2, 2],
      ["female", 1, 1],
      ["male", 1, 1],
      ["other", 0, 0],
    ];

    expect(await count({})).toEqual([
      [5, 3],
      ["female", 2, 1],
      ["male", 1, 1],
      ["other", 1, 0],
    ]);
    expect(await count({ series: ["Re:Zero"] })).toEqual(reZero);
    expect(await count({ search: "re:zero" })).toEqual(reZero);
    expect(await count({}, { ids: ["1", "4"], keep: "others" })).toEqual([
      [3, 1],
      ["female", 1, 0],
      ["male", 1, 1],
      ["other", 1, 0],
    ]);
  });

  it("sorts by kakera either way, the characters without a value last by name", async () => {
    const kakera: SortValues = new Map([
      ["1", 900],
      ["2", 50],
      ["4", 300],
    ]);
    const sorted = async (query: Partial<BrowseCatalogQuery>) => {
      const page = await stub.browse(
        {
          search: "",
          order: "desc",
          series: [],
          hideGender: [],
          page: 1,
          pageSize: 60,
          sort: "kakera",
          ...query,
        },
        undefined,
        kakera,
      );
      return page.characters.map(({ name }) => name);
    };
    const highest = ["Rem", "Pokémon Trainer", "Emilia", "ai", "Hatsune Miku"];

    expect(await sorted({})).toEqual(highest);
    expect(await sorted({ order: "asc" })).toEqual([
      "Emilia",
      "Pokémon Trainer",
      "Rem",
      "ai",
      "Hatsune Miku",
    ]);
    expect(await sorted({ pageSize: 2 })).toEqual(highest.slice(0, 2));
    expect(await sorted({ pageSize: 2, page: 2 })).toEqual(highest.slice(2, 4));
    expect(await sorted({ pageSize: 2, page: 3 })).toEqual(highest.slice(4));
    expect(await sorted({ series: ["Re:Zero", "Air"] })).toEqual(["Rem", "Emilia", "ai"]);
    expect(await sorted({ search: "re:zero", order: "asc" })).toEqual(["Emilia", "Rem"]);
  });

  it("searches names and series, forgiving typos and accents", async () => {
    expect((await browse({ search: "hatsune mikku" })).names).toEqual(["Hatsune Miku"]);
    expect((await browse({ search: "re:zero" })).names.toSorted()).toEqual(["Emilia", "Rem"]);
    expect((await browse({ search: "pokemon" })).names).toEqual(["Pokémon Trainer"]);
  });

  it("searches for fewer than three letters", async () => {
    expect((await browse({ search: "ai" })).names).toContain("ai");
    expect((await browse({ search: "%" })).names).toEqual([]);
  });

  it("sorts the matches of a search", async () => {
    expect((await browse({ search: "re:zero", sort: "name", order: "desc" })).names).toEqual([
      "Rem",
      "Emilia",
    ]);
  });

  it("finds a character by its new name once renamed", async () => {
    await stub.upsertCharacters([character("1", "Ram", "Re:Zero")]);

    expect((await browse({ search: "ram" })).names).toContain("Ram");
    expect((await browse()).names).not.toContain("Rem");
  });

  it("lists and counts characters added after a page was already asked for", async () => {
    const queries = [{}, { series: ["Re:Zero"] }, { search: "re:zero" }];
    const totals = () => Promise.all(queries.map(async (query) => (await browse(query)).total));
    expect(await totals()).toEqual([5, 2, 2]);
    expect(await totals()).toEqual([5, 2, 2]);

    await stub.upsertCharacters([character("6", "Ram", "Re:Zero")]);

    expect(await totals()).toEqual([6, 3, 3]);
  });

  it("finds the characters with each word in their name or series", async () => {
    expect(await stub.findIdsByWords(["pokemon", "zero", "em", "ai", '"'])).toEqual([
      ["4"],
      ["1", "2"],
      ["2"],
      ["5"],
      [],
    ]);
  });

  it("keeps the count when an import's batch fails", async () => {
    await browse();
    const taken = { ...character("7", "Other", "Air"), uniqueName: "Rem {1}" };

    await runInDurableObject(stub, (catalog) => {
      expect(() => {
        catalog.upsertCharacters([character("6", "Ram", "Re:Zero"), taken]);
      }).toThrow(/UNIQUE/);
    });

    expect((await browse()).total).toBe(5);
  });

  it("splits the list and a search's matches into pages", async () => {
    const names = ["Many 0", "Many 1", "Many 2", "Many 3", "Many 4"];
    await stub.upsertCharacters(names.map((name) => character(name, name, "Many")));
    const last = { names: ["Many 4"], total: 5 };

    expect((await browse({ series: ["Many"], pageSize: 2 })).names).toEqual(["Many 0", "Many 1"]);
    expect(await browse({ series: ["Many"], page: 3, pageSize: 2 })).toEqual(last);
    expect(await browse({ search: "many", sort: "name", page: 3, pageSize: 2 })).toEqual(last);
    expect((await browse({ series: ["Many"], page: 4, pageSize: 2 })).names).toEqual([]);
  });
});

describe("gender", () => {
  it("is updated by importing the character again", async () => {
    await stub.upsertCharacters([{ ...character("1", "Rem", "Re:Zero"), gender: "other" }]);

    expect((await stub.getCharacter("1"))?.gender).toBe("other");
    expect((await stub.getCharacter("2"))?.gender).toBe("female");
  });
});

describe("findSeries", () => {
  it("counts each series' characters, most first", async () => {
    expect(await stub.findSeries("")).toEqual({
      series: [
        { series: "Re:Zero", count: 2 },
        { series: "Air", count: 1 },
        { series: "Pokémon Stadium", count: 1 },
        { series: "VOCALOID", count: 1 },
      ],
      total: 4,
    });
  });

  it("counts again once characters are added", async () => {
    await stub.findSeries("");
    await stub.upsertCharacters([character("6", "Ram", "Re:Zero")]);

    expect((await stub.findSeries("zero")).series).toEqual([{ series: "Re:Zero", count: 3 }]);
  });
});
