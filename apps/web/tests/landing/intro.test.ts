import { describe, expect, it } from "vite-plus/test";

import type { Box, Point, StopCandidate } from "../../src/landing/intro.ts";
import {
  TIMELINE,
  clearing,
  entryPoint,
  logoStart,
  magnifierPath,
  pickStops,
  strollLensSize,
  timelineProperties,
} from "../../src/landing/intro.ts";

const screen: Box = { x: 0, y: 0, width: 1280, height: 800 };
const hero: Box = { x: 440, y: 300, width: 400, height: 200 };
const lens = 100;

function cardGrid(area: Box): Array<StopCandidate> {
  const cards: Array<StopCandidate> = [];
  for (let x = area.x + 20; x < area.x + area.width; x += 60) {
    for (let y = area.y + 20; y < area.y + area.height; y += 60) {
      cards.push({ id: cards.length, center: { x, y } });
    }
  }
  return cards;
}

function pathOffset(time: number) {
  return (time - TIMELINE.magnifier.start) / TIMELINE.magnifier.duration;
}

function centers(stops: Array<StopCandidate> | null) {
  return stops?.map((stop) => stop.center) ?? [];
}

describe("strollLensSize", () => {
  it("lifts the glass towards the viewer, but never below a readable size", () => {
    expect(strollLensSize(160)).toBe(200);
    expect(strollLensSize(80)).toBe(140);
  });
});

describe("pickStops", () => {
  it("stops at three different cards: top left, bottom right, then top right", () => {
    const [first, second, third] = centers(
      pickStops(cardGrid(screen), screen, clearing(hero), lens),
    );

    expect(first?.x).toBeLessThan(screen.width / 2);
    expect(first?.y).toBeLessThan(screen.height / 2);
    expect(second?.x).toBeGreaterThan(screen.width / 2);
    expect(second?.y).toBeGreaterThan(screen.height / 2);
    expect(third?.x).toBeGreaterThan(screen.width / 2);
    expect(third?.y).toBeLessThan(screen.height / 2);
    expect(new Set([first, second, third]).size).toBe(3);
  });

  it("keeps the whole glass on screen", () => {
    const margin = strollLensSize(lens) / 2;

    for (const stop of centers(pickStops(cardGrid(screen), screen, clearing(hero), lens))) {
      expect(stop.x).toBeGreaterThanOrEqual(margin);
      expect(stop.y).toBeGreaterThanOrEqual(margin);
      expect(stop.x).toBeLessThanOrEqual(screen.width - margin);
      expect(stop.y).toBeLessThanOrEqual(screen.height - margin);
    }
  });

  it("never stops in the clearing around the title, even next to a target", () => {
    const corners: Array<StopCandidate> = [
      { id: 100, center: { x: hero.x, y: hero.y } },
      { id: 101, center: { x: hero.x + hero.width, y: hero.y + hero.height } },
      { id: 102, center: { x: hero.x + hero.width, y: hero.y } },
    ];
    const tightScreen: Box = { x: 340, y: 200, width: 600, height: 400 };
    const far: Array<StopCandidate> = [
      { id: 0, center: { x: 420, y: 280 } },
      { id: 1, center: { x: 860, y: 520 } },
      { id: 2, center: { x: 860, y: 280 } },
    ];

    const stops = pickStops([...corners, ...far], tightScreen, clearing(hero), lens);

    expect(stops?.map((stop) => stop.id)).toEqual([0, 1, 2]);
  });

  it("only looks at the part of the page that is on screen", () => {
    const page: Box = { x: 0, y: 0, width: 1280, height: 2400 };
    const scrolled: Box = { ...screen, y: 1200 };

    for (const stop of centers(pickStops(cardGrid(page), scrolled, clearing(hero), lens))) {
      expect(stop.y).toBeGreaterThan(scrolled.y);
      expect(stop.y).toBeLessThan(scrolled.y + scrolled.height);
    }
  });

  it("gives up when fewer than three cards are usable", () => {
    const cards: Array<StopCandidate> = [
      { id: 0, center: { x: 200, y: 200 } },
      { id: 1, center: { x: 1000, y: 600 } },
      { id: 2, center: { x: 640, y: 400 } },
    ];

    expect(pickStops(cards, screen, clearing(hero), lens)).toBeNull();
  });
});

describe("entryPoint", () => {
  it("starts with the whole glass off the left edge", () => {
    const start = entryPoint(screen, lens);

    expect(start.x + strollLensSize(lens) / 2).toBeLessThan(screen.x);
    expect(start.y).toBeGreaterThan(screen.y);
    expect(start.y).toBeLessThan(screen.y + screen.height);
  });
});

