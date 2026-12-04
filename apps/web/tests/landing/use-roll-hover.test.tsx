import { cleanup, fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { useRollHover } from "../../src/landing/use-roll-hover.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
}

function WallCopy({ name }: { name: string }) {
  return (
    <div className={name}>
      <div data-roll="1">
        <span className="card">one</span>
      </div>
      <div data-roll="2">
        <span className="card">two</span>
      </div>
    </div>
  );
}

function Wall() {
  const ref = useRef<HTMLElement>(null);
  useRollHover(ref);
  return (
    <main ref={ref}>
      <WallCopy name="page" />
      <WallCopy name="lens" />
      <WallCopy name="spotlight" />
    </main>
  );
}

function hovered(container: HTMLElement) {
  return Array.from(container.querySelectorAll("[data-hover]"), (slot) => [
    slot.parentElement?.className,
    slot.getAttribute("data-roll"),
  ]);
}

async function pointAt(element: Element | null) {
  vi.spyOn(document, "elementFromPoint").mockReturnValue(element);
  fireEvent.pointerMove(document, { pointerType: "mouse", clientX: 10, clientY: 10 });
  await nextFrame();
}

describe("useRollHover", () => {
  it("marks the hovered card in every copy of the wall", async () => {
    const { container } = render(<Wall />);

    await pointAt(container.querySelector(".page [data-roll='2'] .card"));

    expect(hovered(container)).toStrictEqual([
      ["page", "2"],
      ["lens", "2"],
      ["spotlight", "2"],
    ]);
  });

  it("moves the mark to the next card and clears it off the wall", async () => {
    const { container } = render(<Wall />);

    await pointAt(container.querySelector(".page [data-roll='2'] .card"));
    await pointAt(container.querySelector(".page [data-roll='1'] .card"));

    expect(hovered(container).map(([, id]) => id)).toStrictEqual(["1", "1", "1"]);

    await pointAt(container.querySelector(".page"));

    expect(hovered(container)).toStrictEqual([]);
  });

  it("ignores touch", async () => {
    const { container } = render(<Wall />);
    vi.spyOn(document, "elementFromPoint").mockReturnValue(
      container.querySelector(".page [data-roll='1'] .card"),
    );

    fireEvent.pointerMove(document, { pointerType: "touch", clientX: 10, clientY: 10 });
    await nextFrame();

    expect(hovered(container)).toStrictEqual([]);
  });
});
