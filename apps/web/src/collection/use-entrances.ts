import type { RefObject } from "react";
import { useLayoutEffect, useRef } from "react";

const ENTRANCE: Array<Keyframe> = [
  { opacity: 0, translate: "0 14px" },
  { opacity: 1, translate: "0 0" },
];
const ENTRANCE_MS = 560;
const FIRST_DELAY_MS = 200;
const STEP_MS = 45;
const MAX_SPAN_MS = 1800;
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

// The entering cards on screen follow one another in grid order, quicker the more there are; those
// off screen enter together after the last one, so scrolling never finds an empty slot for long.
export function entranceDelays(onScreen: ReadonlyArray<boolean>, first: boolean): Array<number> {
  const start = first ? FIRST_DELAY_MS : 0;
  const visible = onScreen.filter(Boolean).length;
  const step = visible > 1 ? Math.min(STEP_MS, MAX_SPAN_MS / (visible - 1)) : 0;
  const offScreen = start + visible * step;
  let order = 0;
  return onScreen.map((seen) => (seen ? start + order++ * step : offScreen));
}

function isOnScreen(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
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
    const delays = entranceDelays(slots.map(isOnScreen), first);
    for (const [index, slot] of slots.entries()) {
      const timing: KeyframeAnimationOptions = {
        duration: ENTRANCE_MS,
        delay: delays[index] ?? 0,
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
