import { useSyncExternalStore } from "react";

import { readSettings, subscribeSettings } from "./settings.ts";

export type Scheme = "light" | "dark";

// As long as the colours ease in styles.css (`data-switching`).
const SWITCH_MS = 700;

const listeners = new Set<() => void>();
let shown: Scheme = "dark";
let settling: ReturnType<typeof setTimeout> | undefined;

function prefersLight() {
  return window.matchMedia("(prefers-color-scheme: light)");
}

function wanted(): Scheme {
  const { theme } = readSettings();
  return theme === "system" ? (prefersLight().matches ? "light" : "dark") : theme;
}

function show(scheme: Scheme) {
  shown = scheme;
  document.documentElement.dataset["theme"] = scheme;
  for (const listener of listeners) {
    listener();
  }
}

// The interface eases into the new colours while the backdrop dissolves into its own.
function follow() {
  const scheme = wanted();
  if (scheme === shown) {
    return;
  }
  const { dataset } = document.documentElement;
  dataset["switching"] = "";
  show(scheme);
  clearTimeout(settling);
  settling = setTimeout(() => {
    delete dataset["switching"];
  }, SWITCH_MS);
}

export function followTheme() {
  show(wanted());
  const unsubscribe = subscribeSettings(follow);
  const system = prefersLight();
  system.addEventListener("change", follow);
  return () => {
    unsubscribe();
    system.removeEventListener("change", follow);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useScheme() {
  return useSyncExternalStore(subscribe, () => shown);
}
