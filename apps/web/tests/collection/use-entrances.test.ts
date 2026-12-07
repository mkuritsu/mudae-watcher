import { describe, expect, it } from "vite-plus/test";

import { entranceDelays, enteringIds } from "../../src/collection/use-entrances.ts";

describe("enteringIds", () => {
  it("enters every card on the first render", () => {
    expect(enteringIds(null, ["a", "b"])).toEqual(["a", "b"]);
  });

  it("enters the cards a filter shows again, not those already shown", () => {
    const previous = { shown: new Set(["a"]), known: new Set(["a", "b", "c"]) };

    expect(enteringIds(previous, ["a", "b", "c"])).toEqual(["b", "c"]);
  });

  it("leaves characters new to the collection to their arrival", () => {
    const previous = { shown: new Set(["a"]), known: new Set(["a"]) };

    expect(enteringIds(previous, ["a", "b"])).toEqual([]);
  });
});

describe("entranceDelays", () => {
  it("waits for the page on the first render only", () => {
    expect(entranceDelays([true], true)[0]).toBeGreaterThan(0);
    expect(entranceDelays([true], false)).toEqual([0]);
  });

  it("enters every card on screen one after another, in grid order", () => {
    const delays = entranceDelays(
      Array.from({ length: 30 }, () => true),
      false,
    );

    for (const [index, delay] of delays.entries()) {
      expect(delay).toBeGreaterThan(delays[index - 1] ?? -1);
    }
  });

  it("keeps a full screen of cards from taking long", () => {
    const delays = entranceDelays(
      Array.from({ length: 500 }, () => true),
      false,
    );

    expect(delays.at(-1)).toBeLessThanOrEqual(1800);
    expect(delays[1]).toBeGreaterThan(0);
  });

  it("enters the cards off screen together, after the last one on screen", () => {
    const delays = entranceDelays([true, true, false, false], false);

    expect(delays[2]).toBe(delays[3]);
    expect(delays[2]).toBeGreaterThan(delays[1] ?? Infinity);
  });
});
