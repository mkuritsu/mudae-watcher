import type { HaremCharacter } from "@mudae-watcher/service-contract";
import { z } from "zod";

import { migrate } from "./migrations.ts";

// Append only (see `migrate`).
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE harem_pages (
    sync_id TEXT NOT NULL,
    page INTEGER NOT NULL,
    names TEXT NOT NULL,
    PRIMARY KEY (sync_id, page)
  ) STRICT;
  CREATE TABLE lookups (
    sync_id TEXT NOT NULL,
    key TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    failures INTEGER NOT NULL DEFAULT 0,
    due_at INTEGER NOT NULL DEFAULT 0,
    character_id TEXT,
    character_name TEXT,
    series TEXT,
    image_url TEXT,
    PRIMARY KEY (sync_id, key)
  ) STRICT;
  CREATE INDEX lookups_by_sync ON lookups (sync_id, status, due_at);
  CREATE INDEX lookups_by_status ON lookups (status, due_at);
  CREATE TABLE found_characters (
    key TEXT PRIMARY KEY,
    character_id TEXT NOT NULL,
    name TEXT NOT NULL,
    series TEXT NOT NULL,
    image_url TEXT,
    found_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX found_characters_by_age ON found_characters (found_at);
  `,
  `
  DROP TABLE lookups;
  DROP TABLE found_characters;
  `,
  `
  CREATE TABLE missing_names (
    sync_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (sync_id, position)
  ) STRICT;
  `,
  // Pages read before `$mmk` listed names only.
  `
  ALTER TABLE harem_pages RENAME COLUMN names TO characters;
  UPDATE harem_pages SET characters = (
    SELECT json_group_array(json_object('name', value, 'kakera', NULL))
    FROM json_each(harem_pages.characters)
  );
  `,
];

const PageCharacters = z.compile(
  z.array(z.object({ name: z.string(), kakera: z.int().nullable() })),
);

// The pages of each `$mmk` being read and the names each sync could not match, which grow with the
// size of the harem.
export class SyncTables {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
    migrate(storage, MIGRATIONS);
  }

  private get sql() {
    return this.storage.sql;
  }

  // Returns how many pages of the `$mmk` are now read.
  savePage(
    syncId: string,
    page: number,
    characters: ReadonlyArray<HaremCharacter>,
    restart: boolean,
  ): number {
    return this.storage.transactionSync(() => {
      if (restart) {
        this.sql.exec("DELETE FROM harem_pages WHERE sync_id = ?", syncId);
      }
      this.sql.exec(
        `INSERT INTO harem_pages (sync_id, page, characters) VALUES (?, ?, ?)
         ON CONFLICT (sync_id, page) DO UPDATE SET characters = excluded.characters`,
        syncId,
        page,
        JSON.stringify(characters),
      );
      return this.sql
        .exec<{ count: number }>(
          "SELECT COUNT(*) AS count FROM harem_pages WHERE sync_id = ?",
          syncId,
        )
        .one().count;
    });
  }

  pageCharacters(syncId: string): Array<HaremCharacter> {
    return this.sql
      .exec<{ characters: string }>(
        "SELECT characters FROM harem_pages WHERE sync_id = ? ORDER BY page",
        syncId,
      )
      .toArray()
      .flatMap(({ characters }) => PageCharacters.parse(JSON.parse(characters)));
  }

  dropPages(syncId: string): void {
    this.sql.exec("DELETE FROM harem_pages WHERE sync_id = ?", syncId);
  }

  addMissing(syncId: string, names: ReadonlyArray<string>): void {
    if (names.length === 0) {
      return;
    }
    this.sql.exec(
      `INSERT INTO missing_names (sync_id, position, name)
       SELECT ?, COALESCE((SELECT MAX(position) FROM missing_names WHERE sync_id = ?), -1) + 1 + key, value
       FROM json_each(?)`,
      syncId,
      syncId,
      JSON.stringify(names),
    );
  }

  missingNames(syncId: string): Array<string> {
    return this.sql
      .exec<{ name: string }>(
        "SELECT name FROM missing_names WHERE sync_id = ? ORDER BY position",
        syncId,
      )
      .toArray()
      .map(({ name }) => name);
  }

  // Everything a sync left, once its record is gone.
  drop(syncId: string): void {
    this.storage.transactionSync(() => {
      this.dropPages(syncId);
      this.sql.exec("DELETE FROM missing_names WHERE sync_id = ?", syncId);
    });
  }
}
