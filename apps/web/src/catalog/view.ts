import type { BrowseCatalogQuery, CatalogSort, ClaimedFilter } from "@mudae-watcher/api-contract";

import type { SortOrder } from "../collection/browse.ts";
import { defaultOrder } from "../collection/browse.ts";

export type CatalogView = {
  search: string;
  sort: CatalogSort | undefined;
  order: SortOrder | undefined;
  series: ReadonlyArray<string>;
  claimed: ClaimedFilter | undefined;
  start: number;
};

export const INITIAL_VIEW: CatalogView = {
  search: "",
  sort: undefined,
  order: undefined,
  series: [],
  claimed: undefined,
  start: 0,
};

export function pageSizeFor(cardSize: number): number {
  return cardSize === 0 ? 84 : 60;
}

export function toQuery(
  { sort, order, series, start, ...view }: CatalogView,
  pageSize: number,
): BrowseCatalogQuery {
  return {
    ...view,
    sort,
    order: order ?? defaultOrder(sort ?? "name"),
    series: [...series],
    page: Math.floor(start / pageSize) + 1,
    pageSize,
  };
}

export function activeFilters({ series, claimed }: Pick<CatalogView, "series" | "claimed">) {
  const parts = [
    claimed && `only ${claimed === "yes" ? "claimed" : "unclaimed"}`,
    series.length > 0 && `only ${series.length} series`,
  ].filter((part) => typeof part === "string");
  return { label: ["Filters", ...parts].join(", "), count: series.length + (claimed ? 1 : 0) };
}

export type PageLink = number | "gap-before" | "gap-after";

export function pageLinks(page: number, pageCount: number): Array<PageLink> {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  if (page <= 4) {
    return [1, 2, 3, 4, 5, "gap-after", pageCount];
  }
  if (page >= pageCount - 3) {
    return [1, "gap-before", pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
  }
  return [1, "gap-before", page - 1, page, page + 1, "gap-after", pageCount];
}
