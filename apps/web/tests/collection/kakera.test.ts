import type { CollectionCharacter } from "@mudae-watcher/api-contract";
import { describe, expect, it } from "vite-plus/test";

import {
  formatKakera,
  formatKakeraRange,
  kakeraAge,
  kakeraRange,
  kakeraStops,
  rangeThumbs,
  totalKakera,
} from "../../src/collection/kakera.ts";

function valued(kakera: number | null): CollectionCharacter {
  return {
    id: String(kakera),
    name: "Someone",
    uniqueName: "Someone",
    series: "Series",
    gender: "female",
    claimedAt: "2026-12-01T12:00:00.000Z",
    imageUrl: null,
    kakera,
    kakeraUpdatedAt: kakera === null ? null : "2026-12-01T12:00:00.000Z",
  };
}

const open = { kakeraMin: undefined, kakeraMax: undefined };

describe("formatKakera", () => {
  it("groups thousands", () => {
    expect(formatKakera(12_345)).toBe("12,345");
  });
});

describe("kakeraAge", () => {
  const updatedAt = "2026-12-06T12:00:00.000Z";
  const at = (elapsed: number) => Date.parse(updatedAt) + elapsed;
  const minute = 60_000;
  const day = 24 * 60 * minute;

  it.each([
    [0, "just now"],
    [59_000, "just now"],
    [minute, "1 minute ago"],
    [5 * minute, "5 minutes ago"],
    [3 * 60 * minute, "3 hours ago"],
    [day, "yesterday"],
    [4 * day, "4 days ago"],
    [45 * day, "last month"],
    [100 * day, "3 months ago"],
    [400 * day, "last year"],
  ])("reads %d ms as %j", (elapsed, age) => {
    expect(kakeraAge(updatedAt, at(elapsed))).toBe(age);
  });

  it("reads a time a clock ahead of this one wrote as just now", () => {
    expect(kakeraAge(updatedAt, at(-5000))).toBe("just now");
  });
});

describe("kakeraStops", () => {
  it("lists each value once, lowest first, leaving out characters without one", () => {
    expect(kakeraStops([500, null, 40, 500, 1200].map(valued))).toEqual([40, 500, 1200]);
  });
});

describe("rangeThumbs", () => {
  const stops = [40, 120, 500, 1200];

  it("spans every stop while the range is open", () => {
    expect(rangeThumbs(stops, open)).toEqual({ low: 0, high: 3 });
  });

  it("puts each thumb on the outermost stop within the range", () => {
    expect(rangeThumbs(stops, { kakeraMin: 100, kakeraMax: 600 })).toEqual({ low: 1, high: 2 });
    expect(rangeThumbs(stops, { kakeraMin: 120, kakeraMax: 500 })).toEqual({ low: 1, high: 2 });
  });

  it("never crosses the thumbs over a range between two stops", () => {
    expect(rangeThumbs(stops, { kakeraMin: 200, kakeraMax: 300 })).toEqual({ low: 2, high: 2 });
  });

  it("keeps the thumbs on the rail past either end", () => {
    expect(rangeThumbs(stops, { kakeraMin: 5000, kakeraMax: undefined })).toEqual({
      low: 3,
      high: 3,
    });
    expect(rangeThumbs(stops, { kakeraMin: undefined, kakeraMax: 10 })).toEqual({
      low: 0,
      high: 0,
    });
  });
});

describe("kakeraRange", () => {
  const stops = [40, 120, 500, 1200];

  it("keeps bounds inside the collection's values", () => {
    expect(kakeraRange(stops, 100, 600)).toEqual({ kakeraMin: 100, kakeraMax: 600 });
  });

  it("opens a bound that reaches the lowest or highest value", () => {
    expect(kakeraRange(stops, 40, 1200)).toEqual(open);
    expect(kakeraRange(stops, 0, 5000)).toEqual(open);
    expect(kakeraRange(stops, 120, 1200)).toEqual({ kakeraMin: 120, kakeraMax: undefined });
  });

  it("swaps bounds given the wrong way round", () => {
    expect(kakeraRange(stops, 600, 100)).toEqual({ kakeraMin: 100, kakeraMax: 600 });
  });

  it("leaves missing bounds open", () => {
    expect(kakeraRange(stops, undefined, 500)).toEqual({ kakeraMin: undefined, kakeraMax: 500 });
  });
});

describe("formatKakeraRange", () => {
  it.each([
    [{ kakeraMin: 100, kakeraMax: 1500 }, "100–1,500"],
    [{ kakeraMin: 100, kakeraMax: 100 }, "100"],
    [{ kakeraMin: 1500, kakeraMax: undefined }, "1,500+"],
    [{ kakeraMin: undefined, kakeraMax: 300 }, "≤ 300"],
    [open, ""],
  ])("writes %j as %j", (range, text) => {
    expect(formatKakeraRange(range)).toBe(text);
  });
});

describe("totalKakera", () => {
  it("adds up the values the collection has, skipping characters without one", () => {
    expect(totalKakera([valued(345), valued(null), valued(1200)])).toBe(1545);
  });

  it("is zero without any value", () => {
    expect(totalKakera([valued(null)])).toBe(0);
    expect(totalKakera([])).toBe(0);
  });
});
