import type {
  BrowseCatalogQuery,
  CatalogSort,
  ClaimedFilter,
  Gender,
} from "@mudae-watcher/api-contract";

import type { SortOrder } from "../collection/browse.ts";
import { defaultOrder } from "../collection/browse.ts";
import { hiddenGendersLabel } from "../collection/genders.ts";

export type CatalogView = {
  search: string;
  sort: CatalogSort | undefined;
  order: SortOrder | undefined;
  series: ReadonlyArray<string>;
  hiddenGenders: ReadonlyArray<Gender>;
  claimed: ClaimedFilter | undefined;
  showMine: boolean;
  start: number;
};

export const INITIAL_VIEW: CatalogView = {
  search: "",
  sort: undefined,
  order: undefined,
  series: [],
  hiddenGenders: [],
  claimed: undefined,
  showMine: true,
  start: 0,
};

export function pageSizeFor(cardSize: number): number {
  return cardSize === 0 ? 84 : 60;
}

export function hidesMine({ claimed, showMine }: Pick<CatalogView, "claimed" | "showMine">) {
  return claimed !== "no" && !showMine;
}

export function toQuery(
  { search, sort, order, series, hiddenGenders, claimed, showMine, start }: CatalogView,
  pageSize: number,
): BrowseCatalogQuery {
  return {
    search,
    claimed,
    mine: hidesMine({ claimed, showMine }) ? "hide" : undefined,
    sort,
    order: order ?? defaultOrder(sort ?? "name"),
    series: [...series],
    hideGender: [...hiddenGenders],
    page: Math.floor(start / pageSize) + 1,
    pageSize,
  };
}

export function activeFilters({
  series,
  hiddenGenders,
  claimed,
  showMine,
}: Pick<CatalogView, "series" | "hiddenGenders" | "claimed" | "showMine">) {
  const withoutMine = hidesMine({ claimed, showMine });
  const parts = [
    claimed && `only ${claimed === "yes" ? "claimed" : "unclaimed"}`,
    withoutMine && "without yours",
    hiddenGendersLabel(hiddenGenders),
    series.length > 0 && `only ${series.length} series`,
  ].filter((part) => typeof part === "string");
  return {
    label: ["Filters", ...parts].join(", "),
    count:
      series.length +
      (hiddenGenders.length > 0 ? 1 : 0) +
      (claimed ? 1 : 0) +
      (withoutMine ? 1 : 0),
  };
}

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

export function claimedPercent(claimed: number, total: number): string {
  const share = total === 0 ? 0 : claimed / total;
  if (share > 0 && share < 0.001) {
    return `<${percent.format(0.001)}`;
  }
  if (share > 0.999 && share < 1) {
    return `>${percent.format(0.999)}`;
  }
  return percent.format(share);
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
