import { describe, expect, it } from "vite-plus/test";

import { placeTip } from "../src/cursor-tip.ts";

const tip = { width: 200, height: 40 };
const viewport = { width: 1280, height: 800 };

describe("placeTip", () => {
  it("sits below and right of the cursor", () => {
    expect(placeTip({ x: 100, y: 100 }, tip, viewport)).toEqual({ x: 116, y: 116 });
  });

  it("flips left near the right edge", () => {
    expect(placeTip({ x: 1200, y: 100 }, tip, viewport)).toEqual({ x: 984, y: 116 });
  });

  it("flips up near the bottom edge", () => {
    expect(placeTip({ x: 100, y: 780 }, tip, viewport)).toEqual({ x: 116, y: 724 });
  });

  it("stays inside a viewport narrower than both sides", () => {
    expect(placeTip({ x: 150, y: 100 }, tip, { width: 300, height: 800 })).toEqual({
      x: 8,
      y: 116,
    });
  });
});
