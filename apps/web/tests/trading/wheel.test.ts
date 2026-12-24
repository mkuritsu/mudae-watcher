import { describe, expect, it } from "vite-plus/test";

import { follow, restOf, shortestTurn, visibility, wrap } from "../../src/trading/wheel.ts";

describe("wrap", () => {
  it("goes round in both directions", () => {
    expect([-1, 0, 4, 5, 11].map((index) => wrap(index, 5))).toStrictEqual([4, 0, 4, 0, 1]);
  });
});

describe("shortestTurn", () => {
  it.each([
    [0, 1, 1],
    [0, 9, -1],
    [9, 0, 1],
    [23, 1, -2],
    [-1, 0, 1],
    [0.5, 0, -0.5],
  ])("from %d to %d of ten is %d", (from, to, turn) => {
    expect(shortestTurn(from, to, 10)).toBeCloseTo(turn);
  });
});

function run(framesPerSecond: number, seconds: number) {
  let motion = { position: 0, velocity: 0 };
  const positions: Array<number> = [];
  for (let frame = 0; frame < framesPerSecond * seconds; frame++) {
    motion = follow(motion, 1, 1 / framesPerSecond);
    positions.push(motion.position);
  }
  return positions;
}

describe("follow", () => {
  it("eases to the target without going past it", () => {
    const positions = run(60, 0.6);

    expect(positions).toStrictEqual(positions.toSorted((a, b) => a - b));
    expect(positions.at(-1)).toBeCloseTo(1, 2);
    expect(Math.max(...positions)).toBeLessThanOrEqual(1);
  });

  it("takes as long at any frame rate", () => {
    expect(run(120, 0.2).at(-1)).toBeCloseTo(run(30, 0.2).at(-1) ?? 0);
  });
});

describe("restOf", () => {
  it.each([
    ["the closest person", 3, 6.4, 6],
    ["the next one after a small notch", 3, 3.05, 4],
    ["the previous one after a small notch back", 3, 2.95, 2],
    ["the same one after next to nothing", 3, 3.01, 3],
  ])("is %s", (_, start, end, rest) => {
    expect(restOf(start, end)).toBe(rest);
  });
});

describe("visibility", () => {
  it("hides whoever is changing ends of the wheel", () => {
    expect(visibility(1, 3)).toBe(1);
    expect(visibility(1.5, 3)).toBe(0);
    expect(visibility(2, 4)).toBe(0);
    expect(visibility(2, 12)).toBe(1);
  });
});
