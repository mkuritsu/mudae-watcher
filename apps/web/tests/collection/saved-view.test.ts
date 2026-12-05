import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { isEmptyView, restoreView, saveView } from "../../src/collection/saved-view.ts";

function blocked(): never {
  throw new Error("blocked");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("saved collection view", () => {
  it("restores nothing before anything is saved", () => {
    expect(isEmptyView(restoreView("1", {}))).toBe(true);
  });

  it("restores the sort everywhere and the series filters per server", () => {
    saveView("1", { sort: "series", order: "desc", hide: ["One Piece"] });

    expect(restoreView("1", {})).toEqual({ sort: "series", order: "desc", hide: ["One Piece"] });
    expect(restoreView("2", {})).toEqual({ sort: "series", order: "desc" });
  });

  it("restores only what the URL does not set", () => {
    saveView("1", { sort: "name", series: ["Bleach"] });

    expect(restoreView("1", { order: "asc" })).toEqual({ series: ["Bleach"] });
    expect(restoreView("1", { hide: ["Naruto"] })).toEqual({ sort: "name" });
  });

  it("forgets what is back to the default", () => {
    saveView("1", { sort: "name", hide: ["Bleach"] });

    saveView("1", {});

    expect(isEmptyView(restoreView("1", {}))).toBe(true);
    expect(localStorage).toHaveLength(0);
  });

  it("ignores saved values it does not understand", () => {
    localStorage.setItem("mudae-watcher:collection-sort", JSON.stringify({ sort: "kakera" }));
    localStorage.setItem("mudae-watcher:collection-series:1", "{not json");

    expect(isEmptyView(restoreView("1", {}))).toBe(true);
  });

  it("keeps working when storage is unavailable", () => {
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    saveView("1", { sort: "name" });

    expect(isEmptyView(restoreView("1", {}))).toBe(true);
    expect(logged).toHaveBeenCalled();
  });
});
