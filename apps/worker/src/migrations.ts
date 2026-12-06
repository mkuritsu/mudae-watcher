// Each entry runs once per Durable Object, in order, and its index is the schema version: append
// new ones, never edit an applied one.
export function migrate(storage: DurableObjectStorage, migrations: ReadonlyArray<string>): void {
  storage.sql.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    ) STRICT
  `);
  const current =
    storage.sql
      .exec<{ version: number | null }>("SELECT MAX(version) AS version FROM schema_migrations")
      .one().version ?? 0;
  for (const [index, migration] of migrations.entries()) {
    const version = index + 1;
    if (version > current) {
      storage.transactionSync(() => {
        storage.sql.exec(migration);
        storage.sql.exec(
          "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
          version,
          Date.now(),
        );
      });
    }
  }
}
