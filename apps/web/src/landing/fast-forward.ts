export type FrozenStyle = { element: Element; values: Record<string, string> };

const FINISH_DURATION = 520;
const FINISH_EASING = "cubic-bezier(0.25, 0.8, 0.25, 1)";
// Wide enough that each wave of cards is painted in a frame of its own.
const WAVE_STAGGER = 40;
// The hero settles in the same order as in the full intro, just much faster.
const FINISH_ORDER: ReadonlyArray<readonly [selector: string, delay: number]> = [
  [".landing__title", 60],
  [".landing__description", 150],
  [".landing__login", 240],
];
// The copies of the wall only show through the glass or around the mouse, so they settle at once
// instead of each adding an animation (and a layer to paint) to the first frame.
const SETTLE_AT_ONCE = ":is(.roll-field--detailed, .roll-field--spotlight)";
const TIMING_KEYS = new Set(["offset", "computedOffset", "easing", "composite"]);
// Chrome leaves custom properties out of `getKeyframes()` for CSS animations.
const CUSTOM_PROPERTIES = ["--wipe"];

function isKeyframeEffect(effect: AnimationEffect | null): effect is KeyframeEffect {
  return effect !== null && "getKeyframes" in effect;
}

function cssProperty(property: string) {
  return property.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function animatedProperties(effect: KeyframeEffect) {
  return [
    ...new Set(
      effect
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter((property) => !TIMING_KEYS.has(property)),
    ),
    ...CUSTOM_PROPERTIES,
  ];
}

// Only reads styles, so the whole page is styled once however many elements are moving.
export function freezeAnimations(root: Element): Array<FrozenStyle> {
  const frozen = new Map<Element, Record<string, string>>();
  const propertiesByName = new Map<string, Array<string>>();
  for (const animation of root.getAnimations({ subtree: true })) {
    const effect = animation.effect;
    if (
      !isKeyframeEffect(effect) ||
      !effect.target ||
      effect.pseudoElement ||
      effect.target.closest(SETTLE_AT_ONCE)
    ) {
      continue;
    }
    const name = "animationName" in animation ? String(animation.animationName) : "";
    const properties = propertiesByName.get(name) ?? animatedProperties(effect);
    if (name) {
      propertiesByName.set(name, properties);
    }
    const style = getComputedStyle(effect.target);
    const values = frozen.get(effect.target) ?? {};
    for (const property of properties) {
      const value = style.getPropertyValue(cssProperty(property));
      if (value) {
        values[property] = value;
      }
    }
    frozen.set(effect.target, values);
  }
  return Array.from(frozen, ([element, values]) => ({ element, values }));
}

function finishDelay(element: Element) {
  const step = FINISH_ORDER.find(([selector]) => element.closest(selector));
  if (step) {
    return step[1];
  }
  return Number(element.closest("[data-wave]")?.getAttribute("data-wave") ?? 0) * WAVE_STAGGER;
}

// All styles are read before any animation starts: interleaving them restyles the page each time.
export function finishFrom(frozen: ReadonlyArray<FrozenStyle>): Array<Animation> {
  const pending = frozen.flatMap(({ element, values }) => {
    const settled = getComputedStyle(element);
    const unsettled = Object.entries(values).filter(
      ([property, value]) => settled.getPropertyValue(cssProperty(property)) !== value,
    );
    return unsettled.length > 0
      ? [{ element, from: Object.fromEntries(unsettled), delay: finishDelay(element) }]
      : [];
  });
  return pending.map(({ element, from, delay }) =>
    element.animate([{ ...from, offset: 0 }], {
      duration: FINISH_DURATION,
      delay,
      easing: FINISH_EASING,
      fill: "both",
    }),
  );
}
