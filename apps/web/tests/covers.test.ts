import { describe, expect, it } from "vite-plus/test";

import { COVERS, slug } from "../src/covers.ts";

describe("slug", () => {
  it("matches names whatever their case and punctuation", () => {
    expect(slug("Monkey D. Luffy")).toBe("monkey-d-luffy");
    expect(slug("C.C.")).toBe("c-c");
  });
});

describe("COVERS", () => {
  it("are mudae.net uploads", () => {
    expect(COVERS.length).toBeGreaterThan(0);
    for (const cover of COVERS) {
      expect(cover.image).toMatch(/^https:\/\/mudae\.net\/uploads\/\d+\/[\w~-]+\.png$/);
    }
  });

  it("names each character once", () => {
    expect(new Set(COVERS.map((cover) => slug(cover.name))).size).toBe(COVERS.length);
  });
});
