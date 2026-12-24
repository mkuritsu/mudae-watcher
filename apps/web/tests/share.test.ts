import { describe, expect, it } from "vite-plus/test";

import { formatShare } from "../src/share.ts";

describe("formatShare", () => {
  it("rounds to one decimal", () => {
    expect(formatShare(1, 3)).toBe("33.3%");
    expect(formatShare(5, 5)).toBe("100%");
    expect(formatShare(0, 5)).toBe("0%");
    expect(formatShare(0, 0)).toBe("0%");
  });

  it("never rounds some to none, or almost all to all", () => {
    expect(formatShare(1, 100_000)).toBe("<0.1%");
    expect(formatShare(99_999, 100_000)).toBe(">99.9%");
  });
});
