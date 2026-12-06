import { describe, expect, it } from "vite-plus/test";

import { arrivalDelays } from "../../src/collection/use-arrivals.ts";
import { WAVES } from "../../src/guilds.ts";

describe("arrivalDelays", () => {
  it("staggers the cards of one update, the last waves arriving together", () => {
    const delays = arrivalDelays(WAVES + 2);

    expect(delays[0]).toBe(0);
    expect(delays[1]).toBeGreaterThan(0);
    expect(delays.at(-1)).toBe(delays[WAVES - 1]);
  });
});
