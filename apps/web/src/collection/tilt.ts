export const MAX_TILT_DEG = 18;

export type Box = { left: number; top: number; width: number; height: number };

export type Tilt = { rotateX: number; rotateY: number };

export type RimLight = { angle: number; strength: number };

// -1 at the left/top edge, 1 at the right/bottom edge.
function fromCentre(position: number, start: number, size: number) {
  if (size <= 0) {
    return 0;
  }
  const offset = ((position - start) / size) * 2 - 1;
  return Math.min(1, Math.max(-1, offset));
}

// The part of the card under the pointer sinks away from the viewer: in CSS, rotateY(+) pushes the
// right edge back and rotateX(+) brings the bottom edge forward.
export function tiltAt(x: number, y: number, box: Box, maxDeg = MAX_TILT_DEG): Tilt {
  const pointerX = fromCentre(x, box.left, box.width);
  const pointerY = fromCentre(y, box.top, box.height);
  return { rotateX: -pointerY * maxDeg, rotateY: pointerX * maxDeg };
}

// The rim light catches the edge the tilt brings towards the viewer. The angle is a CSS gradient
// angle pointing at that edge (0 is the top); the strength grows with the tilt, from 0 to 1.
export function rimLightFor({ rotateX, rotateY }: Tilt, maxDeg = MAX_TILT_DEG): RimLight {
  const strength = maxDeg > 0 ? Math.min(1, Math.hypot(rotateX, rotateY) / maxDeg) : 0;
  if (strength === 0) {
    return { angle: 0, strength: 0 };
  }
  return { angle: (Math.atan2(-rotateY, -rotateX) * 180) / Math.PI, strength };
}
