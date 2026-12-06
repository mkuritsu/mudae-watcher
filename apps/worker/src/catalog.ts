export type CatalogCharacter = {
  characterId: string;
  name: string;
  uniqueName: string;
  series: string;
  imageUrl: string | null;
};

type CharacterRow = {
  character_id: string;
  name: string;
  unique_name: string;
  series: string;
  image_url: string | null;
};

const COLUMNS = "character_id, name, unique_name, series, image_url";

const CHUNK_SIZE = 500;

function toCharacter(row: CharacterRow): CatalogCharacter {
  return {
    characterId: row.character_id,
    name: row.name,
    uniqueName: row.unique_name,
    series: row.series,
    imageUrl: row.image_url,
  };
}

function chunks<T>(values: ReadonlyArray<T>): Array<Array<T>> {
  const result: Array<Array<T>> = [];
  for (let start = 0; start < values.length; start += CHUNK_SIZE) {
    result.push(values.slice(start, start + CHUNK_SIZE));
  }
  return result;
}

async function selectIn(
  db: D1Database,
  column: "character_id" | "unique_name",
  values: ReadonlyArray<string>,
): Promise<Array<CatalogCharacter>> {
  const unique = [...new Set(values)];
  if (unique.length === 0) {
    return [];
  }
  const statement = db.prepare(
    `SELECT ${COLUMNS} FROM characters WHERE ${column} IN (SELECT value FROM json_each(?))`,
  );
  const results = await db.batch<CharacterRow>(
    chunks(unique).map((chunk) => statement.bind(JSON.stringify(chunk))),
  );
  return results.flatMap(({ results: rows }) => rows.map(toCharacter));
}

export async function getCharacter(
  db: D1Database,
  characterId: string,
): Promise<CatalogCharacter | undefined> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM characters WHERE character_id = ?`)
    .bind(characterId)
    .first<CharacterRow>();
  return row ? toCharacter(row) : undefined;
}

export function getCharacters(
  db: D1Database,
  characterIds: ReadonlyArray<string>,
): Promise<Array<CatalogCharacter>> {
  return selectIn(db, "character_id", characterIds);
}

export function findCharactersByUniqueName(
  db: D1Database,
  uniqueNames: ReadonlyArray<string>,
): Promise<Array<CatalogCharacter>> {
  return selectIn(db, "unique_name", uniqueNames);
}
