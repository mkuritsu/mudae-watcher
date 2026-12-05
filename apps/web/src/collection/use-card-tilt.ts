import { useCallback } from "react";

import { rimLightFor, tiltAt } from "./tilt.ts";

const TILT_PROPERTIES = ["--tilt-x", "--tilt-y"] as const;

// Tilts the card inside a slot towards the mouse. The slot never moves, so it is what gets measured;
// the card reads the values through inherited custom properties. Touch and reduced motion get none.
export function useCardTilt() {
  return useCallback((slot: HTMLElement | null) => {
    if (!slot || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    let frame = 0;
    let pointer: { x: number; y: number } | null = null;

    function apply() {
      frame = 0;
      if (!slot || !pointer) {
        return;
      }
      const tilt = tiltAt(pointer.x, pointer.y, slot.getBoundingClientRect());
      slot.style.setProperty("--tilt-x", `${tilt.rotateX.toFixed(2)}deg`);
      slot.style.setProperty("--tilt-y", `${tilt.rotateY.toFixed(2)}deg`);
      const rim = rimLightFor(tilt);
      slot.style.setProperty("--rim-angle", `${rim.angle.toFixed(1)}deg`);
      slot.style.setProperty("--rim-strength", rim.strength.toFixed(3));
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== "mouse") {
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      slot?.setAttribute("data-tilting", "");
      frame ||= requestAnimationFrame(apply);
    }

    function leave() {
      pointer = null;
      cancelAnimationFrame(frame);
      frame = 0;
      slot?.removeAttribute("data-tilting");
      // The rim light keeps its last direction while it fades out.
      for (const property of TILT_PROPERTIES) {
        slot?.style.removeProperty(property);
      }
    }

    slot.addEventListener("pointermove", move);
    slot.addEventListener("pointerleave", leave);
    return () => {
      leave();
      slot.removeEventListener("pointermove", move);
      slot.removeEventListener("pointerleave", leave);
    };
  }, []);
}
