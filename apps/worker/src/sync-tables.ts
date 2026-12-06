import { z } from "zod";

import type { FoundCharacter } from "./character-search.ts";
import { nameKey } from "./character-search.ts";
import type { LookupUpdate } from "./lookup-state.ts";
import { migrate } from "./migrations.ts";
import type { LookupCounts } from "./sync-state.ts";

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
];

const PageNames = z.compile(z.array(z.string()));

type LookupStatus = "queued" | "sent" | "found" | "missing" | "failed";

type CountRow = { status: string; count: number };

type CharacterRow = {
  character_id: string | null;
  character_name: string | null;
  series: string | null;
  image_url: string | null;
};

export type Sendable = { syncId: string; key: string; name: string };

export type LookupRow = { status: LookupStatus; failures: number };

function isLookupStatus(status: string): status is LookupStatus {
  return ["queued", "sent", "found", "missing", "failed"].includes(status);
}

function toCharacter(row: CharacterRow): Array<FoundCharacter> {
  const { character_id, character_name, series, image_url } = row;
  return character_id && character_name && series !== null
    ? [{ characterId: character_id, name: character_name, series, imageUrl: image_url }]
    : [];
}

// The `Syncs` data that grows with the size of a sync: the pages of each `$mm`, every name being
// looked up, and the names mudae.net already answered.
export class SyncTables {
  private readonly storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
    migrate(storage, MIGRATIONS);
  }

  private get sql() {
    return this.storage.sql;
  }

  // Returns how many pages of the `$mm` are now read.
  savePage(syncId: string, page: number, names: ReadonlyArray<string>, restart: boolean): number {
    return this.storage.transactionSync(() => {
      if (restart) {
        this.sql.exec("DELETE FROM harem_pages WHERE sync_id = ?", syncId);
      }
      this.sql.exec(
        `INSERT INTO harem_pages (sync_id, page, names) VALUES (?, ?, ?)
         ON CONFLICT (sync_id, page) DO UPDATE SET names = excluded.names`,
        syncId,
        page,
        JSON.stringify(names),
      );
      return this.sql
        .exec<{ count: number }>(
          "SELECT COUNT(*) AS count FROM harem_pages WHERE sync_id = ?",
          syncId,
        )
        .one().count;
    });
  }

  pageNames(syncId: string): Array<string> {
    return this.sql
      .exec<{ names: string }>(
        "SELECT names FROM harem_pages WHERE sync_id = ? ORDER BY page",
        syncId,
      )
      .toArray()
      .flatMap(({ names }) => PageNames.parse(JSON.parse(names)));
  }

  // `known` (by name key) and the names mudae.net answered since `foundSince` need no lookup.
  queue(
    syncId: string,
    names: ReadonlyArray<string>,
    known: ReadonlyMap<string, FoundCharacter>,
    foundSince: number,
  ): void {
    this.storage.transactionSync(() => {
      for (const name of names) {
        const key = nameKey(name);
        const character = known.get(key);
        this.sql.exec(
          `INSERT INTO lookups (sync_id, key, name, status, character_id, character_name, series, image_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
          syncId,
          key,
          name,
          character ? "found" : "queued",
          character?.characterId ?? null,
          character?.name ?? null,
          character?.series ?? null,
          character?.imageUrl ?? null,
        );
      }
      this.sql.exec(
        `UPDATE lookups SET status = 'found', character_id = found.character_id,
           character_name = found.name, series = found.series, image_url = found.image_url
         FROM found_characters AS found
         WHERE lookups.sync_id = ? AND lookups.status = 'queued' AND found.key = lookups.key
           AND found.found_at > ?`,
        syncId,
        foundSince,
      );
    });
  }

  lookup(syncId: string, key: string): LookupRow | undefined {
    const row = this.sql
      .exec<{ status: string; failures: number }>(
        "SELECT status, failures FROM lookups WHERE sync_id = ? AND key = ?",
        syncId,
        key,
      )
      .toArray()[0];
    return row && isLookupStatus(row.status)
      ? { status: row.status, failures: row.failures }
      : undefined;
  }

  update(syncId: string, key: string, update: LookupUpdate): void {
    switch (update.status) {
      case "found": {
        const { characterId, name, series, imageUrl } = update.character;
        this.sql.exec(
          `UPDATE lookups SET status = 'found', character_id = ?, character_name = ?, series = ?,
             image_url = ? WHERE sync_id = ? AND key = ?`,
          characterId,
          name,
          series,
          imageUrl,
          syncId,
          key,
        );
        return;
      }
      case "missing":
      case "failed":
        this.sql.exec(
          "UPDATE lookups SET status = ? WHERE sync_id = ? AND key = ?",
          update.status,
          syncId,
          key,
        );
        return;
      case "queued":
        this.sql.exec(
          `UPDATE lookups SET status = 'queued', failures = ?, due_at = ?
           WHERE sync_id = ? AND key = ?`,
          update.failures,
          update.dueAt,
          syncId,
          key,
        );
    }
  }

  remember(key: string, character: FoundCharacter, now: number): void {
    this.sql.exec(
      `INSERT INTO found_characters (key, character_id, name, series, image_url, found_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET character_id = excluded.character_id,
         name = excluded.name, series = excluded.series, image_url = excluded.image_url,
         found_at = excluded.found_at`,
      key,
      character.characterId,
      character.name,
      character.series,
      character.imageUrl,
      now,
    );
  }

  forgetFoundBefore(time: number): void {
    this.sql.exec("DELETE FROM found_characters WHERE found_at <= ?", time);
  }

  counts(syncId: string): LookupCounts {
    const counts: LookupCounts = { queued: 0, sent: 0, found: 0, missing: 0, failed: 0 };
    for (const { status, count } of this.sql.exec<CountRow>(
      "SELECT status, COUNT(*) AS count FROM lookups WHERE sync_id = ? GROUP BY status",
      syncId,
    )) {
      if (isLookupStatus(status)) {
        counts[status] = count;
      }
    }
    return counts;
  }

  names(syncId: string, status: LookupStatus, limit: number): Array<string> {
    return this.sql
      .exec<{ name: string }>(
        "SELECT name FROM lookups WHERE sync_id = ? AND status = ? ORDER BY rowid LIMIT ?",
        syncId,
        status,
        limit,
      )
      .toArray()
      .map(({ name }) => name);
  }

  found(syncId: string): Array<FoundCharacter> {
    return this.sql
      .exec<CharacterRow>(
        `SELECT character_id, character_name, series, image_url FROM lookups
         WHERE sync_id = ? AND status = 'found' ORDER BY rowid`,
        syncId,
      )
      .toArray()
      .flatMap(toCharacter);
  }

  sendable(syncId: string, now: number, limit: number): Array<Sendable> {
    return this.sql
      .exec<{ key: string; name: string }>(
        `SELECT key, name FROM lookups WHERE sync_id = ? AND status = 'queued' AND due_at <= ?
         ORDER BY due_at LIMIT ?`,
        syncId,
        now,
        limit,
      )
      .toArray()
      .map(({ key, name }) => ({ syncId, key, name }));
  }

  // `dueAt`: for a sent name, when it counts as lost; for a queued one, when it may be sent.
  mark(rows: ReadonlyArray<Sendable>, status: "sent" | "queued", dueAt: number): void {
    this.storage.transactionSync(() => {
      for (const { syncId, key } of rows) {
        this.sql.exec(
          "UPDATE lookups SET status = ?, due_at = ? WHERE sync_id = ? AND key = ?",
          status,
          dueAt,
          syncId,
          key,
        );
      }
    });
  }

  inFlight(): number {
    return this.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM lookups WHERE status = 'sent'")
      .one().count;
  }

  reclaimLost(now: number): void {
    this.sql.exec(
      "UPDATE lookups SET status = 'queued', due_at = ? WHERE status = 'sent' AND due_at <= ?",
      now,
      now,
    );
  }

  nextDue(status: "sent" | "queued"): number | null {
    return this.sql
      .exec<{ due: number | null }>(
        "SELECT MIN(due_at) AS due FROM lookups WHERE status = ?",
        status,
      )
      .one().due;
  }

  drop(syncId: string): void {
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM harem_pages WHERE sync_id = ?", syncId);
      this.sql.exec("DELETE FROM lookups WHERE sync_id = ?", syncId);
    });
  }
}
