import type { ScrapedCharacter, ScrapedSeries, Warn } from "./input.ts";

export type CatalogRow = {
  characterId: string;
  name: string;
  uniqueName: string;
  series: string;
  imageUrl: string | null;
};

type NamedCharacter = Omit<CatalogRow, "uniqueName">;

// SQLite's NOCASE, which `unique_name` is compared with, folds ASCII letters only.
export function nocase(value: string): string {
  return value.replaceAll(/[A-Z]/g, (letter) => letter.toLowerCase());
}

function seriesNames(series: ReadonlyArray<ScrapedSeries>, warn: Warn): Map<string, string> {
  const names = new Map<string, string>();
  for (const { id, name } of series) {
    const existing = names.get(id);
    if (existing === undefined) {
      names.set(id, name);
    } else if (existing !== name) {
      warn(`Series ${id} is listed as both "${existing}" and "${name}": kept "${existing}"`);
    }
  }
  return names;
}

function withSeries(
  characters: ReadonlyArray<ScrapedCharacter>,
  names: ReadonlyMap<string, string>,
  warn: Warn,
): Array<NamedCharacter> {
  const seen = new Set<string>();
  const result: Array<NamedCharacter> = [];
  for (const character of characters) {
    const label = `Character ${character.id} ("${character.name}")`;
    const series = names.get(character.seriesId);
    if (seen.has(character.id)) {
      warn(`${label} is listed more than once: kept the first`);
    } else if (series === undefined) {
      warn(`${label} skipped: series ${character.seriesId} is not in the series file`);
    } else {
      seen.add(character.id);
      result.push({
        characterId: character.id,
        name: character.name,
        series,
        imageUrl: character.imageUrl,
      });
    }
  }
  return result;
}

function groupByName(
  characters: ReadonlyArray<NamedCharacter>,
): Map<string, Array<NamedCharacter>> {
  const groups = new Map<string, Array<NamedCharacter>>();
  for (const character of characters) {
    const key = nocase(character.name);
    groups.set(key, [...(groups.get(key) ?? []), character]);
  }
  return groups;
}

function withUniqueNames(characters: ReadonlyArray<NamedCharacter>, warn: Warn): Array<CatalogRow> {
  const groups = groupByName(characters);
  for (const group of groups.values()) {
    if (group.length > 1) {
      const names = group.map(
        ({ characterId, name, series }) => `${characterId} as "${name} {${series}}"`,
      );
      warn(
        `"${group[0]?.name}" is shared by ${group.length} characters, stored with their series names as tags, which are not Mudae's unique names: ${names.join(", ")}`,
      );
    }
  }

  const taken = new Map<string, string>();
  const rows: Array<CatalogRow> = [];
  for (const character of characters) {
    const shared = (groups.get(nocase(character.name))?.length ?? 0) > 1;
    const uniqueName = shared ? `${character.name} {${character.series}}` : character.name;
    const owner = taken.get(nocase(uniqueName));
    if (owner === undefined) {
      taken.set(nocase(uniqueName), character.characterId);
      rows.push({ ...character, uniqueName });
    } else {
      warn(
        `Character ${character.characterId} skipped: its unique name "${uniqueName}" is already character ${owner}'s`,
      );
    }
  }
  return rows;
}

export function buildCatalog(
  characters: ReadonlyArray<ScrapedCharacter>,
  series: ReadonlyArray<ScrapedSeries>,
  warn: Warn,
): Array<CatalogRow> {
  return withUniqueNames(withSeries(characters, seriesNames(series, warn), warn), warn);
}
