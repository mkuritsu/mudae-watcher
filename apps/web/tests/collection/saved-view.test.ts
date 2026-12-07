import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  forgetSavedViews,
  isEmptyView,
  restoreView,
  saveView,
} from "../../src/collection/saved-view.ts";
import { updateSettings } from "../../src/settings.ts";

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
    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
  });

  it("restores the sort and series filters of each member's collection on its own", () => {
    saveView("1", "a", { sort: "series", order: "desc", hide: ["One Piece"] });
    saveView("1", "b", { sort: "name" });

    expect(restoreView("1", "a", {})).toEqual({
      sort: "series",
      order: "desc",
      hide: ["One Piece"],
    });
    expect(restoreView("1", "b", {})).toEqual({ sort: "name" });
    expect(isEmptyView(restoreView("2", "a", {}))).toBe(true);
  });

  it("restores the kakera range", () => {
    saveView("1", "a", { kmin: 100, kmax: 1500 });

    expect(restoreView("1", "a", {})).toEqual({ kmin: 100, kmax: 1500 });
    expect(restoreView("1", "a", { kmax: 300 })).toEqual({});
  });

  it("keeps a kakera range of 0", () => {
    saveView("1", "a", { kmin: 0 });

    expect(restoreView("1", "a", {})).toEqual({ kmin: 0 });
  });

  it("restores only what the URL does not set", () => {
    saveView("1", "a", { sort: "name", series: ["Bleach"] });

    expect(restoreView("1", "a", { order: "asc" })).toEqual({ series: ["Bleach"] });
    expect(restoreView("1", "a", { hide: ["Naruto"] })).toEqual({ sort: "name" });
  });

  it("forgets what is back to the default", () => {
    saveView("1", "a", { sort: "name", hide: ["Bleach"] });

    saveView("1", "a", {});

    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
    expect(localStorage).toHaveLength(0);
  });

  it("ignores saved values it does not understand", () => {
    localStorage.setItem(
      "mudae-watcher:collection-view:1:a",
      JSON.stringify({ sort: "rarity", kmin: -5 }),
    );
    localStorage.setItem("mudae-watcher:collection-view:1:b", "{not json");

    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
    expect(isEmptyView(restoreView("1", "b", {}))).toBe(true);
  });

  it("keeps working when storage is unavailable", () => {
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    saveView("1", "a", { sort: "name" });

    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
    expect(logged).toHaveBeenCalled();
  });

  it("neither saves nor restores views while the setting is off", () => {
    saveView("1", "a", { sort: "name" });
    updateSettings({ saveViews: false });

    saveView("1", "b", { sort: "series" });

    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
    updateSettings({ saveViews: true });
    expect(isEmptyView(restoreView("1", "b", {}))).toBe(true);
  });

  it("forgets every saved view, and only those", () => {
    saveView("1", "a", { sort: "name" });
    saveView("2", "b", { order: "desc" });
    localStorage.setItem("mudae-watcher:last-server", "1");

    forgetSavedViews();

    expect(isEmptyView(restoreView("1", "a", {}))).toBe(true);
    expect(isEmptyView(restoreView("2", "b", {}))).toBe(true);
    expect(localStorage.getItem("mudae-watcher:last-server")).toBe("1");
  });
});
