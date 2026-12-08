import type { CatalogRow } from "./rows.ts";

// Fixed key order, so the same scrape always produces the same file.
function line(row: CatalogRow): string {
  return JSON.stringify({
    characterId: row.characterId,
    name: row.name,
    uniqueName: row.uniqueName,
    series: row.series,
    imageUrl: row.imageUrl,
  });
}

export function catalogNdjson(rows: ReadonlyArray<CatalogRow>): string {
  return rows.map((row) => `${line(row)}\n`).join("");
}
