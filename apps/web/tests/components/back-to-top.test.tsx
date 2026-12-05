import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { BackToTop } from "../../src/components/back-to-top.tsx";

let reducedMotion = false;
let frames: Array<FrameRequestCallback>;

function scrollTo(y: number) {
  act(() => {
    vi.stubGlobal("scrollY", y);
    window.dispatchEvent(new Event("scroll"));
    const pending = frames;
    frames = [];
    for (const frame of pending) {
      frame(0);
    }
  });
}

function Page() {
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <main>
      <h2 tabIndex={-1} ref={titleRef}>
        Your collection
      </h2>
      <BackToTop focusRef={titleRef} />
    </main>
  );
}

beforeEach(() => {
  reducedMotion = false;
  frames = [];
  vi.stubGlobal("scrollY", 0);
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  vi.stubGlobal("scrollTo", vi.fn());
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

function button() {
  return screen.getByRole("button", { name: "Back to top", hidden: true });
}

function isShown() {
  return button().classList.contains("back-to-top--visible") && !button().hasAttribute("inert");
}

describe("BackToTop", () => {
  it("stays hidden and out of reach at the top", () => {
    render(<Page />);

    expect(isShown()).toBe(false);
    expect(button().hasAttribute("inert")).toBe(true);
  });

  it("shows as soon as the page is scrolled, and hides back at the top", () => {
    render(<Page />);

    scrollTo(1);
    expect(isShown()).toBe(true);

    scrollTo(0);
    expect(isShown()).toBe(false);
  });

  it("shows straight away on a page that is already scrolled", () => {
    vi.stubGlobal("scrollY", 600);

    render(<Page />);

    expect(isShown()).toBe(true);
  });

  it("lives in the body, outside any transformed ancestor", () => {
    render(<Page />);

    expect(button().parentElement).toBe(document.body);
  });

  it("scrolls smoothly to the top and focuses the heading", () => {
    render(<Page />);
    scrollTo(600);

    fireEvent.click(button());

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your collection" }));
  });

  it("jumps without animation when motion is reduced", () => {
    reducedMotion = true;
    render(<Page />);
    scrollTo(600);

    fireEvent.click(button());

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });
});
