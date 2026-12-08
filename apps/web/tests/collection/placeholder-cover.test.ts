import { describe, expect, it } from "vite-plus/test";

import { placeholderCover } from "../../src/collection/placeholder-cover.ts";
import { COVERS } from "../../src/covers.ts";

describe("placeholderCover", () => {
  it("uses the character's own cover when there is one", () => {
    expect(placeholderCover({ id: "1", name: "Frieren" })).toBe(
      COVERS.find((cover) => cover.name === "Frieren")?.image,
    );
  });

  it("picks a stable cover for other characters", () => {
    const cover = placeholderCover({ id: "7097270", name: "Someone Unknown" });

    expect(COVERS.map(({ image }) => image)).toContain(cover);
    expect(placeholderCover({ id: "7097270", name: "Someone Unknown" })).toBe(cover);
  });

  it("spreads characters over the covers", () => {
    const covers = new Set(
      Array.from({ length: 200 }, (_, index) =>
        placeholderCover({ id: String(900_000_001 + index), name: `Seeded ${index}` }),
      ),
    );

    expect(covers.size).toBeGreaterThan(COVERS.length / 2);
  });
});
