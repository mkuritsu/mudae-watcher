import { describe, expect, it } from "vite-plus/test";

import { entranceDelay, enteringIds } from "../../src/collection/use-entrances.ts";
import { WAVES } from "../../src/guilds.ts";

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

describe("entranceDelay", () => {
  it("waits for the page on the first render only", () => {
    expect(entranceDelay(0, true)).toBeGreaterThan(entranceDelay(0, false));
    expect(entranceDelay(0, false)).toBe(0);
  });

  it("staggers the cards, the last waves entering together", () => {
    expect(entranceDelay(1, false)).toBeGreaterThan(0);
    expect(entranceDelay(WAVES + 3, false)).toBe(entranceDelay(WAVES - 1, false));
  });
});
