import type { RefObject } from "react";
import { useLayoutEffect, useRef } from "react";

import { entranceWave } from "../guilds.ts";

const ENTRANCE: Array<Keyframe> = [
  { opacity: 0, translate: "0 14px" },
  { opacity: 1, translate: "0 0" },
];
const ENTRANCE_MS = 560;
const FIRST_DELAY_MS = 200;
const WAVE_STEP_MS = 60;
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";

type Rendered = { shown: ReadonlySet<string>; known: ReadonlySet<string> };

// Every card enters when the collection first renders; after that, the cards a filter shows again.
// Characters new to the collection (a sync adding them) are left to `useArrivals`.
export function enteringIds(
  previous: Rendered | null,
  shown: ReadonlyArray<string>,
): Array<string> {
  if (!previous) {
    return [...shown];
  }
  return shown.filter((id) => !previous.shown.has(id) && previous.known.has(id));
}

export function entranceDelay(index: number, first: boolean) {
  return (first ? FIRST_DELAY_MS : 0) + entranceWave(index) * WAVE_STEP_MS;
}

export function useEntrances(
  gridRef: RefObject<HTMLElement | null>,
  shown: ReadonlyArray<string>,
  known: ReadonlyArray<string>,
) {
  const rendered = useRef<Rendered | null>(null);

  useLayoutEffect(() => {
    const first = rendered.current === null;
    const entering = new Set(enteringIds(rendered.current, shown));
    rendered.current = { shown: new Set(shown), known: new Set(known) };
    const grid = gridRef.current;
    if (!grid || entering.size === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const slots = Array.from(grid.querySelectorAll<HTMLElement>(":scope > [data-id]")).filter(
      (slot) => entering.has(slot.dataset["id"] ?? ""),
    );
    for (const [index, slot] of slots.entries()) {
      const timing: KeyframeAnimationOptions = {
        duration: ENTRANCE_MS,
        delay: entranceDelay(index, first),
        easing: EASE,
        fill: "both",
      };
      for (const layer of slot.querySelectorAll(
        ":scope > .character-card, :scope > .character-card-overlay",
      )) {
        layer.animate(ENTRANCE, timing);
      }
    }
  }, [gridRef, shown, known]);
}
