import { describe, expect, it } from "vite-plus/test";

import { hiddenGendersLabel, toggleGender } from "../../src/collection/genders.ts";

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
