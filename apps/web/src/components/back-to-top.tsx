import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type BackToTopProps = {
  // Takes the focus back at the top, since the button then hides itself.
  focusRef: RefObject<HTMLElement | null>;
};

function useScrolled() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      setScrolled(window.scrollY > 0);
    }
    function onScroll() {
      frame ||= requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return scrolled;
}

// Rendered into the body: a transformed or contained ancestor would pin a fixed button to itself.
export function BackToTop({ focusRef }: BackToTopProps) {
  const visible = useScrolled();

  function scrollUp() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    focusRef.current?.focus({ preventScroll: true });
  }

  return createPortal(
    <button
      className={`back-to-top${visible ? " back-to-top--visible" : ""}`}
      type="button"
      aria-label="Back to top"
      inert={!visible}
      onClick={scrollUp}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 19V5M6 11l6-6 6 6" />
      </svg>
    </button>,
    document.body,
  );
}
