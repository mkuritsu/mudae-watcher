import { describe, expect, test } from "vite-plus/test";

import type { CatalogRow } from "../../src/seed-sql-generator/rows.ts";
import { catalogSql } from "../../src/seed-sql-generator/sql.ts";

function row(characterId: string): CatalogRow {
  return { characterId, name: "Rem", uniqueName: "Rem", series: "Re:Zero", imageUrl: null };
}

describe("catalogSql", () => {
  test("upserts each row, escaping quotes and writing a missing image as NULL", () => {
    const alucard: CatalogRow = {
      characterId: "7352692",
      name: "Alucard",
      uniqueName: "Alucard {Castlevania III: Dracula's Curse}",
      series: "Castlevania III: Dracula's Curse",
      imageUrl: "https://mudae.net/uploads/7352692/a.png",
    };
    expect(catalogSql([alucard, row("10")])).toBe(
      [
        "INSERT INTO characters (character_id, name, unique_name, series, image_url) VALUES",
        "  ('7352692', 'Alucard', 'Alucard {Castlevania III: Dracula''s Curse}', 'Castlevania III: Dracula''s Curse', 'https://mudae.net/uploads/7352692/a.png'),",
        "  ('10', 'Rem', 'Rem', 'Re:Zero', NULL)",
        "ON CONFLICT (character_id) DO UPDATE SET",
        "  name = excluded.name,",
        "  unique_name = excluded.unique_name,",
        "  series = excluded.series,",
        "  image_url = excluded.image_url;",
        "",
      ].join("\n"),
    );
  });

  test("writes at most 100 rows per statement", () => {
    const rows = Array.from({ length: 250 }, (_, index) => row(String(index)));
    const statements = catalogSql(rows).split("\n\n");
    expect(statements.map((statement) => statement.match(/^ {2}\(/gm)?.length)).toEqual([
      100, 100, 50,
    ]);
  });
});
