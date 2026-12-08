import { describe, expect, test } from "vite-plus/test";

import type { ScrapedCharacter } from "../../src/seed-ndjson-generator/input.ts";
import { buildCatalog } from "../../src/seed-ndjson-generator/rows.ts";

function collect() {
  const warnings: Array<string> = [];
  return { warnings, warn: (message: string) => warnings.push(message) };
}

function character(id: string, name: string, seriesId: string): ScrapedCharacter {
  return { id, name, seriesId, imageUrl: `https://mudae.net/uploads/${id}/a.png` };
}

const series = [
  { id: "1", name: "Overlord" },
  { id: "2", name: "Genshin Impact" },
  { id: "3", name: "Re:Zero" },
];

describe("buildCatalog", () => {
  test("uses a character's name as its unique name", () => {
    const { warnings, warn } = collect();
    expect(buildCatalog([character("10", "Rem", "3")], series, warn)).toEqual([
      {
        characterId: "10",
        name: "Rem",
        uniqueName: "Rem",
        series: "Re:Zero",
        imageUrl: "https://mudae.net/uploads/10/a.png",
      },
    ]);
    expect(warnings).toEqual([]);
  });

  test("tags names shared regardless of ASCII case with the series name", () => {
    const { warnings, warn } = collect();
    const rows = buildCatalog(
      [character("10", "Albedo", "1"), character("11", "ALBEDO", "2")],
      series,
      warn,
    );
    expect(rows.map(({ uniqueName }) => uniqueName)).toEqual([
      "Albedo {Overlord}",
      "ALBEDO {Genshin Impact}",
    ]);
    expect(warnings).toEqual([
      `"Albedo" is shared by 2 characters, stored with their series names as tags, which are not Mudae's unique names: 10 as "Albedo {Overlord}", 11 as "ALBEDO {Genshin Impact}"`,
    ]);
  });

  test("skips a character whose series is missing", () => {
    const { warnings, warn } = collect();
    expect(buildCatalog([character("10", "Rem", "99")], series, warn)).toEqual([]);
    expect(warnings).toEqual(['Character 10 ("Rem") skipped: series 99 is not in the series file']);
  });

  test("keeps the first of a character listed twice", () => {
    const { warnings, warn } = collect();
    const rows = buildCatalog(
      [character("10", "Rem", "3"), character("10", "Remu", "3")],
      series,
      warn,
    );
    expect(rows.map(({ name }) => name)).toEqual(["Rem"]);
    expect(warnings).toEqual(['Character 10 ("Remu") is listed more than once: kept the first']);
  });

  test("keeps the first name of a series listed twice", () => {
    const { warnings, warn } = collect();
    const rows = buildCatalog(
      [character("10", "Rem", "3")],
      [...series, { id: "3", name: "Re:Zero kara" }],
      warn,
    );
    expect(rows.map((row) => row.series)).toEqual(["Re:Zero"]);
    expect(warnings).toEqual([
      'Series 3 is listed as both "Re:Zero" and "Re:Zero kara": kept "Re:Zero"',
    ]);
  });

  test("skips a character whose unique name another already has", () => {
    const { warnings, warn } = collect();
    const rows = buildCatalog(
      [character("10", "Albedo", "1"), character("11", "Albedo", "1")],
      series,
      warn,
    );
    expect(rows.map(({ characterId }) => characterId)).toEqual(["10"]);
    expect(warnings.at(-1)).toBe(
      `Character 11 skipped: its unique name "Albedo {Overlord}" is already character 10's`,
    );
  });
});
