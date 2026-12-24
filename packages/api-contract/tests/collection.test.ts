import { describe, expect, it } from "vite-plus/test";

import { GetCollectionResponse } from "../src/collection.ts";

const character = {
  id: "7097270",
  name: "Some Character",
  uniqueName: "Some Character",
  series: "Some Series",
  gender: "female",
  claimedAt: "2026-12-05T12:00:00.000Z",
  imageUrl: "https://mudae.net/uploads/7097270/93GDJxP~YBmdm3e.png",
  kakera: 345,
  kakeraUpdatedAt: "2026-12-05T12:00:00.000Z",
};

describe("GetCollectionResponse", () => {
  it("accepts a collection", () => {
    expect(GetCollectionResponse.parse({ characters: [character] })).toStrictEqual({
      characters: [character],
    });
  });

  it("accepts a character without an image", () => {
    const imageless = { ...character, imageUrl: null };

    expect(GetCollectionResponse.parse({ characters: [imageless] })).toStrictEqual({
      characters: [imageless],
    });
  });

  it("accepts a character whose kakera value was never seen", () => {
    const unvalued = { ...character, kakera: null, kakeraUpdatedAt: null };

    expect(GetCollectionResponse.parse({ characters: [unvalued] })).toStrictEqual({
      characters: [unvalued],
    });
  });

  it("requires an ISO 8601 claim time", () => {
    expect(
      GetCollectionResponse.safeParse({ characters: [{ ...character, claimedAt: 1_796_486_400 }] })
        .success,
    ).toBe(false);
  });
});
