import { describe, expect, it } from "vite-plus/test";

import { MAX_TILT_DEG, rimLightFor, tiltAt } from "../../src/collection/tilt.ts";

const box = { left: 100, top: 200, width: 180, height: 280 };

describe("tiltAt", () => {
  it("leaves the card flat when the pointer is at its centre", () => {
    const tilt = tiltAt(190, 340, box);

    expect(Math.abs(tilt.rotateX)).toBe(0);
    expect(Math.abs(tilt.rotateY)).toBe(0);
  });

  it("pushes the right edge back when the pointer is on the right", () => {
    expect(tiltAt(280, 340, box)).toMatchObject({ rotateY: MAX_TILT_DEG });
  });

  it("pushes the bottom edge back when the pointer is at the bottom", () => {
    expect(tiltAt(190, 480, box)).toMatchObject({ rotateX: -MAX_TILT_DEG });
  });

  it("tilts both ways at a corner", () => {
    expect(tiltAt(100, 200, box)).toEqual({
      rotateX: MAX_TILT_DEG,
      rotateY: -MAX_TILT_DEG,
    });
  });

  it("stays within the maximum when the pointer is outside the card", () => {
    expect(tiltAt(1000, -1000, box)).toEqual({
      rotateX: MAX_TILT_DEG,
      rotateY: MAX_TILT_DEG,
    });
  });

  it("leaves a card without a size flat", () => {
    const tilt = tiltAt(10, 10, { left: 0, top: 0, width: 0, height: 0 });

    expect(Math.abs(tilt.rotateX) + Math.abs(tilt.rotateY)).toBe(0);
  });
});

describe("rimLightFor", () => {
  it("lights the left edge when the right edge sinks back", () => {
    expect(rimLightFor(tiltAt(280, 340, box))).toEqual({ angle: -90, strength: 1 });
  });

  it("lights the bottom edge when the top edge sinks back", () => {
    const rim = rimLightFor(tiltAt(190, 200, box));

    expect(Math.abs(rim.angle)).toBe(180);
    expect(rim.strength).toBe(1);
  });

  it("lights the card evenly, from the top, when it is flat", () => {
    expect(rimLightFor({ rotateX: 0, rotateY: 0 })).toEqual({ angle: 0, strength: 0 });
  });

  it("grows with the tilt but never past full strength", () => {
    expect(rimLightFor(tiltAt(235, 340, box)).strength).toBeCloseTo(0.5);
    expect(rimLightFor(tiltAt(280, 480, box)).strength).toBe(1);
  });
});
