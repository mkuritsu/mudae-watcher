import type { RefObject } from "react";
import { useLayoutEffect, useState } from "react";

import { WAVES } from "../guilds.ts";

const ARRIVAL: Array<Keyframe> = [
  { opacity: 0, scale: "0.82" },
  { opacity: 1, scale: "1" },
];
const ARRIVAL_MS = 520;
const WAVE_STEP_MS = 45;
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";

// The arriving cards of one update, in grid order: each pops in a little after the one before.
export function arrivalDelays(count: number): Array<number> {
  return Array.from({ length: count }, (_, index) => Math.min(index, WAVES - 1) * WAVE_STEP_MS);
}

// Characters that join the collection while it is on screen (a sync adding them) pop into their
// slot, in waves, while `useFlip` slides the others aside. Those already there when the page
// opened, or filtered back in, do not. The slot scales, since the card's own `scale` is its hover.
export function useArrivals(gridRef: RefObject<HTMLElement | null>, ids: ReadonlyArray<string>) {
  const [seen] = useState(() => new Set(ids));

  useLayoutEffect(() => {
    const grid = gridRef.current;
    const arrived = ids.filter((id) => !seen.has(id));
    for (const id of arrived) {
      seen.add(id);
    }
    if (!grid || arrived.length === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const slots = new Set(arrived);
    const arriving = Array.from(grid.querySelectorAll<HTMLElement>(":scope > [data-id]")).filter(
      (slot) => slots.has(slot.dataset["id"] ?? ""),
    );
    const delays = arrivalDelays(arriving.length);
    for (const [index, slot] of arriving.entries()) {
      slot.animate(ARRIVAL, {
        duration: ARRIVAL_MS,
        delay: delays[index] ?? 0,
        easing: SPRING,
        fill: "both",
      });
    }
  }, [gridRef, ids, seen]);
}
