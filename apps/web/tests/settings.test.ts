import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { readSettings, updateSettings } from "../src/settings.ts";

const STORAGE_KEY = "mudae-watcher:settings";

function blocked(): never {
  throw new Error("blocked");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("settings", () => {
  it("starts with medium cards, remembering only the last server, and shows the changelog", () => {
    expect(readSettings()).toEqual({
      cardSize: 1,
      changelogPopup: true,
      rememberServer: true,
      saveViews: false,
      theme: "system",
    });
  });

  it("keeps a change in local storage", () => {
    updateSettings({ cardSize: 2 });
    updateSettings({ saveViews: true });

    expect(readSettings()).toEqual({
      cardSize: 2,
      changelogPopup: true,
      rememberServer: true,
      saveViews: true,
      theme: "system",
    });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual(readSettings());
  });

  it("returns the same settings until they change", () => {
    const before = readSettings();
    expect(readSettings()).toBe(before);

    updateSettings({ rememberServer: false });

    expect(readSettings()).not.toBe(before);
  });

  it("falls back to the default of each value it does not understand", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cardSize: -1, rememberServer: false }));
    expect(readSettings()).toEqual({
      cardSize: 1,
      changelogPopup: true,
      rememberServer: false,
      saveViews: false,
      theme: "system",
    });

    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(readSettings()).toEqual({
      cardSize: 1,
      changelogPopup: true,
      rememberServer: true,
      saveViews: false,
      theme: "system",
    });
  });

  it("turns a larger size that no longer exists into the largest", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cardSize: 4 }));

    expect(readSettings().cardSize).toBe(2);
  });

  it("keeps a change for the page when storage is unavailable", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: blocked });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    updateSettings({ cardSize: 0 });

    expect(readSettings().cardSize).toBe(0);
    expect(logged).toHaveBeenCalled();
  });
});
