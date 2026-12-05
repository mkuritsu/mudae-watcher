import { describe, expect, it } from "vite-plus/test";

import { GetCollectionResponse } from "../src/collection.ts";

const character = {
  id: "7097270",
  name: "Some Character",
  series: "Some Series",
  claimedAt: "2026-12-05T12:00:00.000Z",
};

describe("GetCollectionResponse", () => {
  it("accepts a collection", () => {
    expect(GetCollectionResponse.parse({ characters: [character] })).toStrictEqual({
      characters: [character],
    });
  });

  it("requires an ISO 8601 claim time", () => {
    expect(
      GetCollectionResponse.safeParse({ characters: [{ ...character, claimedAt: 1_796_486_400 }] })
        .success,
    ).toBe(false);
  });
});
