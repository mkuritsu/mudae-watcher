import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { Spotlight } from "../../src/landing/spotlight.tsx";

afterEach(() => {
  cleanup();
});

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
}

function renderSpotlight() {
  const { container } = render(
    <main>
      <Spotlight />
    </main>,
  );
  const spotlight = container.querySelector<HTMLElement>(".spotlight");
  const track = container.querySelector<HTMLElement>(".spotlight__track");
  if (!spotlight || !track) {
    throw new Error("The spotlight did not render");
  }
  return { spotlight, track };
}

describe("Spotlight", () => {
  it("follows the mouse, keeping its copy of the wall in place", async () => {
    const { spotlight, track } = renderSpotlight();

    fireEvent.pointerMove(document, { pointerType: "mouse", clientX: 120, clientY: 80 });
    await nextFrame();

    expect(spotlight.hasAttribute("data-active")).toBe(true);
    for (const element of [spotlight, track]) {
      expect(element.style.getPropertyValue("--spot-x")).toBe("120px");
      expect(element.style.getPropertyValue("--spot-y")).toBe("80px");
    }
  });

  it("ignores touch", async () => {
    const { spotlight } = renderSpotlight();

    fireEvent.pointerMove(document, { pointerType: "touch", clientX: 120, clientY: 80 });
    await nextFrame();

    expect(spotlight.hasAttribute("data-active")).toBe(false);
  });

  it("fades out when the mouse leaves the window", async () => {
    const { spotlight } = renderSpotlight();

    fireEvent.pointerMove(document, { pointerType: "mouse", clientX: 120, clientY: 80 });
    await nextFrame();
    fireEvent.pointerOut(document.body, { pointerType: "mouse", relatedTarget: null });

    expect(spotlight.hasAttribute("data-active")).toBe(false);
  });
});
