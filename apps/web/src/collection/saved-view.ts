import type { Gender } from "@mudae-watcher/api-contract";
import { GENDERS } from "@mudae-watcher/api-contract";
import { z } from "zod";

import { readSettings } from "../settings.ts";
import type { SortKey, SortOrder } from "./browse.ts";
import { SORT_KEYS, SORT_ORDERS } from "./browse.ts";

// The sort, series, gender and kakera filters, saved for each collection (a member of a server) on its own.
export type SavedView = {
  sort?: SortKey | undefined;
  order?: SortOrder | undefined;
  series?: Array<string> | undefined;
  hide?: Array<string> | undefined;
  hideGenders?: Array<Gender> | undefined;
  kmin?: number | undefined;
  kmax?: number | undefined;
};

const kakeraBound = z.int().min(0).optional();

const StoredView = z.object({
  sort: z.enum(SORT_KEYS).optional(),
  order: z.enum(SORT_ORDERS).optional(),
  series: z.array(z.string()).optional(),
  hide: z.array(z.string()).optional(),
  hideGenders: z.array(z.enum(GENDERS)).optional(),
  kmin: kakeraBound,
  kmax: kakeraBound,
});

const STORAGE_PREFIX = "mudae-watcher:collection-view:";

function storageKey(guildId: string, userId: string) {
  return `${STORAGE_PREFIX}${guildId}:${userId}`;
}

function definedOnly({ sort, order, series, hide, hideGenders, kmin, kmax }: SavedView): SavedView {
  return {
    ...(sort && { sort }),
    ...(order && { order }),
    ...(series && { series }),
    ...(hide && { hide }),
    ...(hideGenders && { hideGenders }),
    ...(kmin !== undefined && { kmin }),
    ...(kmax !== undefined && { kmax }),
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

export function restoreView(guildId: string, userId: string): SavedView {
  if (!readSettings().saveViews) {
    return {};
  }
  return read(storageKey(guildId, userId));
}

export function saveView(guildId: string, userId: string, view: SavedView) {
  if (!readSettings().saveViews) {
    return;
  }
  const key = storageKey(guildId, userId);
  const saved = definedOnly(view);
  try {
    if (Object.keys(saved).length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(saved));
    }
  } catch (error: unknown) {
    // Storage can be blocked or full; the view still works for this visit.
    console.error("Could not save the collection view:", error);
  }
}

export function forgetSavedViews() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) {
      if (key?.startsWith(STORAGE_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Nothing could have been saved.
  }
}
