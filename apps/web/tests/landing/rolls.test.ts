import { describe, expect, it } from "vite-plus/test";

import { ROLL_COLUMNS, ROLL_ROWS, ROLL_WALL, slug } from "../../src/landing/rolls.ts";

const rolls = ROLL_WALL.flatMap((column) => column.rolls);

describe("ROLL_WALL", () => {
  it("fills every column", () => {
    expect(ROLL_WALL).toHaveLength(ROLL_COLUMNS);
    for (const column of ROLL_WALL) {
      expect(column.rolls).toHaveLength(ROLL_ROWS);
    }
  });

  it("gives every roll its own id, so reveals land on a single card", () => {
    expect(new Set(rolls.map((roll) => roll.id)).size).toBe(rolls.length);
  });

  it("shows a different character, with its own cover, on every roll", () => {
    expect(new Set(rolls.map((roll) => roll.name)).size).toBe(rolls.length);
    expect(new Set(rolls.map((roll) => roll.image)).size).toBe(rolls.length);
  });

  it("colours every card's stripe", () => {
    for (const roll of rolls) {
      expect(roll.color).toMatch(/^#[\da-f]{6}$/);
    }
  });

  it("mixes claimed and unclaimed rolls", () => {
    const claimed = rolls.filter((roll) => roll.owner !== null);

    expect(claimed.length).toBeGreaterThan(0);
    expect(claimed.length).toBeLessThan(rolls.length);
  });

  it("rolls in from the middle outwards", () => {
    const middle = ROLL_WALL[ROLL_COLUMNS / 2]?.rolls[ROLL_ROWS / 2];
    const corner = ROLL_WALL[0]?.rolls[0];

    expect(middle?.wave).toBeLessThan(corner?.wave ?? 0);
  });
});

describe("slug", () => {
  it("names cover files after the character", () => {
    expect(slug("Monkey D. Luffy")).toBe("monkey-d-luffy");
    expect(slug("C.C.")).toBe("c-c");
  });
});
