import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import Fuse from "fuse.js";

export const SORT_KEYS = ["name", "series", "claimed"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const DEFAULT_SORT: SortKey = "name";

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export type CollectionView = {
  query: string;
  // Without one, a search lists its best matches first and everything else is by name.
  sort: SortKey | undefined;
  order: SortOrder | undefined;
  onlySeries: ReadonlyArray<string>;
  hiddenSeries: ReadonlyArray<string>;
};

export type SeriesCount = { series: string; count: number };

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const fuseOptions = {
  keys: [
    { name: "name", weight: 2 },
    { name: "series", weight: 1 },
  ],
  threshold: 0.35,
  ignoreLocation: true,
  ignoreDiacritics: true,
};

export function defaultOrder(sort: SortKey): SortOrder {
  return sort === "claimed" ? "desc" : "asc";
}

function compareBy(sort: SortKey, a: CollectionCharacter, b: CollectionCharacter): number {
  switch (sort) {
    case "name": {
      return collator.compare(a.name, b.name) || collator.compare(a.series, b.series);
    }
    case "series": {
      return collator.compare(a.series, b.series) || collator.compare(a.name, b.name);
    }
    case "claimed": {
      return a.claimedAt.localeCompare(b.claimedAt) || collator.compare(a.name, b.name);
    }
  }
}

export function sortCharacters(
  characters: ReadonlyArray<CollectionCharacter>,
  sort: SortKey,
  order: SortOrder = defaultOrder(sort),
): Array<CollectionCharacter> {
  const direction = order === "asc" ? 1 : -1;
  return characters.toSorted(
    (a, b) => direction * compareBy(sort, a, b) || a.id.localeCompare(b.id),
  );
}

export function filterBySeries(
  characters: ReadonlyArray<CollectionCharacter>,
  onlySeries: ReadonlyArray<string>,
  hiddenSeries: ReadonlyArray<string>,
): Array<CollectionCharacter> {
  const only = new Set(onlySeries);
  const hidden = new Set(hiddenSeries);
  return characters.filter(
    ({ series }) => (only.size === 0 || only.has(series)) && !hidden.has(series),
  );
}

// Fuzzy, typo-tolerant search over names and series, best matches first; names weigh more.
export function searchCharacters(
  characters: ReadonlyArray<CollectionCharacter>,
  query: string,
): Array<CollectionCharacter> {
  return new Fuse(characters, fuseOptions).search(query).map(({ item }) => item);
}

export function browseCollection(
  characters: ReadonlyArray<CollectionCharacter>,
  view: CollectionView,
): Array<CollectionCharacter> {
  const filtered = filterBySeries(characters, view.onlySeries, view.hiddenSeries);
  const query = view.query.trim();
  if (!query) {
    return sortCharacters(filtered, view.sort ?? DEFAULT_SORT, view.order);
  }
  const matches = searchCharacters(filtered, query);
  return view.sort ? sortCharacters(matches, view.sort, view.order) : matches;
}

export function enabledSeries(
  allSeries: ReadonlyArray<string>,
  onlySeries: ReadonlyArray<string>,
  hiddenSeries: ReadonlyArray<string>,
): Set<string> {
  const only = new Set(onlySeries);
  const hidden = new Set(hiddenSeries);
  return new Set(
    allSeries.filter((series) => (only.size === 0 || only.has(series)) && !hidden.has(series)),
  );
}

// The shorter way to write a selection of series down: the ones shown, or the ones hidden.
export function seriesFilterFor(
  allSeries: ReadonlyArray<string>,
  enabled: ReadonlySet<string>,
): Pick<CollectionView, "onlySeries" | "hiddenSeries"> {
  const shown = allSeries.filter((series) => enabled.has(series));
  const hidden = allSeries.filter((series) => !enabled.has(series));
  if (shown.length > 0 && shown.length < hidden.length) {
    return { onlySeries: shown, hiddenSeries: [] };
  }
  return { onlySeries: [], hiddenSeries: hidden };
}

// Every series in the collection, the most collected first.
export function countSeries(characters: ReadonlyArray<CollectionCharacter>): Array<SeriesCount> {
  const counts = new Map<string, number>();
  for (const { series } of characters) {
    counts.set(series, (counts.get(series) ?? 0) + 1);
  }
  return Array.from(counts, ([series, count]) => ({ series, count })).sort(
    (a, b) => b.count - a.count || collator.compare(a.series, b.series),
  );
}
