import type { ReactNode, RefObject } from "react";
import { useEffect, useRef } from "react";

import { placeTip } from "../cursor-tip.ts";

type CursorTipProps = {
  id: string;
  areaRef: RefObject<HTMLElement | null>;
  selector: string;
  children: ReactNode;
};

// A hint that follows the mouse over the elements matching `selector` inside `areaRef`. Elements
// reference it with `aria-describedby`, so it is only decoration for sighted mouse users.
export function CursorTip({ id, areaRef, selector, children }: CursorTipProps) {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = areaRef.current;
    const tip = tipRef.current;
    if (!area || !tip) {
      return;
    }
    let frame = 0;
    let pointer: { x: number; y: number } | undefined;

    const hide = () => {
      pointer = undefined;
      tip.removeAttribute("data-visible");
    };
    const update = () => {
      frame = 0;
      if (!pointer) {
        return;
      }
      const over = document.elementFromPoint(pointer.x, pointer.y)?.closest(selector);
      if (!over) {
        tip.removeAttribute("data-visible");
        return;
      }
      const size = { width: tip.offsetWidth, height: tip.offsetHeight };
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const { x, y } = placeTip(pointer, size, viewport);
      tip.style.setProperty("--tip-x", `${x}px`);
      tip.style.setProperty("--tip-y", `${y}px`);
      tip.setAttribute("data-visible", "");
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        hide();
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      frame ||= requestAnimationFrame(update);
    };

    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", hide);
    window.addEventListener("scroll", hide, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", hide);
      window.removeEventListener("scroll", hide);
    };
  }, [areaRef, selector]);

  return (
    <div className="cursor-tip" id={id} ref={tipRef} aria-hidden="true">
      {children}
    </div>
  );
}
