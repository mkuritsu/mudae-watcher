import { useEffect, useRef } from "react";

import type { RevealKind } from "./intro.ts";
import { RollField } from "./roll-field.tsx";

const NO_REVEALS: ReadonlyMap<number, RevealKind> = new Map();

// A full-colour copy of the wall, shown in a circle around the mouse. Both layers move in
// opposite directions, so the copy stays aligned with the page and nothing is repainted.
export function Spotlight() {
  const ref = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const spotlight = ref.current;
    const track = trackRef.current;
    const container = spotlight?.parentElement;
    if (!spotlight || !track || !container) {
      return;
    }
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    const place = () => {
      frame = 0;
      if (!pointer) {
        return;
      }
      const box = container.getBoundingClientRect();
      const x = `${pointer.x - box.left}px`;
      const y = `${pointer.y - box.top}px`;
      for (const element of [spotlight, track]) {
        element.style.setProperty("--spot-x", x);
        element.style.setProperty("--spot-y", y);
      }
      spotlight.toggleAttribute("data-active", true);
    };
    const schedule = () => {
      if (pointer && !frame) {
        frame = requestAnimationFrame(place);
      }
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse") {
        pointer = { x: event.clientX, y: event.clientY };
        schedule();
      }
    };
    const leave = (event: PointerEvent) => {
      if (event.relatedTarget === null) {
        pointer = null;
        spotlight.toggleAttribute("data-active", false);
      }
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerout", leave, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", leave);
      window.removeEventListener("scroll", schedule);
    };
  }, []);

  return (
    <div className="spotlight" ref={ref} aria-hidden="true" inert>
      <div className="spotlight__track" ref={trackRef}>
        <div className="landing__backdrop" />
        <RollField variant="spotlight" reveals={NO_REVEALS} />
      </div>
    </div>
  );
}
