import type { CatalogSort, CollectionCharacter, Gender } from "@mudae-watcher/api-contract";
import { searchCharacters } from "@mudae-watcher/character-search";

export const SORT_KEYS = ["name", "series", "claimed", "kakera"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const DEFAULT_SORT: SortKey = "claimed";

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export type CollectionView = {
  query: string;
  // Without one, a search lists its best matches first and everything else is by name.
  sort: SortKey | undefined;
  order: SortOrder | undefined;
  onlySeries: ReadonlyArray<string>;
  hiddenSeries: ReadonlyArray<string>;
  hiddenGenders: ReadonlyArray<Gender>;
} & KakeraRange;

// Either bound left out is open. A range with either bound shows only characters with a value.
export type KakeraRange = {
  kakeraMin: number | undefined;
  kakeraMax: number | undefined;
};

export type SeriesCount = { series: string; count: number };

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function defaultOrder(sort: SortKey | CatalogSort): SortOrder {
  return sort === "claimed" || sort === "kakera" ? "desc" : "asc";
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
    case "kakera": {
      return (a.kakera ?? 0) - (b.kakera ?? 0) || collator.compare(a.name, b.name);
    }
  }
}

// Characters without a kakera value come last whichever way kakera is sorted, by name.
function compareUnvalued(a: CollectionCharacter, b: CollectionCharacter): number | null {
  if (a.kakera !== null && b.kakera !== null) {
    return null;
  }
  return (
    Number(a.kakera === null) - Number(b.kakera === null) ||
    compareBy("name", a, b) ||
    a.id.localeCompare(b.id)
  );
}

export function sortCharacters(
  characters: ReadonlyArray<CollectionCharacter>,
  sort: SortKey,
  order: SortOrder = defaultOrder(sort),
): Array<CollectionCharacter> {
  const direction = order === "asc" ? 1 : -1;
  return characters.toSorted(
    (a, b) =>
      (sort === "kakera" ? compareUnvalued(a, b) : null) ??
      (direction * compareBy(sort, a, b) || a.id.localeCompare(b.id)),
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

// Hiding any gender also hides the characters whose gender is unknown.
export function filterByGender(
  characters: ReadonlyArray<CollectionCharacter>,
  hiddenGenders: ReadonlyArray<Gender>,
): Array<CollectionCharacter> {
  return characters.filter(
    ({ gender }) =>
      hiddenGenders.length === 0 || (gender !== null && !hiddenGenders.includes(gender)),
  );
}

export function isKakeraFiltered({ kakeraMin, kakeraMax }: KakeraRange): boolean {
  return kakeraMin !== undefined || kakeraMax !== undefined;
}

export function inKakeraRange(kakera: number | null, range: KakeraRange): boolean {
  if (!isKakeraFiltered(range)) {
    return true;
  }
  return (
    kakera !== null &&
    kakera >= (range.kakeraMin ?? 0) &&
    kakera <= (range.kakeraMax ?? Number.POSITIVE_INFINITY)
  );
}

export function filterByKakera(
  characters: ReadonlyArray<CollectionCharacter>,
  range: KakeraRange,
): Array<CollectionCharacter> {
  return characters.filter(({ kakera }) => inKakeraRange(kakera, range));
}

export function browseCollection(
  characters: ReadonlyArray<CollectionCharacter>,
  view: CollectionView,
  defaultSort: SortKey = DEFAULT_SORT,
): Array<CollectionCharacter> {
  const filtered = filterByKakera(
    filterByGender(
      filterBySeries(characters, view.onlySeries, view.hiddenSeries),
      view.hiddenGenders,
    ),
    view,
  );
  const query = view.query.trim();
  if (!query) {
    return sortCharacters(filtered, view.sort ?? defaultSort, view.order);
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
