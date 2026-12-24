import { describe, expect, it } from "vite-plus/test";

import { isRollCommand, parseRollLimit } from "../../src/mudae/roll-command.ts";

describe("isRollCommand", () => {
  it.each(["$w", "$wa", "$HG", " $ma ", "$waifu", "$husbandog", "$mk"])("accepts %s", (content) => {
    expect(isRollCommand(content)).toBe(true);
  });

  it.each(["$mm", "$mmkm", "$tu", "$im Rem", "w", "$wl", "$marry me"])("rejects %s", (content) => {
    expect(isRollCommand(content)).toBe(false);
  });
});

describe("parseRollLimit", () => {
  it("reads who has no rolls left", () => {
    expect(
      parseRollLimit(
        "**some.one_1**, the roulette is limited to 10 uses per hour. **34** min left.",
      ),
    ).toBe("some.one_1");
  });

  it("ignores other messages", () => {
    expect(parseRollLimit("the roulette is limited to 10 uses per hour")).toBeNull();
  });
});
