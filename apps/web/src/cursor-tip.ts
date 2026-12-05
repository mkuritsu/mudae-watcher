export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

const OFFSET = 16;
const MARGIN = 8;

// Below and right of the cursor, flipped to the other side where it would leave the viewport.
export function placeTip(pointer: Point, tip: Size, viewport: Size): Point {
  let x = pointer.x + OFFSET;
  let y = pointer.y + OFFSET;
  if (x + tip.width > viewport.width - MARGIN) {
    x = pointer.x - OFFSET - tip.width;
  }
  if (y + tip.height > viewport.height - MARGIN) {
    y = pointer.y - OFFSET - tip.height;
  }
  return { x: Math.max(MARGIN, x), y: Math.max(MARGIN, y) };
}
