import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";

type Point = { x: number; y: number };

const MOVE_MS = 420;
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";

export function parseTranslate(value: string): Point {
  if (value === "none" || value === "") {
    return { x: 0, y: 0 };
  }
  const [x = "0", y = "0"] = value.split(" ");
  return { x: Number.parseFloat(x), y: Number.parseFloat(y) };
}

function slotsOf(grid: HTMLElement) {
  return Array.from(grid.querySelectorAll<HTMLElement>(":scope > [data-id]"));
}

function layoutPosition(slot: HTMLElement): Point {
  return { x: slot.offsetLeft, y: slot.offsetTop };
}

// Slides every card from where it was to where a new order or filter puts it ("FLIP"). Positions
// are layout offsets, which transforms never change; a card still sliding starts again from where it
// is on screen. A card a filter hid is forgotten, so it enters in place when shown again
// (`useEntrances`).
export function useFlip(gridRef: RefObject<HTMLElement | null>, order: unknown) {
  const positions = useRef(new Map<string, Point>());
  const moves = useRef(new WeakMap<HTMLElement, Animation>());

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) {
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const plans = slotsOf(grid).map((slot) => {
      const id = slot.dataset["id"] ?? "";
      const last = layoutPosition(slot);
      const previous = positions.current.get(id);
      const offset = parseTranslate(getComputedStyle(slot).translate);
      const first = previous && { x: previous.x + offset.x, y: previous.y + offset.y };
      return { slot, id, first, last };
    });
    positions.current = new Map(plans.map(({ id, last }) => [id, last]));
    for (const { slot, first, last } of plans) {
      if (reduced || !first) {
        continue;
      }
      const dx = first.x - last.x;
      const dy = first.y - last.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        continue;
      }
      moves.current.get(slot)?.cancel();
      moves.current.set(
        slot,
        slot.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], {
          duration: MOVE_MS,
          easing: EASE,
          fill: "both",
        }),
      );
    }
  }, [gridRef, order]);

  // A resize moves cards without a new order: start the next slide from where they are now.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) {
      return;
    }
    const observer = new ResizeObserver(() => {
      for (const slot of slotsOf(grid)) {
        positions.current.set(slot.dataset["id"] ?? "", layoutPosition(slot));
      }
    });
    observer.observe(grid);
    return () => {
      observer.disconnect();
    };
  }, [gridRef]);
}
