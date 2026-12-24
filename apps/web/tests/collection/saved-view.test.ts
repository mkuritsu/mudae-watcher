import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { forgetSavedViews, restoreView, saveView } from "../../src/collection/saved-view.ts";
import { updateSettings } from "../../src/settings.ts";

function blocked(): never {
  throw new Error("blocked");
}

beforeEach(() => {
  updateSettings({ saveViews: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("saved collection view", () => {
  it("restores nothing before anything is saved", () => {
    expect(restoreView("1", "a")).toEqual({});
  });

  it("restores the sort and series filters of each member's collection on its own", () => {
    saveView("1", "a", { sort: "series", order: "desc", hide: ["One Piece"] });
    saveView("1", "b", { sort: "name" });

    expect(restoreView("1", "a")).toEqual({
      sort: "series",
      order: "desc",
      hide: ["One Piece"],
    });
    expect(restoreView("1", "b")).toEqual({ sort: "name" });
    expect(restoreView("2", "a")).toEqual({});
  });

  it("restores the kakera range", () => {
    saveView("1", "a", { kmin: 100, kmax: 1500 });

    expect(restoreView("1", "a")).toEqual({ kmin: 100, kmax: 1500 });
  });

  it("restores the hidden genders", () => {
    saveView("1", "a", { hideGenders: ["male", "other"] });

    expect(restoreView("1", "a")).toEqual({ hideGenders: ["male", "other"] });
  });

  it("keeps a kakera range of 0", () => {
    saveView("1", "a", { kmin: 0 });

    expect(restoreView("1", "a")).toEqual({ kmin: 0 });
  });

  it("forgets what is back to the default", () => {
    saveView("1", "a", { sort: "name", hide: ["Bleach"] });

    saveView("1", "a", {});

    expect(restoreView("1", "a")).toEqual({});
    expect(localStorage.getItem("mudae-watcher:collection-view:1:a")).toBeNull();
  });

  it("ignores saved values it does not understand", () => {
    localStorage.setItem(
      "mudae-watcher:collection-view:1:a",
      JSON.stringify({ sort: "rarity", kmin: -5 }),
    );
    localStorage.setItem("mudae-watcher:collection-view:1:b", "{not json");

    expect(restoreView("1", "a")).toEqual({});
    expect(restoreView("1", "b")).toEqual({});
  });

  it("keeps working when storage is unavailable", () => {
    const settings = JSON.stringify({ saveViews: true });
    const getItem = (key: string) => {
      if (key === "mudae-watcher:settings") {
        return settings;
      }
      return blocked();
    };
    vi.stubGlobal("localStorage", { getItem, setItem: blocked, removeItem: blocked });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    saveView("1", "a", { sort: "name" });

    expect(restoreView("1", "a")).toEqual({});
    expect(logged).toHaveBeenCalled();
  });

  it("neither saves nor restores views while the setting is off", () => {
    saveView("1", "a", { sort: "name" });
    updateSettings({ saveViews: false });

    saveView("1", "b", { sort: "series" });

    expect(restoreView("1", "a")).toEqual({});
    updateSettings({ saveViews: true });
    expect(restoreView("1", "b")).toEqual({});
  });

  it("forgets every saved view, and only those", () => {
    saveView("1", "a", { sort: "name" });
    saveView("2", "b", { order: "desc" });
    localStorage.setItem("mudae-watcher:last-server", "1");

    forgetSavedViews();

    expect(restoreView("1", "a")).toEqual({});
    expect(restoreView("2", "b")).toEqual({});
    expect(localStorage.getItem("mudae-watcher:last-server")).toBe("1");
  });
});
