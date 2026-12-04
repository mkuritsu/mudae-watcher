export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };

export type RevealKind = "claim" | "wish" | "kakera";
export const REVEAL_ORDER: ReadonlyArray<RevealKind> = ["claim", "wish", "kakera"];

const LOGO_FADE_IN = 650;
const LOGO_SHRINK_AT = 900;
const LOGO_SHRINK = 1200;
const MAGNIFIER_START = 2350;
// Entry to the first stop, between stops, then from the last stop to the title.
const MAGNIFIER_MOVES = [950, 1000, 850, 950] as const;
const MAGNIFIER_HOLD = 1250;
// At each stop the glass presses down on the card, as if clicking it, then springs back.
const CLICK_AT = 160;
const CLICK_PRESS = 120;
const CLICK_RELEASE = 300;
const CLICK_DEPTH = 0.12;
const MAGNIFIER_DURATION =
  MAGNIFIER_MOVES.reduce((total, move) => total + move, 0) + MAGNIFIER_HOLD * 3;

function stopArrival(stop: number) {
  let time = MAGNIFIER_START;
  for (let index = 0; index <= stop; index++) {
    time += (MAGNIFIER_MOVES[index] ?? 0) + (index < stop ? MAGNIFIER_HOLD : 0);
  }
  return time;
}

export const TIMELINE = {
  logo: { fadeIn: LOGO_FADE_IN, shrinkAt: LOGO_SHRINK_AT, duration: LOGO_SHRINK_AT + LOGO_SHRINK },
  rolls: 950,
  title: 1750,
  magnifier: { start: MAGNIFIER_START, duration: MAGNIFIER_DURATION },
  stops: [stopArrival(0), stopArrival(1), stopArrival(2)],
  clicks: [stopArrival(0) + CLICK_AT, stopArrival(1) + CLICK_AT, stopArrival(2) + CLICK_AT],
  click: { press: CLICK_PRESS, duration: CLICK_PRESS + CLICK_RELEASE },
  outro: MAGNIFIER_START + MAGNIFIER_DURATION - 200,
  end: MAGNIFIER_START + MAGNIFIER_DURATION + 900,
} as const;

export function timelineProperties(): Array<[name: string, value: string]> {
  return [
    ["--intro-rolls", `${TIMELINE.rolls}ms`],
    ["--intro-title", `${TIMELINE.title}ms`],
    ["--intro-click-1", `${TIMELINE.clicks[0]}ms`],
    ["--intro-click-2", `${TIMELINE.clicks[1]}ms`],
    ["--intro-click-3", `${TIMELINE.clicks[2]}ms`],
    ["--intro-click-press", `${TIMELINE.click.press}ms`],
    ["--intro-click-duration", `${TIMELINE.click.duration}ms`],
    ["--intro-outro", `${TIMELINE.outro}ms`],
  ];
}

