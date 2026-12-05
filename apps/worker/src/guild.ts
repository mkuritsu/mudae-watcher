import type { ClaimedCharacter, GuildUser } from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";

export type GuildUserWithStats = GuildUser & {
  characterCount: number;
};

export type CharacterInput = ClaimedCharacter & {
  ownerId: string;
};

export type Character = CharacterInput & {
  claimedAt: number;
};

type UserRow = {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string;
};

type UserWithStatsRow = UserRow & {
  character_count: number;
};

type CharacterRow = {
  character_id: string;
  name: string;
  series: string;
  owner_id: string;
  claimed_at: number;
};

const USER_COLUMNS = "user_id, username, display_name, avatar_url";

const CHARACTER_COLUMNS = "character_id, name, series, owner_id, claimed_at";

// Append only: each entry runs once per guild, in order, and its index is the schema version.
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL
  ) STRICT;
  CREATE TABLE characters (
    character_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    series TEXT NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    claimed_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX characters_owner_id ON characters (owner_id);
  `,
];

function toUser(row: UserRow): GuildUser {
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
  };
}

function toUserWithStats(row: UserWithStatsRow): GuildUserWithStats {
  return { ...toUser(row), characterCount: row.character_count };
}

function toCharacter(row: CharacterRow): Character {
  return {
    characterId: row.character_id,
    name: row.name,
    series: row.series,
    ownerId: row.owner_id,
    claimedAt: row.claimed_at,
  };
}

function migrate(storage: DurableObjectStorage) {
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
  for (const [index, migration] of MIGRATIONS.entries()) {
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

// One instance per Discord guild, addressed by the guild ID (see `guild` in stubs.ts).
export class Guild extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    migrate(this.ctx.storage);
  }

  saveUser(user: GuildUser): GuildUser {
    return toUser(
      this.ctx.storage.sql
        .exec<UserRow>(
          `INSERT INTO users (${USER_COLUMNS}) VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET
             username = excluded.username,
             display_name = excluded.display_name,
             avatar_url = excluded.avatar_url
           RETURNING ${USER_COLUMNS}`,
          user.userId,
          user.username,
          user.displayName,
          user.avatarUrl,
        )
        .one(),
    );
  }

  getUser(userId: string): GuildUser | undefined {
    const row = this.ctx.storage.sql
      .exec<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = ?`, userId)
      .toArray()[0];
    return row && toUser(row);
  }

  listUsers(): Array<GuildUserWithStats> {
    return this.ctx.storage.sql
      .exec<UserWithStatsRow>(
        `SELECT users.user_id, users.username, users.display_name, users.avatar_url,
           COUNT(characters.character_id) AS character_count
         FROM users
         LEFT JOIN characters ON characters.owner_id = users.user_id
         GROUP BY users.user_id
         ORDER BY users.display_name COLLATE NOCASE, users.user_id`,
      )
      .toArray()
      .map(toUserWithStats);
  }

  // Also removes the user's characters.
  removeUser(userId: string): boolean {
    const deleted = this.ctx.storage.sql
      .exec("DELETE FROM users WHERE user_id = ? RETURNING user_id", userId)
      .toArray();
    return deleted.length > 0;
  }

  // The owner must have been saved with `saveUser` first. A change of owner resets `claimedAt`.
  saveCharacter(character: CharacterInput): Character {
    return toCharacter(
      this.ctx.storage.sql
        .exec<CharacterRow>(
          `INSERT INTO characters (${CHARACTER_COLUMNS}) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (character_id) DO UPDATE SET
             name = excluded.name,
             series = excluded.series,
             claimed_at = CASE WHEN owner_id = excluded.owner_id THEN claimed_at ELSE excluded.claimed_at END,
             owner_id = excluded.owner_id
           RETURNING ${CHARACTER_COLUMNS}`,
          character.characterId,
          character.name,
          character.series,
          character.ownerId,
          Date.now(),
        )
        .one(),
    );
  }

  recordClaim(user: GuildUser, character: ClaimedCharacter): Character {
    return this.ctx.storage.transactionSync(() => {
      this.saveUser(user);
      return this.saveCharacter({ ...character, ownerId: user.userId });
    });
  }

  getCharacter(characterId: string): Character | undefined {
    const row = this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${CHARACTER_COLUMNS} FROM characters WHERE character_id = ?`,
        characterId,
      )
      .toArray()[0];
    return row && toCharacter(row);
  }

  listCharacters(ownerId?: string): Array<Character> {
    const order = "ORDER BY name COLLATE NOCASE, character_id";
    const cursor =
      ownerId === undefined
        ? this.ctx.storage.sql.exec<CharacterRow>(
            `SELECT ${CHARACTER_COLUMNS} FROM characters ${order}`,
          )
        : this.ctx.storage.sql.exec<CharacterRow>(
            `SELECT ${CHARACTER_COLUMNS} FROM characters WHERE owner_id = ? ${order}`,
            ownerId,
          );
    return cursor.toArray().map(toCharacter);
  }

  removeCharacter(characterId: string): boolean {
    const deleted = this.ctx.storage.sql
      .exec("DELETE FROM characters WHERE character_id = ? RETURNING character_id", characterId)
      .toArray();
    return deleted.length > 0;
  }
}
