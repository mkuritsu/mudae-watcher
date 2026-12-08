import { describe, expect, test } from "vite-plus/test";

import { catalogNdjson } from "../../src/seed-ndjson-generator/ndjson.ts";
import type { CatalogRow } from "../../src/seed-ndjson-generator/rows.ts";

describe("catalogNdjson", () => {
  test("writes one character per line, ending with a newline", () => {
    const alucard: CatalogRow = {
      characterId: "7352692",
      name: "Alucard",
      uniqueName: "Alucard {Castlevania III: Dracula's Curse}",
      series: "Castlevania III: Dracula's Curse",
      imageUrl: "https://mudae.net/uploads/7352692/a.png",
    };
    const rem: CatalogRow = {
      characterId: "10",
      name: "Rem",
      uniqueName: "Rem",
      series: "Re:Zero",
      imageUrl: "https://mudae.net/uploads/10/b.png",
    };

    expect(catalogNdjson([alucard, rem])).toBe(
      [
        `{"characterId":"7352692","name":"Alucard","uniqueName":"Alucard {Castlevania III: Dracula's Curse}","series":"Castlevania III: Dracula's Curse","imageUrl":"https://mudae.net/uploads/7352692/a.png"}`,
        `{"characterId":"10","name":"Rem","uniqueName":"Rem","series":"Re:Zero","imageUrl":"https://mudae.net/uploads/10/b.png"}`,
        "",
      ].join("\n"),
    );
  });

  test("keeps line breaks inside a value escaped", () => {
    const multiline: CatalogRow = {
      characterId: "1",
      name: "Two\nLines",
      uniqueName: "Two\nLines",
      series: "S",
      imageUrl: "https://mudae.net/uploads/1/a.png",
    };

    const lines = catalogNdjson([multiline]).trimEnd().split("\n");

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toEqual(multiline);
  });

  test("writes nothing for no characters", () => {
    expect(catalogNdjson([])).toBe("");
  });
});
