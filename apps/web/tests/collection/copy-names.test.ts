import { describe, expect, it } from "vite-plus/test";

import { discordName, joinNames, nextCopiedNames } from "../../src/collection/copy-names.ts";

describe("nextCopiedNames", () => {
  it("copies a name on its own", () => {
    expect(nextCopiedNames([], "Rem {DN}", "replace")).toEqual(["Rem {DN}"]);
  });

  it("replaces what was copied", () => {
    expect(nextCopiedNames(["Rem {DN}", "Emilia"], "Ram", "replace")).toEqual(["Ram"]);
  });

  it("replaces a list with one of its own names", () => {
    expect(nextCopiedNames(["Rem {DN}", "Emilia"], "Emilia", "replace")).toEqual(["Emilia"]);
  });

  it("adds a name to what was copied", () => {
    expect(nextCopiedNames(["Rem {DN}"], "Emilia", "toggle")).toEqual(["Rem {DN}", "Emilia"]);
  });

  it("starts a new list when adding to nothing", () => {
    expect(nextCopiedNames([], "Emilia", "toggle")).toEqual(["Emilia"]);
  });

  it("removes a name that was already copied", () => {
    expect(nextCopiedNames(["Rem {DN}", "Emilia", "Ram"], "Emilia", "toggle")).toEqual([
      "Rem {DN}",
      "Ram",
    ]);
  });

  it("empties the list when removing its only name", () => {
    expect(nextCopiedNames(["Rem {DN}"], "Rem {DN}", "toggle")).toEqual([]);
  });
});

describe("discordName", () => {
  it("writes the series tag in parentheses", () => {
    expect(discordName("Rem {DN}")).toBe("Rem (DN)");
    expect(discordName("🪨 {BAPBAP}")).toBe("🪨 (BAPBAP)");
  });

  it("leaves a name without a series tag as it is", () => {
    expect(discordName("Emilia")).toBe("Emilia");
  });
});

describe("joinNames", () => {
  it("separates names with a dollar sign, as Mudae commands do", () => {
    expect(joinNames(["Rem {DN}", "Emilia", "Ram"])).toBe("Rem (DN)$Emilia$Ram");
  });

  it("writes a single name without a separator", () => {
    expect(joinNames(["Rem {DN}"])).toBe("Rem (DN)");
  });
});
