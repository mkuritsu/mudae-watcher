import { describe, expect, it } from "vite-plus/test";

import type { Spread } from "../../src/members/spread.ts";
import { HOLE, spreadAround } from "../../src/members/spread.ts";

function closestPair({ spots }: Spread) {
  let closest = Infinity;
  for (const [index, a] of spots.entries()) {
    for (const b of spots.slice(index + 1)) {
      closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y));
    }
  }
  return closest;
}

describe("spreadAround", () => {
  it("places no one for an empty list", () => {
    expect(spreadAround(0)).toEqual({ spots: [], size: 0 });
  });

  it("starts a ring of a few at the top", () => {
    const { spots } = spreadAround(4);

    expect(spots).toHaveLength(4);
    expect(spots[0]?.x).toBeCloseTo(0);
    expect(spots[0]?.y).toBeLessThan(0);
    expect(new Set(spots.map(({ x, y }) => Math.hypot(x, y).toFixed(6))).size).toBe(1);
  });

  it.each([1, 2, 5, 8, 9, 20, 60, 150, 400])(
    "keeps %i avatars apart, inside the stage and out of the hole",
    (count) => {
      const spread = spreadAround(count);

      expect(spread.spots).toHaveLength(count);
      for (const { x, y } of spread.spots) {
        const radius = Math.hypot(x, y);
        expect(radius + spread.size / 2).toBeLessThanOrEqual(1 + 1e-9);
        expect(radius - spread.size / 2).toBeGreaterThanOrEqual(HOLE - 1e-9);
      }
      if (count > 1) {
        expect(closestPair(spread)).toBeGreaterThanOrEqual(spread.size);
      }
    },
  );

  it("shrinks the avatars as the crowd grows", () => {
    expect(spreadAround(400).size).toBeLessThan(spreadAround(60).size);
    expect(spreadAround(60).size).toBeLessThan(spreadAround(20).size);
  });

  it("ripples outwards: the wave grows with the distance from the centre", () => {
    const { spots } = spreadAround(100);
    const byWave = spots.toSorted((a, b) => a.wave - b.wave);

    expect(byWave[0]?.wave).toBeCloseTo(0, 1);
    expect(byWave.at(-1)?.wave).toBeCloseTo(1, 1);
    const radii = byWave.map(({ x, y }) => Math.hypot(x, y));
    expect(radii).toEqual(radii.toSorted((a, b) => a - b));
  });
});
