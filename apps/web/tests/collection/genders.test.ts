import { describe, expect, it } from "vite-plus/test";

import { countGenders, hiddenGendersLabel, toggleGender } from "../../src/collection/genders.ts";

describe("toggleGender", () => {
  it("hides a gender and shows it again, in the same order whichever came first", () => {
    expect(toggleGender([], "other")).toEqual(["other"]);
    expect(toggleGender(["other"], "female")).toEqual(["female", "other"]);
    expect(toggleGender(["female", "other"], "other")).toEqual(["female"]);
  });
});

describe("hiddenGendersLabel", () => {
  it("names the genders hidden, if any", () => {
    expect(hiddenGendersLabel([])).toBeNull();
    expect(hiddenGendersLabel(["male"])).toBe("male hidden");
    expect(hiddenGendersLabel(["male", "other"])).toBe("male and other hidden");
  });
});

describe("countGenders", () => {
  it("counts the genders there are, leaving out the unknown", () => {
    const characters = (["other", "female", null, "female"] as const).map((gender) => ({ gender }));

    expect(countGenders(characters)).toEqual([
      { gender: "female", count: 2 },
      { gender: "other", count: 1 },
    ]);
  });
});
