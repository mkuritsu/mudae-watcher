import { afterEach, describe, expect, it } from "vite-plus/test";

import { mostUsedSeries, recordSeriesUse } from "../../src/catalog/series-history.ts";

const STORAGE_KEY = "mudae-watcher:catalog-series";

function use(...names: ReadonlyArray<string>) {
  for (const name of names) {
    recordSeriesUse(name);
  }
}

afterEach(() => {
  localStorage.clear();
});

describe("mostUsedSeries", () => {
  it("starts empty", () => {
    expect(mostUsedSeries()).toEqual([]);
  });

  it("lists the most used first, then the last used", () => {
    use("Air", "Re:Zero", "Air", "VOCALOID", "Pokémon");

    expect(mostUsedSeries()).toEqual(["Air", "Pokémon", "VOCALOID", "Re:Zero"]);
  });

  it("lists only the first ten", () => {
    use(...Array.from({ length: 12 }, (_, index) => `Series ${index}`), "Series 0");

    const listed = mostUsedSeries();
    expect(listed).toHaveLength(10);
    expect(listed[0]).toBe("Series 0");
    expect(listed).not.toContain("Series 1");
  });

  it("forgets the series used longest ago once it remembers too many", () => {
    use("Old", "Old", ...Array.from({ length: 200 }, (_, index) => `Series ${index}`));

    expect(mostUsedSeries()).not.toContain("Old");
  });

  it.each(["not json", '{"Air":1}', '[{"series":"Air","uses":"many"}]'])(
    "ignores a stored value it cannot read: %s",
    (stored) => {
      localStorage.setItem(STORAGE_KEY, stored);
      expect(mostUsedSeries()).toEqual([]);

      use("Air");
      expect(mostUsedSeries()).toEqual(["Air"]);
    },
  );
});
