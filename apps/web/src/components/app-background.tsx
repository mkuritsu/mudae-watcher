import { useEffect, useLayoutEffect, useRef } from "react";

import { createPainter } from "../background/painter.ts";
import { watchPeek } from "../background/peek.ts";
import { useScheme } from "../theme.ts";

export function AppBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painterRef = useRef<ReturnType<typeof createPainter>>(null);
  const day = useScheme() === "light";
  const dayRef = useRef(day);

  useEffect(watchPeek, []);

  useLayoutEffect(() => {
    const painter = canvasRef.current && createPainter(canvasRef.current, dayRef.current);
    painterRef.current = painter;
    return () => {
      painter?.destroy();
      painterRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    dayRef.current = day;
    painterRef.current?.setDay(day);
  }, [day]);

  return (
    <div className="app-background" aria-hidden="true">
      <canvas className="app-background__canvas" ref={canvasRef} />
    </div>
  );
}
