import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { updateSettings } from "../src/settings.ts";
import { followTheme } from "../src/theme.ts";

const LIGHT = "(prefers-color-scheme: light)";

const system = Object.assign(new EventTarget(), { matches: false });
let stop: () => void;

function setSystem(light: boolean) {
  system.matches = light;
  system.dispatchEvent(new Event("change"));
}

function isSwitching() {
  return "switching" in document.documentElement.dataset;
}

function shownTheme() {
  return document.documentElement.dataset["theme"];
}

beforeEach(() => {
  vi.useFakeTimers();
  system.matches = false;
  vi.stubGlobal("matchMedia", (query: string) => (query === LIGHT ? system : { matches: false }));
});

afterEach(() => {
  stop();
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("theme", () => {
  it("follows the system by default", () => {
    stop = followTheme();
    expect(shownTheme()).toBe("dark");

    setSystem(true);

    expect(shownTheme()).toBe("light");
  });

  it("keeps the theme chosen, whatever the system does", () => {
    stop = followTheme();

    updateSettings({ theme: "light" });
    expect(shownTheme()).toBe("light");
    updateSettings({ theme: "dark" });
    setSystem(true);
    expect(shownTheme()).toBe("dark");

    updateSettings({ theme: "system" });
    expect(shownTheme()).toBe("light");
  });

  it("eases the colours only while switching", () => {
    stop = followTheme();
    expect(isSwitching()).toBe(false);

    updateSettings({ theme: "light" });
    vi.advanceTimersByTime(400);
    updateSettings({ theme: "dark" });
    vi.advanceTimersByTime(699);
    expect(isSwitching()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(isSwitching()).toBe(false);
    expect(shownTheme()).toBe("dark");
  });
});
