import { describe, expect, test } from "vite-plus/test";

import { parseCharacters, parseSeries } from "../../src/seed-ndjson-generator/input.ts";

function collect() {
  const warnings: Array<string> = [];
  return { warnings, warn: (message: string) => warnings.push(message) };
}

const zeroTwo = {
  id: "2706259",
  name: "Zero Two",
  gender: "Female",
  seriesId: "9509073",
  images: [
    { number: 1, url: "https://mudae.net/uploads/2706259/2eBVJqB~iyyYBDe.png" },
    { number: 2, url: "https://mudae.net/uploads/2706259/ZoVIKgs~OILvsLm.png" },
  ],
};

describe("parseCharacters", () => {
  test("keeps each character's first image", () => {
    const { warnings, warn } = collect();
    expect(parseCharacters({ count: 1, characters: [zeroTwo] }, warn)).toEqual([
      {
        id: "2706259",
        name: "Zero Two",
        seriesId: "9509073",
        imageUrl: "https://mudae.net/uploads/2706259/2eBVJqB~iyyYBDe.png",
      },
    ]);
    expect(warnings).toEqual([]);
  });

  test("skips a character without images", () => {
    const { warnings, warn } = collect();
    expect(parseCharacters({ characters: [{ ...zeroTwo, images: [] }] }, warn)).toEqual([]);
    expect(warnings).toEqual(["characters[0] (id 2706259): skipped, it has no image"]);
  });

  test("skips a character with no name", () => {
    const { warnings, warn } = collect();
    expect(parseCharacters({ characters: [{ ...zeroTwo, name: null }] }, warn)).toEqual([]);
    expect(warnings).toEqual(["characters[0] (id 2706259): skipped, it has no name"]);
  });

  test("names the fields a character is missing or has wrong", () => {
    const { warnings, warn } = collect();
    const { seriesId: _, ...withoutSeries } = zeroTwo;
    const records = [
      withoutSeries,
      { ...zeroTwo, id: 2_706_259 },
      { ...zeroTwo, images: [{ url: "not a url" }] },
      "Zero Two",
    ];
    expect(parseCharacters({ characters: records }, warn)).toEqual([]);
    expect(warnings).toEqual([
      "characters[0] (id 2706259): skipped, seriesId: Invalid input: expected string, received undefined",
      "characters[1]: skipped, id: Invalid input: expected string, received number",
      "characters[2] (id 2706259): skipped, images[0].url: Invalid URL",
      "characters[3]: skipped, Invalid input: expected object, received string",
    ]);
  });

  test("accepts event characters' IDs", () => {
    const { warnings, warn } = collect();
    const event = { ...zeroTwo, id: "event1401035", name: "Pumpkin Chiwa" };
    expect(parseCharacters({ characters: [event] }, warn)).toEqual([
      expect.objectContaining({ id: "event1401035" }),
    ]);
    expect(warnings).toEqual([]);
  });

  test("says which records the scrape failed to load", () => {
    const { warnings, warn } = collect();
    const failed = {
      error: "Failed to load https://mudae.net/character/9461931/Clover%20Team%20Leader: HTTP 404",
    };
    expect(parseCharacters({ characters: [failed] }, warn)).toEqual([]);
    expect(warnings).toEqual([
      "characters[0]: skipped, the scrape failed: Failed to load https://mudae.net/character/9461931/Clover%20Team%20Leader: HTTP 404",
    ]);
  });

  test("warns when the count does not match the characters", () => {
    const { warnings, warn } = collect();
    parseCharacters({ count: 2, characters: [zeroTwo] }, warn);
    expect(warnings).toEqual(['"count" is 2 but "characters" has 1 entries']);
  });

  test("rejects a file without a characters array", () => {
    const { warn } = collect();
    expect(() => parseCharacters({ series: [] }, warn)).toThrow(
      'Expected an object with a "characters" array: characters: Invalid input: expected array, received undefined',
    );
    expect(() => parseCharacters([zeroTwo], warn)).toThrow(
      'Expected an object with a "characters" array',
    );
  });
});

describe("parseSeries", () => {
  test("keeps each series' ID and name", () => {
    const { warnings, warn } = collect();
    const series = { id: "9509073", name: "DARLING in the FRANXX", rank: 40, types: ["Anime"] };
    expect(parseSeries({ series: [series] }, warn)).toEqual([
      { id: "9509073", name: "DARLING in the FRANXX" },
    ]);
    expect(warnings).toEqual([]);
  });

  test("skips a series with a missing or empty name", () => {
    const { warnings, warn } = collect();
    expect(parseSeries({ series: [{ id: "1" }, { id: "2", name: "" }] }, warn)).toEqual([]);
    expect(warnings).toEqual([
      "series[0] (id 1): skipped, name: Invalid input: expected string, received undefined",
      "series[1] (id 2): skipped, name: Too small: expected string to have >=1 characters",
    ]);
  });

  test("rejects a file without a series array", () => {
    const { warn } = collect();
    expect(() => parseSeries({ characters: [] }, warn)).toThrow(
      'Expected an object with a "series" array',
    );
  });
});
