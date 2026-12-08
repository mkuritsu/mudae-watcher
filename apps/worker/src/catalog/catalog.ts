import { DurableObject } from "cloudflare:workers";

import { migrate } from "../migrations.ts";

export type CatalogCharacter = {
  characterId: string;
  name: string;
  uniqueName: string;
  series: string;
  imageUrl: string;
};

type CharacterRow = {
  character_id: string;
  name: string;
  unique_name: string;
  series: string;
  image_url: string;
};

const COLUMNS = "character_id, name, unique_name, series, image_url";

// Append only (see `migrate`).
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE characters (
    character_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unique_name TEXT NOT NULL COLLATE NOCASE,
    series TEXT NOT NULL,
    image_url TEXT NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX characters_unique_name ON characters (unique_name);
  `,
];

function toCharacter(row: CharacterRow): CatalogCharacter {
  return {
    characterId: row.character_id,
    name: row.name,
    uniqueName: row.unique_name,
    series: row.series,
    imageUrl: row.image_url,
  };
}

export class Catalog extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => Promise.try(() => migrate(ctx.storage, MIGRATIONS)));
  }

  getCharacter(characterId: string): CatalogCharacter | undefined {
    const row = this.ctx.storage.sql
      .exec<CharacterRow>(`SELECT ${COLUMNS} FROM characters WHERE character_id = ?`, characterId)
      .toArray()[0];
    return row && toCharacter(row);
  }

  getCharacters(characterIds: ReadonlyArray<string>): Array<CatalogCharacter> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${COLUMNS} FROM characters
         WHERE character_id IN (SELECT value FROM json_each(?))`,
        JSON.stringify(characterIds),
      )
      .toArray()
      .map(toCharacter);
  }

  countCharacters(): number {
    return this.ctx.storage.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM characters")
      .one().count;
  }

  upsertCharacters(characters: ReadonlyArray<CatalogCharacter>): void {
    this.ctx.storage.transactionSync(() => {
      for (const character of characters) {
        this.ctx.storage.sql.exec(
          `INSERT INTO characters (${COLUMNS}) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (character_id) DO UPDATE SET
             name = excluded.name,
             unique_name = excluded.unique_name,
             series = excluded.series,
             image_url = excluded.image_url
           WHERE name IS NOT excluded.name
             OR unique_name IS NOT excluded.unique_name COLLATE BINARY
             OR series IS NOT excluded.series
             OR image_url IS NOT excluded.image_url`,
          character.characterId,
          character.name,
          character.uniqueName,
          character.series,
          character.imageUrl,
        );
      }
    });
  }

  findByUniqueNames(uniqueNames: ReadonlyArray<string>): Array<CatalogCharacter> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${COLUMNS} FROM characters
         WHERE unique_name IN (SELECT value FROM json_each(?))`,
        JSON.stringify(uniqueNames),
      )
      .toArray()
      .map(toCharacter);
  }
}

export function catalog(env: Env) {
  return env.CATALOG.getByName("global");
}
