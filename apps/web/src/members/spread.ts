// Where each person sits around the server's icon, in a stage whose radius is 1 and whose centre
// is (0, 0): a single ring for a few, else a sunflower spiral that fills the disc evenly.

export type Spot = {
  x: number;
  y: number;
  // From the centre: 0 for the innermost spot, 1 for the outermost.
  wave: number;
};

export type Spread = {
  spots: Array<Spot>;
  // Every avatar's diameter.
  size: number;
};

// Kept free around the centre, for the server's icon.
export const HOLE = 0.3;
const MAX_SIZE = 0.3;
const RING_UP_TO = 8;
const RING_RADIUS = 0.64;
// How much of the room each avatar takes, leaving a gap around it.
const FILL = 0.8;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const START_ANGLE = -Math.PI / 2;

export function spreadAround(count: number): Spread {
  if (count <= 0) {
    return { spots: [], size: 0 };
  }
  return count <= RING_UP_TO ? ring(count) : spiral(count);
}

function ring(count: number): Spread {
  const size =
    count === 1 ? MAX_SIZE : Math.min(MAX_SIZE, 2 * RING_RADIUS * Math.sin(Math.PI / count) * FILL);
  const spots = Array.from({ length: count }, (_, index) =>
    spot(RING_RADIUS, START_ANGLE + (index * 2 * Math.PI) / count, 0),
  );
  return { spots, size };
}

// Each spot gets an equal share of the ring between the hole and the edge, which depends on the
// avatar's size, so the size is settled by a few rounds of fixed-point iteration.
function spiral(count: number): Spread {
  let size = MAX_SIZE;
  for (let round = 0; round < 6; round++) {
    const { inner, outer } = bounds(size);
    size = Math.min(MAX_SIZE, FILL * 2 * Math.sqrt((outer ** 2 - inner ** 2) / count));
  }
  const { inner, outer } = bounds(size);
  const spots = Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt(inner ** 2 + ((outer ** 2 - inner ** 2) * (index + 0.5)) / count);
    return spot(radius, START_ANGLE + index * GOLDEN_ANGLE, (radius - inner) / (outer - inner));
  });
  return { spots, size };
}

function bounds(size: number) {
  return { inner: HOLE + size / 2, outer: 1 - size / 2 };
}

function spot(radius: number, angle: number, wave: number): Spot {
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), wave };
}
