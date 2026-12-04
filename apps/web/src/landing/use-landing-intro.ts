import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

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

export type IntroStatus = "waiting" | "playing" | "done";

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
const ASSET_TIMEOUT = 1500;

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

// Centre the glass on the letter's x-height rather than on its whole line box.
function restPoint(focus: DOMRect, scene: DOMRect): Point {
  const box = relativeBox(focus, scene);
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.6 };
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function assetsSettled(logo: HTMLImageElement) {
  const ready = Promise.all([document.fonts.ready, logo.decode().catch(() => undefined)]);
  await Promise.race([ready, wait(ASSET_TIMEOUT)]);
}

function planIntro({ scene, hero, logo, focus, magnifier }: IntroElements): IntroPlan | null {
  const sceneRect = scene.getBoundingClientRect();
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
  const stops = pickStops(
    candidates,
    visible,
    clearing(relativeBox(hero.getBoundingClientRect(), sceneRect)),
    lens,
  );
  if (!stops) {
    return null;
  }
  const logoRect = logo.getBoundingClientRect();
  return {
    reveals: new Map(
      stops.flatMap((stop, index) => {
        const kind = REVEAL_ORDER[index];
        return kind ? [[stop.id, kind] as const] : [];
      }),
    ),
    logo: logoStart(
      { x: logoRect.left, y: logoRect.top, width: logoRect.width, height: logoRect.height },
      viewport,
    ),
    path: magnifierPath(
      entryPoint(visible, lens),
      stops.map((stop) => stop.center),
      restPoint(focus.getBoundingClientRect(), sceneRect),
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
  const skip = useCallback(() => {
    setStatus("done");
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
      const rest = restPoint(focus.getBoundingClientRect(), sceneRect);
      root.style.setProperty("--scene-width", `${sceneRect.width}px`);
      root.style.setProperty("--scene-height", `${sceneRect.height}px`);
      root.style.setProperty("--rest-x", `${rest.x}px`);
      root.style.setProperty("--rest-y", `${rest.y}px`);
      const clear = clearing(relativeBox(hero.getBoundingClientRect(), sceneRect));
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
    assetsSettled(logo)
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
    const logo = logoRef.current;
    const magnifier = magnifierRef.current;
    const zoom = zoomRef.current;
    const track = trackRef.current;
    const frame = frameRef.current;
    if (status !== "playing" || !plan || !logo || !magnifier || !zoom || !track || !frame) {
      return;
    }
    const path = { delay: TIMELINE.magnifier.start, duration: TIMELINE.magnifier.duration };
    const animations = [
      logo.animate(logoKeyframes(plan.logo), {
        duration: TIMELINE.logo.duration,
        fill: "backwards",
      }),
      magnifier.animate(
        plan.path.map(({ offset, x, y, scale }) => ({
          offset,
          transform: `translate(${x}px, ${y}px) scale(${scale})`,
        })),
        { ...path, fill: "backwards" },
      ),
      zoom.animate(
        plan.path.map(({ offset, zoom: factor }) => ({ offset, scale: String(factor) })),
        { ...path, fill: "backwards" },
      ),
      track.animate(
        plan.path.map(({ offset, x, y }) => ({ offset, transform: `translate(${-x}px, ${-y}px)` })),
        { ...path, fill: "backwards" },
      ),
      frame.animate(
        plan.path.map(({ offset, tilt }) => ({ offset, transform: `rotate(${tilt}deg)` })),
        { ...path, fill: "backwards" },
      ),
    ];
    const end = setTimeout(skip, TIMELINE.end);
    const options = { passive: true };
    window.addEventListener("keydown", skip, options);
    window.addEventListener("pointerdown", skip, options);
    window.addEventListener("resize", skip, options);
    return () => {
      clearTimeout(end);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("resize", skip);
      for (const animation of animations) {
        animation.cancel();
      }
    };
  }, [status, plan, skip]);

  useEffect(() => {
    if (status === "done") {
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
