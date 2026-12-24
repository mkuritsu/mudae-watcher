import { afterEach, describe, expect, it } from "vite-plus/test";

import { rememberDestination, takeDestination } from "../src/return-to.ts";

afterEach(() => {
  sessionStorage.clear();
});

describe("takeDestination", () => {
  it("gives the page back once", () => {
    rememberDestination("/servers/1/trading/abc");

    expect(takeDestination()).toBe("/servers/1/trading/abc");
    expect(takeDestination()).toBeNull();
  });

  it.each(["https://evil.example", "//evil.example", String.raw`/\evil.example`])(
    "ignores %s, which leaves the site",
    (href) => {
      rememberDestination(href);

      expect(takeDestination()).toBeNull();
    },
  );
});
