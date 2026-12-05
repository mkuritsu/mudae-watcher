import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useCardTilt } from "../../src/collection/use-card-tilt.ts";

function Slot() {
  const tilt = useCardTilt();
  return <li data-testid="slot" ref={tilt} />;
}

function renderSlot() {
  const { getByTestId } = render(<Slot />);
  const slot = getByTestId("slot");
  slot.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 200, height: 300 });
  return slot;
}

let frames: Array<FrameRequestCallback>;

function runFrame() {
  const pending = frames;
  frames = [];
  for (const frame of pending) {
    frame(0);
  }
}

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useCardTilt", () => {
  it("tilts towards the mouse once per frame", () => {
    const slot = renderSlot();

    fireEvent.pointerMove(slot, { pointerType: "mouse", clientX: 150, clientY: 300 });
    fireEvent.pointerMove(slot, { pointerType: "mouse", clientX: 200, clientY: 300 });

    expect(slot.hasAttribute("data-tilting")).toBe(true);
    expect(frames).toHaveLength(1);
    runFrame();
    expect(slot.style.getPropertyValue("--tilt-x")).toBe("-18.00deg");
    expect(slot.style.getPropertyValue("--tilt-y")).toBe("18.00deg");
    expect(slot.style.getPropertyValue("--rim-angle")).toBe("-45.0deg");
    expect(slot.style.getPropertyValue("--rim-strength")).toBe("1.000");
  });

  it("lets the card settle when the mouse leaves", () => {
    const slot = renderSlot();
    fireEvent.pointerMove(slot, { pointerType: "mouse", clientX: 200, clientY: 300 });
    runFrame();

    fireEvent.pointerLeave(slot, { pointerType: "mouse" });

    expect(slot.hasAttribute("data-tilting")).toBe(false);
    expect(slot.style.getPropertyValue("--tilt-x")).toBe("");
    expect(slot.style.getPropertyValue("--rim-angle")).toBe("-45.0deg");
    expect(frames).toHaveLength(0);
  });

  it("ignores touch", () => {
    const slot = renderSlot();

    fireEvent.pointerMove(slot, { pointerType: "touch", clientX: 200, clientY: 300 });

    expect(slot.hasAttribute("data-tilting")).toBe(false);
    expect(frames).toHaveLength(0);
  });
});
