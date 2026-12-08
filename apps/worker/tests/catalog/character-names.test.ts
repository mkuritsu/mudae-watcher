import { describe, expect, it } from "vite-plus/test";

import {
  allNameQueries,
  charactersNamed,
  indexByName,
  matchNames,
  nameKey,
  nameQueries,
  uniqueByName,
} from "../../src/catalog/character-names.ts";

function character(characterId: string, uniqueName: string) {
  return {
    characterId,
    name: uniqueName.replace(/ \{[^{}]*\}$/, ""),
    uniqueName,
    series: "Series",
  };
}

const rem = character("4190198", "Rem");
const remDn = character("117263", "Rem {DN}");
const kokoroOp = character("54321", "Kokoro {OP}");
const kokoro = character("12345", "Kokoro");
const catalog = [rem, remDn, kokoroOp, kokoro];

describe("nameKey", () => {
  it("ignores case, spacing and Unicode forms", () => {
    expect(nameKey("  Satoru   GOJO ")).toBe("satoru gojo");
    expect(nameKey("Ｒｅｍ")).toBe("rem");
  });
});

function named(...names: Array<string>) {
  return names.map((name, index) => ({ name, kakera: index }));
}

describe("uniqueByName", () => {
  it("drops blank names and repeats, ignoring case and spacing", () => {
    expect(uniqueByName(named(" Rem ", "rem", "", "Satoru  Gojo", "satoru gojo"))).toEqual([
      { name: "Rem", kakera: 0 },
      { name: "Satoru  Gojo", kakera: 3 },
    ]);
  });
});

describe("nameQueries", () => {
  it("tries a parenthesised series tag in braces first", () => {
    expect(nameQueries("Kokoro (OP)")).toEqual(["Kokoro {OP}", "Kokoro (OP)"]);
    expect(nameQueries("Satsuki(SK3G)")).toEqual(["Satsuki {SK3G}", "Satsuki(SK3G)"]);
  });

  it("takes other names as they are, with their spacing tidied", () => {
    expect(nameQueries("Rem {DN}")).toEqual(["Rem {DN}"]);
    expect(nameQueries("  Lan   Fan ")).toEqual(["Lan Fan"]);
  });

  it("tries the name without the emoji flags around it, one fewer at a time", () => {
    expect(nameQueries("💞 Rem")).toEqual(["💞 Rem", "Rem"]);
    expect(nameQueries("💞 🪨 (BAPBAP)")).toEqual([
      "💞 🪨 {BAPBAP}",
      "💞 🪨 (BAPBAP)",
      "🪨 {BAPBAP}",
      "🪨 (BAPBAP)",
      "(BAPBAP)",
    ]);
    expect(nameQueries("Rem ❤️")).toEqual(["Rem ❤️", "Rem"]);
  });

  it("leaves emoji that are part of the name", () => {
    expect(nameQueries("🎀OMGkawaii🎀Angel-chan")).toEqual(["🎀OMGkawaii🎀Angel-chan"]);
    expect(nameQueries("Nidoran♂")).toEqual(["Nidoran♂"]);
  });

  it("lists every query of several names once", () => {
    expect(allNameQueries(["Kokoro (OP)", "Rem", "Rem"])).toEqual([
      "Kokoro {OP}",
      "Kokoro (OP)",
      "Rem",
    ]);
  });
});

describe("charactersNamed", () => {
  const index = indexByName(catalog);

  it("finds a character by Mudae's unique name, whatever the case", () => {
    expect(charactersNamed("rem", index)).toEqual([rem]);
    expect(charactersNamed("REM {dn}", index)).toEqual([remDn]);
  });

  it("reads the series tag `$mm` writes in parentheses", () => {
    expect(charactersNamed("Rem (DN)", index)).toEqual([remDn]);
    expect(charactersNamed("Kokoro (OP)", index)).toEqual([kokoroOp]);
  });

  it("falls back to the name as written", () => {
    const named = character("1", "Saber (Alter)");

    expect(charactersNamed("Saber (Alter)", indexByName([named]))).toEqual([named]);
  });

  it("matches only Mudae's unique name, not the shared name", () => {
    expect(charactersNamed("Rem", indexByName([remDn]))).toEqual([]);
  });

  it("finds a name behind an emoji flag, or one that starts with an emoji", () => {
    const vriska = character("3", "(Vriska)");
    const rock = character("4", "🪨 {BAPBAP}");
    const flagged = indexByName([rem, vriska, rock]);

    expect(charactersNamed("💞 Rem", flagged)).toEqual([rem]);
    expect(charactersNamed("💞 (Vriska)", flagged)).toEqual([vriska]);
    expect(charactersNamed("🪨 (BAPBAP)", flagged)).toEqual([rock]);
    expect(charactersNamed("💞 🪨 (BAPBAP)", flagged)).toEqual([rock]);
  });

  it("finds nothing for an unknown name", () => {
    expect(charactersNamed("Nobody", index)).toEqual([]);
  });
});

describe("matchNames", () => {
  it("finds each name's character once, with the last entry naming it", () => {
    const entries = named("Rem", "Rem (DN)", "rem {dn}", "Kokoro");

    expect(matchNames(entries, catalog)).toEqual({
      found: [
        { entry: entries[0], character: rem },
        { entry: entries[2], character: remDn },
        { entry: entries[3], character: kokoro },
      ],
      missing: [],
    });
  });

  it("reports names that match no character", () => {
    const entries = named("Rem", "Nobody", "Kokoro (XX)");

    expect(matchNames(entries, catalog)).toEqual({
      found: [{ entry: entries[0], character: rem }],
      missing: ["Nobody", "Kokoro (XX)"],
    });
  });

  it("reports a name that several characters share", () => {
    const twin = character("2", "rem");

    expect(matchNames(named("Rem"), [rem, twin])).toEqual({ found: [], missing: ["Rem"] });
  });

  it("matches nothing in an empty catalog", () => {
    expect(matchNames(named("Rem"), [])).toEqual({ found: [], missing: ["Rem"] });
  });
});
