import type { RefObject } from "react";
import { useEffect } from "react";

// The page, the magnified copy and the spotlight each draw the wall, so hovering a card marks it
// in every copy instead of relying on :hover, which only the page would get.
export function useRollHover(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    let pointer: { x: number; y: number } | null = null;
    let hovered: string | undefined;
    let marked: Array<Element> = [];
    let frame = 0;
    const hover = (id: string | undefined) => {
      if (id === hovered) {
        return;
      }
      hovered = id;
      for (const slot of marked) {
        slot.removeAttribute("data-hover");
      }
      marked = id === undefined ? [] : Array.from(root.querySelectorAll(`[data-roll="${id}"]`));
      for (const slot of marked) {
        slot.setAttribute("data-hover", "");
      }
    };
    const update = () => {
      frame = 0;
      const target = pointer ? document.elementFromPoint(pointer.x, pointer.y) : null;
      hover(target?.closest("[data-roll]")?.getAttribute("data-roll") ?? undefined);
    };
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(update);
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
        schedule();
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
  }, [rootRef]);
}
