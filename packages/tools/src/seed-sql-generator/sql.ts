import type { CatalogRow } from "./rows.ts";

const ROWS_PER_STATEMENT = 100;

function sqlString(value: string | null): string {
  return value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`;
}

function upsert(rows: ReadonlyArray<CatalogRow>): string {
  const values = rows.map((row) => {
    const columns = [row.characterId, row.name, row.uniqueName, row.series, row.imageUrl];
    return `  (${columns.map(sqlString).join(", ")})`;
  });
  return [
    "INSERT INTO characters (character_id, name, unique_name, series, image_url) VALUES",
    values.join(",\n"),
    "ON CONFLICT (character_id) DO UPDATE SET",
    "  name = excluded.name,",
    "  unique_name = excluded.unique_name,",
    "  series = excluded.series,",
    "  image_url = excluded.image_url;",
  ].join("\n");
}

// D1 rejects BEGIN/COMMIT, so the statements are not wrapped in a transaction.
export function catalogSql(rows: ReadonlyArray<CatalogRow>): string {
  const statements: Array<string> = [];
  for (let start = 0; start < rows.length; start += ROWS_PER_STATEMENT) {
    statements.push(upsert(rows.slice(start, start + ROWS_PER_STATEMENT)));
  }
  return `${statements.join("\n\n")}\n`;
}
