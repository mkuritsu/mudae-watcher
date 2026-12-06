import { describe, expect, it } from "vite-plus/test";

import { characterLines } from "../../src/sync/character-lines.ts";

describe("characterLines", () => {
  it("reads one name per line", () => {
    expect(characterLines("Rem\nEmilia\r\nSatoru Gojo")).toEqual(["Rem", "Emilia", "Satoru Gojo"]);
  });

  it("drops blank lines and repeats, ignoring case and spacing", () => {
    expect(characterLines("  Rem \n\n rem\nSatoru   Gojo\nsatoru gojo\n")).toEqual([
      "Rem",
      "Satoru Gojo",
    ]);
  });

  it("reads nothing from blank text", () => {
    expect(characterLines(" \n \n")).toEqual([]);
  });
});