describe("logoStart", () => {
  const logo: Box = { x: 592, y: 120, width: 96, height: 96 };

  it("starts large in the middle of the viewport", () => {
    expect(logoStart(logo, { width: 1280, height: 800 })).toEqual({ x: 0, y: 232, scale: 3.75 });
  });

  it("never starts smaller than the logo", () => {
    expect(logoStart(logo, { width: 150, height: 150 }).scale).toBe(1);
  });
});

describe("TIMELINE", () => {
  it("plays the logo, then three stops, then the outro", () => {
    const magnifierEnd = TIMELINE.magnifier.start + TIMELINE.magnifier.duration;

    expect(TIMELINE.logo.duration).toBeLessThanOrEqual(TIMELINE.magnifier.start);
    expect(TIMELINE.stops[0]).toBeGreaterThan(TIMELINE.magnifier.start);
    expect(TIMELINE.stops[1]).toBeGreaterThan(TIMELINE.stops[0]);
    expect(TIMELINE.stops[2]).toBeGreaterThan(TIMELINE.stops[1]);
    expect(TIMELINE.stops[2]).toBeLessThan(TIMELINE.outro);
    expect(TIMELINE.outro).toBeLessThan(magnifierEnd);
    expect(TIMELINE.end).toBeGreaterThan(magnifierEnd);
  });

  it("clicks shortly after each stop", () => {
    TIMELINE.clicks.forEach((click, index) => {
      expect(click).toBeGreaterThan(TIMELINE.stops[index] ?? Infinity);
      expect(click).toBeLessThan(TIMELINE.stops[index + 1] ?? TIMELINE.outro);
    });
  });

  it("hands the click times to CSS", () => {
    const properties = new Map(timelineProperties());

    expect(properties.get("--intro-click-1")).toBe(`${TIMELINE.clicks[0]}ms`);
    expect(properties.get("--intro-click-3")).toBe(`${TIMELINE.clicks[2]}ms`);
    expect(properties.get("--intro-click-press")).toBe(`${TIMELINE.click.press}ms`);
    expect(properties.get("--intro-outro")).toBe(`${TIMELINE.outro}ms`);
  });
});

describe("magnifierPath", () => {
  const start: Point = { x: -200, y: 540 };
  const stops: Array<Point> = [
    { x: 260, y: 240 },
    { x: 1000, y: 580 },
    { x: 1050, y: 190 },
  ];
  const rest: Point = { x: 780, y: 330 };
  const path = magnifierPath(start, stops, rest, lens);
  const stopScale = strollLensSize(lens) / lens;

  it("enters lifted from the start point", () => {
    expect(path[0]).toMatchObject({
      offset: 0,
      x: start.x - rest.x,
      y: start.y - rest.y,
      scale: stopScale,
      tilt: 0,
    });
  });

  it("settles flat on its resting place", () => {
    expect(path.at(-1)).toEqual({
      offset: 1,
      x: 0,
      y: 0,
      scale: 1,
      zoom: 1,
      tilt: expect.closeTo(0, 9),
    });
  });

  it("moves forward in time only", () => {
    const offsets = path.map((pose) => pose.offset);

    expect(offsets).toEqual(offsets.toSorted((a, b) => a - b));
  });

  it("holds still at each stop until the next move", () => {
    stops.forEach((stop, index) => {
      const arrival = pathOffset(TIMELINE.stops[index] ?? 0);
      const holding = path.filter(
        (pose) => pose.x === stop.x - rest.x && pose.y === stop.y - rest.y,
      );

      expect(holding.length).toBeGreaterThanOrEqual(2);
      expect(holding[0]?.offset).toBeCloseTo(arrival, 6);
      expect(holding.at(-1)?.offset).toBeGreaterThan(arrival);
    });
  });

  it("presses down on each card and springs back before moving on", () => {
    stops.forEach((stop, index) => {
      const holding = path.filter(
        (pose) => pose.x === stop.x - rest.x && pose.y === stop.y - rest.y,
      );
      const pressed = holding.reduce((lowest, pose) => (pose.scale < lowest.scale ? pose : lowest));

      expect(pressed.scale).toBeLessThan(stopScale * 0.9);
      expect(pressed.offset).toBeGreaterThan(pathOffset(TIMELINE.clicks[index] ?? 0));
      expect(holding.at(-1)?.scale).toBeCloseTo(stopScale, 9);
    });
  });

  it("caps the magnification while the glass is lifted", () => {
    for (const pose of path) {
      expect(pose.scale * pose.zoom).toBeLessThanOrEqual(1.35 + 1e-9);
    }
  });

  it("needs three stops", () => {
    expect(() => magnifierPath(start, stops.slice(0, 2), rest, lens)).toThrow();
  });
});
