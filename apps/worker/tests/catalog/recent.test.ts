import { describe, expect, it, vi } from "vite-plus/test";

import { Recent } from "../../src/catalog/recent.ts";

describe("Recent", () => {
  it("computes a value once until it is cleared", () => {
    const recent = new Recent<number>(2);
    const compute = vi.fn(() => 0);

    expect(recent.getOrCompute("a", compute)).toBe(0);
    expect(recent.getOrCompute("a", compute)).toBe(0);
    expect(compute).toHaveBeenCalledTimes(1);

    recent.clear();
    recent.getOrCompute("a", compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("forgets the least recently used value once it is full", () => {
    const recent = new Recent<string>(2);
    for (const key of ["a", "b", "a", "c"]) {
      recent.getOrCompute(key, () => key);
    }
    const compute = vi.fn(() => "again");

    expect(recent.getOrCompute("a", compute)).toBe("a");
    expect(recent.getOrCompute("b", compute)).toBe("again");
  });
});
