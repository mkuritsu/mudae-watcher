import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const STORAGE_KEY = "mudae-watcher:changelog";

async function load() {
  vi.resetModules();
  return import("../../src/changelog/read-version.ts");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the changelog version read", () => {
  it("has nothing new for a new visitor", async () => {
    const { LATEST_VERSION, readVersion } = await load();
    expect(readVersion()).toBe(LATEST_VERSION);
  });

  it("has only news for someone who used the site before the changelog", async () => {
    localStorage.setItem("mudae-watcher:last-server", "123");
    const { readVersion } = await load();
    expect(readVersion()).toBe(0);
  });

  it("keeps the version read", async () => {
    const { readVersion, saveReadVersion } = await load();
    saveReadVersion(2);
    expect(readVersion()).toBe(2);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("2");
  });

  it("remembers it for the page when storage is unavailable", async () => {
    const { readVersion, saveReadVersion } = await load();
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    saveReadVersion(1);
    expect(readVersion()).toBe(1);
    expect(logged).toHaveBeenCalled();
  });
});
