export type Motion = { position: number; velocity: number };

const STIFFNESS = 17;
const NUDGE = 0.03;

export function wrap(index: number, count: number): number {
  return ((index % count) + count) % count;
}

export function shortestTurn(from: number, to: number, count: number): number {
  const ahead = wrap(to - from, count);
  return ahead > count / 2 ? ahead - count : ahead;
}

export function follow({ position, velocity }: Motion, target: number, seconds: number): Motion {
  const away = position - target;
  const pull = (velocity + STIFFNESS * away) * seconds;
  const decay = Math.exp(-STIFFNESS * seconds);
  return {
    position: target + (away + pull) * decay,
    velocity: (velocity - STIFFNESS * pull) * decay,
  };
}

export function restOf(start: number, end: number): number {
  const rest = Math.round(end);
  const moved = end - start;
  return rest === Math.round(start) && Math.abs(moved) > NUDGE ? rest + Math.sign(moved) : rest;
}

export function visibility(away: number, count: number): number {
  return Math.min(1, Math.max(0, count - 2 * away));
}
