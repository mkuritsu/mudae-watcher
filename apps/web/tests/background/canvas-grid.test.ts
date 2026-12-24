import { describe, expect, it } from "vite-plus/test";

import { canvasGrid } from "../../src/background/canvas-grid.ts";

describe("canvasGrid", () => {
  it("uses CSS pixels on whole pixel ratios", () => {
    expect(canvasGrid(1280, 800, 1)).toEqual({ pixel: 1, columns: 1280, rows: 800 });
    expect(canvasGrid(1280, 800, 2)).toEqual({ pixel: 1, columns: 1280, rows: 800 });
  });

  it("keeps each pixel a whole number of screen pixels on fractional ratios", () => {
    for (const ratio of [0.8, 1.1, 1.25, 1.5, 1.75, 2.625]) {
      const { pixel, columns, rows } = canvasGrid(1280, 800, ratio);
      expect(pixel * ratio).toBeCloseTo(Math.round(ratio));
      expect(columns * pixel).toBeGreaterThanOrEqual(1280);
      expect(rows * pixel).toBeGreaterThanOrEqual(800);
    }
  });

  it("never makes an empty canvas", () => {
    expect(canvasGrid(0, 0, 1)).toEqual({ pixel: 1, columns: 1, rows: 1 });
  });
});
