import { describe, expect, it } from "vite-plus/test";

import { INITIAL_VIEW, pageLinks, pageSizeFor, toQuery } from "../../src/catalog/view.ts";

describe("toQuery", () => {
  it("keeps the place when the smallest cards make the pages longer", () => {
    const view = { ...INITIAL_VIEW, start: 180 };

    expect(toQuery(view, pageSizeFor(2))).toMatchObject({ page: 4, pageSize: 60 });
    expect(toQuery(view, pageSizeFor(0))).toMatchObject({ page: 3, pageSize: 84 });
  });
});

describe("pageLinks", () => {
  it("links every page while they are few", () => {
    expect(pageLinks(1, 1)).toEqual([1]);
    expect(pageLinks(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("links the first, the last and those around the current page", () => {
    expect(pageLinks(1, 90)).toEqual([1, 2, 3, 4, 5, "gap-after", 90]);
    expect(pageLinks(4, 90)).toEqual([1, 2, 3, 4, 5, "gap-after", 90]);
    expect(pageLinks(5, 90)).toEqual([1, "gap-before", 4, 5, 6, "gap-after", 90]);
    expect(pageLinks(87, 90)).toEqual([1, "gap-before", 86, 87, 88, 89, 90]);
    expect(pageLinks(90, 90)).toEqual([1, "gap-before", 86, 87, 88, 89, 90]);
  });
});
