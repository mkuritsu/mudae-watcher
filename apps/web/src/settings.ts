import { useSyncExternalStore } from "react";
import { z } from "zod";

export const CARD_SIZES = ["Small", "Medium", "Large"] as const;
export const THEMES = ["system", "light", "dark"] as const;
const DEFAULT_CARD_SIZE = 1;
const LARGEST_CARD_SIZE = CARD_SIZES.length - 1;

const StoredSettings = z.object({
  cardSize: z
    .int()
    .min(0)
    // Browsers may still hold one of the two larger sizes there used to be.
    .transform((size) => Math.min(size, LARGEST_CARD_SIZE))
    .catch(DEFAULT_CARD_SIZE),
  changelogPopup: z.boolean().catch(true),
  rememberServer: z.boolean().catch(true),
  saveViews: z.boolean().catch(false),
  theme: z.enum(THEMES).catch("system"),
});

export type Settings = z.infer<typeof StoredSettings>;

const STORAGE_KEY = "mudae-watcher:settings";
const DEFAULTS: Settings = StoredSettings.parse({});

const listeners = new Set<() => void>();
// The settings parsed from the stored text they came from, so every read until it changes returns
// the same object. When storage is blocked, an update lives here only.
let current: { raw: string | null; settings: Settings } | undefined;

function readRaw() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): Settings {
  if (raw === null) {
    return DEFAULTS;
  }
  try {
    const value: unknown = JSON.parse(raw);
    const parsed = StoredSettings.safeParse(value);
    return parsed.success ? parsed.data : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function readSettings(): Settings {
  const raw = readRaw();
  if (current?.raw !== raw) {
    current = { raw, settings: parse(raw) };
  }
  return current.settings;
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...readSettings(), ...patch };
  const raw = JSON.stringify(settings);
  try {
    localStorage.setItem(STORAGE_KEY, raw);
    current = { raw, settings };
  } catch (error: unknown) {
    console.error("Could not save the settings:", error);
    current = { raw: readRaw(), settings };
  }
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  // Another tab changed them.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useSettings() {
  return useSyncExternalStore(subscribeSettings, readSettings);
}
