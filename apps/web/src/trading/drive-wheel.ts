import type { Motion } from "./wheel.ts";
import { follow, restOf, shortestTurn, visibility, wrap } from "./wheel.ts";

const SCROLL_PX_PER_PERSON = 90;
const DRAG_PX_PER_PERSON = 120;
const SCROLL_END_MS = 110;
const DRAG_FROM_PX = 5;
const FLICK_SECONDS = 0.22;
const FLICK_WITHIN_MS = 60;
const LINE_PX = 40;
const MAX_FRAME_SECONDS = 0.05;

type WheelOptions = {
  people: number;
  start: number;
  onPass: (person: number) => void;
};

export type WheelDriver = {
  turnTo: (person: number) => void;
  turnBy: (step: number) => number;
  stop: () => void;
};

type Drag = { x: number; from: number; moved: boolean; lastX: number; lastTime: number };

function scrolledPx(event: WheelEvent, pagePx: number): number {
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  switch (event.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      return delta * LINE_PX;
    case WheelEvent.DOM_DELTA_PAGE:
      return delta * pagePx;
    default:
      return delta;
  }
}

export function driveWheel(
  track: HTMLElement,
  { people, start, onPass }: WheelOptions,
): WheelDriver {
  const slots = Array.from(track.querySelectorAll<HTMLElement>(":scope > .partner-slot"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const listening = new AbortController();
  const { signal } = listening;
  let motion: Motion = { position: start, velocity: 0 };
  let target = start;
  let picked = start;
  let frame: number | null = null;
  let lastFrame: number | null = null;
  let drag: Drag | null = null;
  let dragged = false;
  let scrollStart: number | null = null;
  let scrollEnd: ReturnType<typeof setTimeout> | undefined;

  function draw() {
    for (const [index, slot] of slots.entries()) {
      const offset = shortestTurn(motion.position, index, slots.length);
      const shown = visibility(Math.abs(offset), slots.length);
      slot.style.setProperty("--side", String(Math.sign(offset)));
      slot.style.setProperty("--away", Math.abs(offset).toFixed(4));
      slot.style.setProperty("--shown", shown.toFixed(3));
      slot.toggleAttribute("data-hidden", shown === 0);
    }
  }

  function pass() {
    const person = wrap(Math.round(motion.position), people);
    if (person !== picked) {
      picked = person;
      onPass(person);
    }
  }

  function step(now: number) {
    const seconds = lastFrame === null ? 1 / 60 : (now - lastFrame) / 1000;
    lastFrame = now;
    if (!drag?.moved) {
      motion = reduced.matches
        ? { position: target, velocity: 0 }
        : follow(motion, target, Math.min(seconds, MAX_FRAME_SECONDS));
    }
    const resting = Math.abs(motion.position - target) < 0.001 && Math.abs(motion.velocity) < 0.01;
    if (resting) {
      motion = { position: target, velocity: 0 };
    }
    draw();
    if (scrollStart !== null || drag?.moved || picked !== wrap(Math.round(target), people)) {
      pass();
    }
    if (resting) {
      frame = null;
      lastFrame = null;
    } else {
      frame = requestAnimationFrame(step);
    }
  }

  function wake() {
    frame ??= requestAnimationFrame(step);
  }

  function endScroll() {
    clearTimeout(scrollEnd);
    if (scrollStart !== null) {
      target = restOf(scrollStart, target);
      scrollStart = null;
      wake();
    }
  }

  function turnBy(by: number): number {
    endScroll();
    target = Math.round(target) + by;
    picked = wrap(target, people);
    wake();
    return picked;
  }

  track.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) {
        return;
      }
      event.preventDefault();
      scrollStart ??= target;
      target += scrolledPx(event, track.clientWidth) / SCROLL_PX_PER_PERSON;
      clearTimeout(scrollEnd);
      scrollEnd = setTimeout(endScroll, SCROLL_END_MS);
      wake();
    },
    { passive: false, signal },
  );

  track.addEventListener(
    "pointerdown",
    ({ button, isPrimary, clientX, timeStamp }) => {
      dragged = false;
      if (button === 0 && isPrimary) {
        drag = {
          x: clientX,
          from: motion.position,
          moved: false,
          lastX: clientX,
          lastTime: timeStamp,
        };
      }
    },
    { signal },
  );

  track.addEventListener(
    "pointermove",
    ({ pointerId, clientX, timeStamp }) => {
      if (!drag) {
        return;
      }
      if (!drag.moved) {
        if (Math.abs(clientX - drag.x) < DRAG_FROM_PX) {
          return;
        }
        endScroll();
        track.setPointerCapture(pointerId);
        drag = { ...drag, x: clientX, from: motion.position, moved: true };
        motion = { ...motion, velocity: 0 };
        dragged = true;
      }
      const seconds = Math.max(timeStamp - drag.lastTime, 1) / 1000;
      const speed = (drag.lastX - clientX) / DRAG_PX_PER_PERSON / seconds;
      target = drag.from + (drag.x - clientX) / DRAG_PX_PER_PERSON;
      motion = { position: target, velocity: motion.velocity * 0.4 + speed * 0.6 };
      drag = { ...drag, lastX: clientX, lastTime: timeStamp };
      wake();
    },
    { signal },
  );

  function release({ timeStamp }: PointerEvent) {
    if (drag?.moved) {
      if (timeStamp - drag.lastTime > FLICK_WITHIN_MS) {
        motion = { ...motion, velocity: 0 };
      }
      target = Math.round(motion.position + motion.velocity * FLICK_SECONDS);
      wake();
    }
    drag = null;
  }
  track.addEventListener("pointerup", release, { signal });
  track.addEventListener("pointercancel", release, { signal });

  track.addEventListener(
    "click",
    (event) => {
      if (dragged) {
        dragged = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { capture: true, signal },
  );

  draw();
  return {
    turnTo: (person) => {
      turnBy(shortestTurn(wrap(Math.round(target), people), person, people));
    },
    turnBy,
    stop: () => {
      listening.abort();
      clearTimeout(scrollEnd);
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    },
  };
}
