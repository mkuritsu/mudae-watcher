import { z } from "zod";

import type { SortKey, SortOrder } from "./browse.ts";
import { SORT_KEYS, SORT_ORDERS } from "./browse.ts";

// The sort and series filters as the URL holds them, saved for each collection (a member of a
// server) on its own.
export type SavedView = {
  sort?: SortKey | undefined;
  order?: SortOrder | undefined;
  series?: Array<string> | undefined;
  hide?: Array<string> | undefined;
};

const StoredView = z.object({
  sort: z.enum(SORT_KEYS).optional(),
  order: z.enum(SORT_ORDERS).optional(),
  series: z.array(z.string()).optional(),
  hide: z.array(z.string()).optional(),
});

function storageKey(guildId: string, userId: string) {
  return `mudae-watcher:collection-view:${guildId}:${userId}`;
}

function definedOnly({ sort, order, series, hide }: SavedView): SavedView {
  return {
    ...(sort && { sort }),
    ...(order && { order }),
    ...(series && { series }),
    ...(hide && { hide }),
  };
}

function read(key: string): SavedView {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return {};
    }
    const value: unknown = JSON.parse(raw);
    const parsed = StoredView.safeParse(value);
    return parsed.success ? definedOnly(parsed.data) : {};
  } catch {
    return {};
  }
}

// The saved sort and series filters of a member's collection that `search` does not set itself.
export function restoreView(guildId: string, userId: string, search: SavedView): SavedView {
  const { sort, order, series, hide } = read(storageKey(guildId, userId));
  const hasSort = search.sort !== undefined || search.order !== undefined;
  const hasSeries = search.series !== undefined || search.hide !== undefined;
  return definedOnly({
    ...(!hasSort && { sort, order }),
    ...(!hasSeries && { series, hide }),
  });
}

export function saveView(guildId: string, userId: string, view: SavedView) {
  const key = storageKey(guildId, userId);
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

export function isEmptyView(view: SavedView) {
  return Object.keys(view).length === 0;
}
