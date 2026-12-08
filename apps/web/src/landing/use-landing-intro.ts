import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { FrozenStyle } from "./fast-forward.ts";
import { finishFrom, freezeAnimations } from "./fast-forward.ts";
import type { Box, LogoStart, MagnifierPose, Point, RevealKind } from "./intro.ts";
import {
  REVEAL_ORDER,
  TIMELINE,
  center,
  clearing,
  entryPoint,
  logoStart,
  magnifierPath,
  pickStops,
  timelineProperties,
} from "./intro.ts";

// "played" and "done" both show the settled page; after "played" the intro's animations stay on
// their last frame, because dropping their layers would redraw everything a fraction of a pixel off.
export type IntroStatus = "waiting" | "playing" | "finishing" | "played" | "done";

type IntroPlan = {
  reveals: ReadonlyMap<number, RevealKind>;
  logo: LogoStart;
  path: Array<MagnifierPose>;
};

type IntroElements = {
  scene: HTMLDivElement;
  hero: HTMLDivElement;
  logo: HTMLImageElement;
  focus: HTMLSpanElement;
  magnifier: HTMLDivElement;
};

const NO_REVEALS: ReadonlyMap<number, RevealKind> = new Map();
const NOTHING_TO_SKIP = () => undefined;
const ASSET_TIMEOUT = 3000;

// Played once per page load: coming back (e.g. after logging out) shows the settled page.
let introSeen = false;

