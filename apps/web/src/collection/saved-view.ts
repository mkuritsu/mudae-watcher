import { z } from "zod";

import type { SortKey, SortOrder } from "./browse.ts";
import { SORT_KEYS, SORT_ORDERS } from "./browse.ts";

// The sort and series filters as the URL holds them. The sort is shared by every server; series
// filters belong to one server.
export type SavedView = {
  sort?: SortKey | undefined;
  order?: SortOrder | undefined;
  series?: Array<string> | undefined;
  hide?: Array<string> | undefined;
};

const SavedSort = z.object({
  sort: z.enum(SORT_KEYS).optional(),
  order: z.enum(SORT_ORDERS).optional(),
});

const SavedSeries = z.object({
  series: z.array(z.string()).optional(),
  hide: z.array(z.string()).optional(),
});

const SORT_STORAGE_KEY = "mudae-watcher:collection-sort";

function seriesStorageKey(guildId: string) {
  return `mudae-watcher:collection-series:${guildId}`;
}

function definedOnly({ sort, order, series, hide }: SavedView): SavedView {
  return {
    ...(sort && { sort }),
    ...(order && { order }),
    ...(series && { series }),
    ...(hide && { hide }),
  };
}

function read(key: string, schema: typeof SavedSort | typeof SavedSeries): SavedView {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return {};
    }
    const value: unknown = JSON.parse(raw);
    const parsed = schema.safeParse(value);
    return parsed.success ? definedOnly(parsed.data) : {};
  } catch {
    return {};
  }
}

function write(key: string, view: SavedView) {
  const saved = definedOnly(view);
  try {
    if (Object.keys(saved).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(saved));
    }
  } catch (error: unknown) {
    // Storage can be blocked or full; the view still works from the URL.
    console.error("Could not save the collection view:", error);
  }
}

// The saved sort and series filters that `search` does not set itself.
export function restoreView(guildId: string, search: SavedView): SavedView {
  const hasSort = search.sort !== undefined || search.order !== undefined;
  const hasSeries = search.series !== undefined || search.hide !== undefined;
  const restored: SavedView = {};
  if (!hasSort) {
    Object.assign(restored, read(SORT_STORAGE_KEY, SavedSort));
  }
  if (!hasSeries) {
    Object.assign(restored, read(seriesStorageKey(guildId), SavedSeries));
  }
  return restored;
}

export function saveView(guildId: string, view: SavedView) {
  write(SORT_STORAGE_KEY, { sort: view.sort, order: view.order });
  write(seriesStorageKey(guildId), { series: view.series, hide: view.hide });
}

export function isEmptyView(view: SavedView) {
  return Object.keys(view).length === 0;
}
