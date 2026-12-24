import type { TouchEvent } from "react";
import { useEffect, useRef, useState } from "react";

// Shorter than the long press that opens a phone's own context menu.
const HOLD_MS = 400;
// Moving further is scrolling, not holding.
const SLACK_PX = 10;

type Hold = {
  onStart: (element: HTMLElement) => void;
  onRelease: () => void;
};

// Holding a finger on an element. `onRelease` runs inside the `touchend`, since browsers refuse to
// write to the clipboard from a timer.
export function useHold({ onStart, onRelease }: Hold) {
  const [held, setHeld] = useState(false);
  const touch = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  function stop() {
    clearTimeout(touch.current?.timer);
    touch.current = null;
    setHeld(false);
  }

  useEffect(
    () => () => {
      clearTimeout(touch.current?.timer);
    },
    [],
  );

  return {
    held,
    handlers: {
      onTouchStart: ({ currentTarget, touches }: TouchEvent<HTMLElement>) => {
        stop();
        const finger = touches[0];
        if (!finger || touches.length > 1) {
          return;
        }
        const timer = setTimeout(() => {
          setHeld(true);
          onStart(currentTarget);
        }, HOLD_MS);
        touch.current = { x: finger.clientX, y: finger.clientY, timer };
      },
      onTouchMove: ({ touches }: TouchEvent<HTMLElement>) => {
        const finger = touches[0];
        const start = touch.current;
        if (
          start &&
          finger &&
          Math.hypot(finger.clientX - start.x, finger.clientY - start.y) > SLACK_PX
        ) {
          stop();
        }
      },
      onTouchEnd: (event: TouchEvent<HTMLElement>) => {
        if (held) {
          // Else some browsers follow it with a click.
          event.preventDefault();
          onRelease();
        }
        stop();
      },
      onTouchCancel: stop,
      onContextMenu: (event: { preventDefault: () => void }) => {
        if (touch.current) {
          event.preventDefault();
        }
      },
    },
  };
}