function shouldPlay(enabled: boolean) {
  return enabled && !introSeen && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function relativeBox(rect: DOMRect, origin: DOMRect): Box {
  return {
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
  };
}

// happy-dom answers `offsetParent` with undefined.
function isHTMLElement(element: Element | null | undefined): element is HTMLElement {
  return element !== null && element !== undefined && "offsetLeft" in element;
}

// Layout offsets ignore the intro's transforms, so this is where an element of the hero settles.
// They are summed up to the hero because Chrome makes a transformed ancestor the offset parent.
function settledBox(element: HTMLElement, hero: HTMLElement, origin: DOMRect): Box {
  const heroRect = hero.getBoundingClientRect();
  let x = heroRect.left - origin.left;
  let y = heroRect.top - origin.top;
  let current: HTMLElement | null = element;
  while (current && current !== hero) {
    x += current.offsetLeft;
    y += current.offsetTop;
    const parent: Element | null = current.offsetParent;
    current = isHTMLElement(parent) ? parent : null;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

// Centre the glass on the letter's x-height rather than on its whole line box.
function restPoint(focus: Box): Point {
  return { x: focus.x + focus.width / 2, y: focus.y + focus.height * 0.6 };
}

function timelineNow() {
  const now = document.timeline.currentTime;
  return typeof now === "number" ? now : performance.now();
}

function sameReveals(a: ReadonlyMap<number, RevealKind>, b: ReadonlyMap<number, RevealKind>) {
  return a.size === b.size && Array.from(a).every(([id, kind]) => b.get(id) === kind);
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function assetsSettled(logo: HTMLImageElement, scene: HTMLElement) {
  const images = [logo, ...scene.querySelectorAll<HTMLImageElement>(".roll-card__art")];
  const ready = Promise.all([
    document.fonts.ready,
    ...images.map((image) => image.decode().catch(() => undefined)),
  ]);
  await Promise.race([ready, wait(ASSET_TIMEOUT)]);
}

function planIntro({ scene, hero, logo, focus, magnifier }: IntroElements): IntroPlan | null {
  const sceneRect = scene.getBoundingClientRect();
  const heroRect = hero.getBoundingClientRect();
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const visible: Box = { x: -sceneRect.left, y: -sceneRect.top, ...viewport };
  const candidates = Array.from(scene.querySelectorAll<HTMLElement>("[data-roll]")).flatMap(
    (card) => {
      const rect = card.getBoundingClientRect();
      return rect.width > 0
        ? [{ id: Number(card.dataset["roll"]), center: center(relativeBox(rect, sceneRect)) }]
        : [];
    },
  );
  const lens = magnifier.offsetWidth;
  const stops = pickStops(candidates, visible, clearing(relativeBox(heroRect, sceneRect)), lens);
  if (!stops) {
    return null;
  }
  return {
    reveals: new Map(
      stops.flatMap((stop, index) => {
        const kind = REVEAL_ORDER[index];
        return kind ? [[stop.id, kind] as const] : [];
      }),
    ),
    logo: logoStart(settledBox(logo, hero, new DOMRect()), viewport),
    path: magnifierPath(
      entryPoint(visible, lens),
      stops.map((stop) => stop.center),
      restPoint(settledBox(focus, hero, sceneRect)),
      lens,
    ),
  };
}

function logoKeyframes({ x, y, scale }: LogoStart): Array<Keyframe> {
  const big = `translate(${x}px, ${y}px) scale(${scale})`;
  return [
    {
      offset: 0,
      opacity: 0,
      transform: `${big} scale(0.92)`,
      filter: "blur(16px)",
      easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
    },
    {
      offset: TIMELINE.logo.fadeIn / TIMELINE.logo.duration,
      opacity: 1,
      transform: big,
      filter: "blur(0px)",
    },
    {
      offset: TIMELINE.logo.shrinkAt / TIMELINE.logo.duration,
      opacity: 1,
      transform: big,
      filter: "blur(0px)",
      easing: "cubic-bezier(0.7, 0, 0.2, 1)",
    },
    { offset: 1, opacity: 1, transform: "none", filter: "blur(0px)" },
  ];
}

export function useLandingIntro(enabled: boolean) {
  const rootRef = useRef<HTMLElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const focusRef = useRef<HTMLSpanElement>(null);
  const magnifierRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<SVGSVGElement>(null);
  const [status, setStatus] = useState<IntroStatus>(() =>
    shouldPlay(enabled) ? "waiting" : "done",
  );
  const [plan, setPlan] = useState<IntroPlan | null>(null);
  const frozenRef = useRef<Array<FrozenStyle>>([]);
  const startRef = useRef<number | null>(null);
  const fastForwardRef = useRef<() => void>(NOTHING_TO_SKIP);
  const skip = useCallback(() => {
    fastForwardRef.current();
  }, []);

  // The magnifier and its magnified copy of the page are placed from measured geometry.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const scene = sceneRef.current;
    const hero = heroRef.current;
    const focus = focusRef.current;
    if (!root || !scene || !hero || !focus) {
      return;
    }
    for (const [name, value] of timelineProperties()) {
      root.style.setProperty(name, value);
    }
    const update = () => {
      const sceneRect = scene.getBoundingClientRect();
      const heroRect = hero.getBoundingClientRect();
      const rest = restPoint(settledBox(focus, hero, sceneRect));
      root.style.setProperty("--scene-width", `${sceneRect.width}px`);
      root.style.setProperty("--scene-height", `${sceneRect.height}px`);
      root.style.setProperty("--rest-x", `${rest.x}px`);
      root.style.setProperty("--rest-y", `${rest.y}px`);
      const clear = clearing(relativeBox(heroRect, sceneRect));
      root.style.setProperty("--clear-x", `${clear.center.x}px`);
      root.style.setProperty("--clear-y", `${clear.center.y}px`);
      root.style.setProperty("--clear-width", `${clear.radiusX}px`);
      root.style.setProperty("--clear-height", `${clear.radiusY}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scene);
    observer.observe(hero);
    observer.observe(focus);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (status !== "waiting") {
      return;
    }
    const scene = sceneRef.current;
    const hero = heroRef.current;
    const logo = logoRef.current;
    const focus = focusRef.current;
    const magnifier = magnifierRef.current;
    if (!scene || !hero || !logo || !focus || !magnifier) {
      setStatus("done");
      return;
    }
    let active = true;
    assetsSettled(logo, scene)
      .then(() => planIntro({ scene, hero, logo, focus, magnifier }))
      .then(
        (next) => {
          if (!active) {
            return;
          }
          setPlan(next);
          setStatus(next ? "playing" : "done");
        },
        (error: unknown) => {
          console.error("Skipping the landing intro", error);
          setStatus("done");
        },
      );
    return () => {
      active = false;
    };
  }, [status]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const scene = sceneRef.current;
    const hero = heroRef.current;
    const logo = logoRef.current;
    const focus = focusRef.current;
    const magnifier = magnifierRef.current;
    const zoom = zoomRef.current;
    const track = trackRef.current;
    const frame = frameRef.current;
    if (
      status !== "playing" ||
      !plan ||
      !root ||
      !scene ||
      !hero ||
      !logo ||
      !focus ||
      !magnifier ||
      !zoom ||
      !track ||
      !frame
    ) {
      return;
    }
    const start = startRef.current ?? timelineNow();
    startRef.current = start;
    const path = { delay: TIMELINE.magnifier.start, duration: TIMELINE.magnifier.duration };
    const animations = [
      logo.animate(logoKeyframes(plan.logo), {
        duration: TIMELINE.logo.duration,
        fill: "both",
      }),
      magnifier.animate(
        plan.path.map(({ offset, x, y, scale }) => ({
          offset,
          transform: `translate(${x}px, ${y}px) scale(${scale})`,
        })),
        { ...path, fill: "both" },
      ),
      zoom.animate(
        plan.path.map(({ offset, zoom: factor }) => ({ offset, scale: String(factor) })),
        { ...path, fill: "both" },
      ),
      track.animate(
        plan.path.map(({ offset, x, y }) => ({ offset, transform: `translate(${-x}px, ${-y}px)` })),
        { ...path, fill: "both" },
      ),
      frame.animate(
        plan.path.map(({ offset, tilt }) => ({ offset, transform: `rotate(${tilt}deg)` })),
        { ...path, fill: "both" },
      ),
    ];
    // One clock for every animation, so a re-plan (or a reveal moving to another card) stays in step.
    // A cover's fade-in transition is not part of the intro, so it keeps its own clock.
    for (const animation of root.getAnimations({ subtree: true })) {
      if (animation.startTime !== start && !("transitionProperty" in animation)) {
        animation.startTime = start;
      }
    }
    let ended = false;
    const end = setTimeout(
      () => {
        ended = true;
        setStatus("played");
      },
      TIMELINE.end - (timelineNow() - start),
    );
    let skipped = false;
    fastForwardRef.current = () => {
      if (!skipped) {
        skipped = true;
        frozenRef.current = freezeAnimations(root);
        setStatus("finishing");
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0) {
        fastForwardRef.current();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === " ") {
        event.preventDefault();
        fastForwardRef.current();
      }
    };
    let replan = 0;
    const onResize = () => {
      cancelAnimationFrame(replan);
      replan = requestAnimationFrame(() => {
        const next = planIntro({ scene, hero, logo, focus, magnifier });
        if (!next) {
          fastForwardRef.current();
          return;
        }
        setPlan((current) =>
          current && sameReveals(current.reveals, next.reveals)
            ? { ...next, reveals: current.reveals }
            : next,
        );
      });
    };
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      clearTimeout(end);
      cancelAnimationFrame(replan);
      fastForwardRef.current = NOTHING_TO_SKIP;
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      if (!ended) {
        for (const animation of animations) {
          animation.cancel();
        }
      }
    };
  }, [status, plan]);

  useLayoutEffect(() => {
    if (status !== "finishing") {
      return;
    }
    const animations = finishFrom(frozenRef.current);
    frozenRef.current = [];
    let active = true;
    let finished = false;
    Promise.all(animations.map((animation) => animation.finished)).then(
      () => {
        if (active) {
          finished = true;
          setStatus("done");
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
      if (!finished) {
        for (const animation of animations) {
          animation.cancel();
        }
      }
    };
  }, [status]);

  useEffect(() => {
    if (status === "played" || status === "done") {
      introSeen = true;
    }
  }, [status]);

  return {
    status,
    reveals: plan?.reveals ?? NO_REVEALS,
    skip,
    refs: {
      root: rootRef,
      scene: sceneRef,
      hero: heroRef,
      logo: logoRef,
      focus: focusRef,
      magnifier: magnifierRef,
      zoom: zoomRef,
      track: trackRef,
      frame: frameRef,
    },
  };
}