export function center(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function contains(box: Box, point: Point) {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

function inset(box: Box, amount: number): Box {
  return {
    x: box.x + amount,
    y: box.y + amount,
    width: box.width - amount * 2,
    height: box.height - amount * 2,
  };
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export type Clearing = { center: Point; radiusX: number; radiusY: number };

// The wall fades out inside this ellipse so the title and button stay readable.
export function clearing(hero: Box): Clearing {
  return { center: center(hero), radiusX: hero.width * 0.75, radiusY: hero.height * 0.8 };
}

function insideClearing({ center: middle, radiusX, radiusY }: Clearing, point: Point) {
  return ((point.x - middle.x) / radiusX) ** 2 + ((point.y - middle.y) / radiusY) ** 2 < 1;
}

// While strolling the glass is lifted towards the viewer, and never smaller than this.
const STROLL_LENS = 140;

export function strollLensSize(lensSize: number) {
  return Math.max(lensSize * 1.25, STROLL_LENS);
}

export type StopCandidate = { id: number; center: Point };

// Where the magnifier looks, as fractions of the visible area: top left, bottom right, top right.
// The bottom one stays clear of the corner, where the handle would cover the skip button.
const STOP_TARGETS: ReadonlyArray<Point> = [
  { x: 0.2, y: 0.3 },
  { x: 0.7, y: 0.76 },
  { x: 0.82, y: 0.24 },
];

export function pickStops(
  candidates: ReadonlyArray<StopCandidate>,
  visible: Box,
  keepOut: Clearing,
  lensSize: number,
): Array<StopCandidate> | null {
  const safeArea = inset(visible, strollLensSize(lensSize) / 2);
  const usable = candidates.filter(
    (candidate) =>
      contains(safeArea, candidate.center) && !insideClearing(keepOut, candidate.center),
  );
  const picked: Array<StopCandidate> = [];
  for (const target of STOP_TARGETS) {
    const point = {
      x: visible.x + visible.width * target.x,
      y: visible.y + visible.height * target.y,
    };
    let best: StopCandidate | undefined;
    for (const candidate of usable) {
      if (
        !picked.includes(candidate) &&
        (!best || distance(candidate.center, point) < distance(best.center, point))
      ) {
        best = candidate;
      }
    }
    if (!best) {
      return null;
    }
    picked.push(best);
  }
  return picked;
}

export function entryPoint(visible: Box, lensSize: number): Point {
  return {
    x: visible.x - strollLensSize(lensSize) * 1.6,
    y: visible.y + visible.height * 0.68,
  };
}

export type LogoStart = { x: number; y: number; scale: number };

export function logoStart(logo: Box, viewport: { width: number; height: number }): LogoStart {
  const size = Math.min(viewport.width * 0.62, viewport.height * 0.5, 360);
  const logoCenter = center(logo);
  return {
    x: viewport.width / 2 - logoCenter.x,
    y: viewport.height / 2 - logoCenter.y,
    scale: Math.max(1, size / logo.width),
  };
}

export type MagnifierPose = {
  offset: number;
  x: number;
  y: number;
  scale: number;
  zoom: number;
  tilt: number;
};

const SAMPLES_PER_MOVE = 36;
const SAMPLES_PER_CLICK = 14;
const LIFT = 0.1;
// Lifting the glass would magnify too; the view is shrunk back so it never exceeds this factor.
const MAX_LIFT_ZOOM = 1.35;
const TILT_DEGREES = 9;
const ARC = 0.16;

function smootherstep(t: number) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOutBack(t: number) {
  const overshoot = 1.70158;
  return 1 + (overshoot + 1) * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
}

function clickDepth(since: number) {
  if (since <= CLICK_PRESS) {
    return CLICK_DEPTH * (1 - (1 - since / CLICK_PRESS) ** 2);
  }
  return CLICK_DEPTH * (1 - easeOutBack((since - CLICK_PRESS) / CLICK_RELEASE));
}

// Exact at both ends, so the last keyframe matches the resting styles.
function lerp(from: number, to: number, t: number) {
  return from * (1 - t) + to * t;
}

function arc(from: Point, to: Point, t: number, side: number): Point {
  const length = distance(from, to) || 1;
  const bulge = length * ARC * side;
  const control = {
    x: (from.x + to.x) / 2 - ((to.y - from.y) / length) * bulge,
    y: (from.y + to.y) / 2 + ((to.x - from.x) / length) * bulge,
  };
  const u = 1 - t;
  return {
    x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
  };
}

// Poses relative to the magnifier's resting place, sampled densely enough to animate linearly.
export function magnifierPath(
  start: Point,
  stops: ReadonlyArray<Point>,
  rest: Point,
  lensSize: number,
) {
  const stopScale = strollLensSize(lensSize) / lensSize;
  const points = [start, ...stops, rest];
  const poses: Array<MagnifierPose> = [];
  let time = 0;
  MAGNIFIER_MOVES.forEach((duration, move) => {
    const from = points[move];
    const to = points[move + 1];
    if (!from || !to) {
      throw new Error(`The magnifier needs ${MAGNIFIER_MOVES.length + 1} points`);
    }
    const scaleFrom = stopScale;
    const scaleTo = move === MAGNIFIER_MOVES.length - 1 ? 1 : stopScale;
    const sway = Math.sign(to.x - from.x) * Math.min(1, Math.abs(to.x - from.x) / 240);
    for (let sample = 0; sample <= SAMPLES_PER_MOVE; sample++) {
      const progress = sample / SAMPLES_PER_MOVE;
      const eased = smootherstep(progress);
      const bump = Math.sin(Math.PI * progress);
      const point = arc(from, to, eased, move % 2 === 0 ? 1 : -1);
      const scale = lerp(scaleFrom, scaleTo, eased) + LIFT * bump;
      poses.push({
        offset: Math.min(1, (time + duration * progress) / MAGNIFIER_DURATION),
        x: point.x - rest.x,
        y: point.y - rest.y,
        scale,
        zoom: Math.min(1, MAX_LIFT_ZOOM / scale),
        tilt: TILT_DEGREES * sway * bump,
      });
    }
    if (move < MAGNIFIER_MOVES.length - 1) {
      const clickStart = time + duration + CLICK_AT;
      for (let sample = 0; sample <= SAMPLES_PER_CLICK; sample++) {
        const since = ((CLICK_PRESS + CLICK_RELEASE) * sample) / SAMPLES_PER_CLICK;
        const scale = stopScale * (1 - clickDepth(since));
        poses.push({
          offset: (clickStart + since) / MAGNIFIER_DURATION,
          x: to.x - rest.x,
          y: to.y - rest.y,
          scale,
          zoom: Math.min(1, MAX_LIFT_ZOOM / scale),
          tilt: 0,
        });
      }
    }
    time += duration + (move < MAGNIFIER_MOVES.length - 1 ? MAGNIFIER_HOLD : 0);
  });
  return poses;
}
