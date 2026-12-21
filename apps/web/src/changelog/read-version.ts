import { useSyncExternalStore } from "react";

import { CHANGELOG } from "./entries.ts";

const PREFIX = "mudae-watcher:";
const STORAGE_KEY = `${PREFIX}changelog`;
export const LATEST_VERSION = CHANGELOG[0]?.version ?? 0;

const listeners = new Set<() => void>();
// Answers when storage is blocked, or before anything is saved.
let fallback: number | undefined;

function hasUsedSite() {
  return Object.keys(localStorage).some((key) => key.startsWith(PREFIX));
}

// The last version read in this browser. To someone new nothing is news, so they
// have read it all; someone who used the site before it had a changelog has read none.
export function readVersion(): number {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null && /^\d+$/.test(saved)) {
      return Number(saved);
    }
    return fallback ?? (hasUsedSite() ? 0 : LATEST_VERSION);
  } catch {
    return fallback ?? LATEST_VERSION;
  }
}

export function saveReadVersion(version: number) {
  fallback = version;
  try {
    localStorage.setItem(STORAGE_KEY, String(version));
  } catch (error: unknown) {
    console.error("Could not save the changelog as read:", error);
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useReadVersion() {
  return useSyncExternalStore(subscribe, readVersion);
}
