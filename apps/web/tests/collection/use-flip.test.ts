import { describe, expect, it } from "vite-plus/test";

import { parseTranslate } from "../../src/collection/use-flip.ts";

describe("parseTranslate", () => {
  it("reads no translation as the origin", () => {
    expect(parseTranslate("none")).toEqual({ x: 0, y: 0 });
    expect(parseTranslate("")).toEqual({ x: 0, y: 0 });
  });

  it("reads both axes in pixels", () => {
    expect(parseTranslate("-12.5px 40px")).toEqual({ x: -12.5, y: 40 });
  });

  it("reads a single value as a horizontal translation", () => {
    expect(parseTranslate("8px")).toEqual({ x: 8, y: 0 });
  });
});
