const HOLD_MS = 250;
// Moving further before that is selecting text, not holding.
const SLACK_PX = 10;
const CONTENT =
  "a, button, input, textarea, select, label, summary, img, svg, video, dialog, [contenteditable]";
const TRANSPARENT = new Set(["", "transparent", "rgba(0, 0, 0, 0)"]);

function isPainted(element: Element) {
  const { backgroundColor, backgroundImage } = getComputedStyle(element);
  return !TRANSPARENT.has(backgroundColor) || !["", "none"].includes(backgroundImage);
}

function isOnText(element: Element, x: number, y: number) {
  return [...element.childNodes].some((node) => {
    if (node.nodeType !== Node.TEXT_NODE) {
      return false;
    }
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].some(
      ({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom,
    );
  });
}

// Whether only the backdrop shows at a point of `target`: the layout around the content covers it too.
export function isBackdrop(target: Element, x: number, y: number) {
  const app = target.closest(".app");
  if (!app || target.closest(CONTENT) || isOnText(target, x, y)) {
    return false;
  }
  for (let element: Element | null = target; element !== app; element = element.parentElement) {
    if (!element || isPainted(element)) {
      return false;
    }
  }
  return true;
}

// Holding the left button on the backdrop hides everything over it (`data-peeking` in styles.css)
// until it is let go.
export function watchPeek() {
  const { dataset } = document.documentElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start = { x: 0, y: 0 };

  function stop() {
    clearTimeout(timer);
    timer = undefined;
    delete dataset["peeking"];
  }

  function press(event: PointerEvent) {
    stop();
    const { target, button, ctrlKey, isPrimary, clientX: x, clientY: y } = event;
    // On a Mac, a click with Ctrl is a right click.
    if (button !== 0 || ctrlKey || !isPrimary || !isElement(target) || !isBackdrop(target, x, y)) {
      return;
    }
    start = { x, y };
    timer = setTimeout(() => {
      timer = undefined;
      dataset["peeking"] = "";
    }, HOLD_MS);
  }

  function move({ clientX, clientY }: PointerEvent) {
    if (timer !== undefined && Math.hypot(clientX - start.x, clientY - start.y) > SLACK_PX) {
      stop();
    }
  }

  const controller = new AbortController();
  const { signal } = controller;
  document.addEventListener("pointerdown", press, { signal });
  document.addEventListener("pointermove", move, { signal });
  document.addEventListener("pointerup", stop, { signal });
  document.addEventListener("pointercancel", stop, { signal });
  window.addEventListener("blur", stop, { signal });

  return () => {
    controller.abort();
    stop();
  };
}

function isElement(target: EventTarget | null): target is Element {
  return target !== null && "closest" in target;
}
