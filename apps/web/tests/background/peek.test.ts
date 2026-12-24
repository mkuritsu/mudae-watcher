import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { watchPeek } from "../../src/background/peek.ts";

let stop: () => void;

function fire(type: string, target: EventTarget, init: PointerEventInit = {}) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, ...init }));
}

function find(id: string) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing #${id}`);
  }
  return element;
}

function isPeeking() {
  return "peeking" in document.documentElement.dataset;
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `
    <div id="outside"></div>
    <div class="app">
      <main id="main">
        <button><span id="label">Filters</span></button>
        <div id="panel" style="background-color: rgb(255, 255, 255)"><div id="inside"></div></div>
      </main>
    </div>`;
  stop = watchPeek();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("peeking at the backdrop", () => {
  it("starts after holding it for a quarter of a second and ends at once on letting go", () => {
    fire("pointerdown", find("main"));
    vi.advanceTimersByTime(249);
    expect(isPeeking()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(isPeeking()).toBe(true);
    fire("pointermove", find("main"), { clientX: 300 });
    expect(isPeeking()).toBe(true);

    fire("pointerup", document);
    expect(isPeeking()).toBe(false);
  });

  it("does not start when let go, or dragged, before that", () => {
    fire("pointerdown", find("main"));
    fire("pointerup", document);
    vi.advanceTimersByTime(2000);
    expect(isPeeking()).toBe(false);

    fire("pointerdown", find("main"));
    fire("pointermove", find("main"), { clientX: 40 });
    vi.advanceTimersByTime(2000);
    expect(isPeeking()).toBe(false);
  });

  it("only starts on the backdrop itself, with the left button", () => {
    for (const id of ["label", "panel", "inside", "outside"]) {
      fire("pointerdown", find(id));
      vi.advanceTimersByTime(2000);
      expect(isPeeking()).toBe(false);
    }

    fire("pointerdown", find("main"), { button: 2 });
    vi.advanceTimersByTime(2000);
    expect(isPeeking()).toBe(false);
  });

  it("ends when the window loses the mouse", () => {
    fire("pointerdown", find("main"));
    vi.advanceTimersByTime(250);

    window.dispatchEvent(new Event("blur"));

    expect(isPeeking()).toBe(false);
  });
});
