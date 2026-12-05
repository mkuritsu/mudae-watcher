import { describe, expect, it } from "vite-plus/test";

import { COVERS, slug } from "../src/covers.ts";

describe("slug", () => {
  it("names cover files after the character", () => {
    expect(slug("Monkey D. Luffy")).toBe("monkey-d-luffy");
    expect(slug("C.C.")).toBe("c-c");
  });
});

describe("COVERS", () => {
  it("is keyed by slug", () => {
    expect(COVERS.size).toBeGreaterThan(0);
    for (const key of COVERS.keys()) {
      expect(slug(key)).toBe(key);
    }
  });
});
