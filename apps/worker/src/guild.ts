import type { ClaimedCharacter, GuildUser } from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";

import { migrate } from "./migrations.ts";
import type { OwnershipPlan } from "./ownership.ts";
import { planDivorce, planGift, planTrade } from "./ownership.ts";

export type GuildUserWithStats = GuildUser & {
  characterCount: number;
};

export type CharacterInput = ClaimedCharacter & {
  ownerId: string;
};

export type Character = CharacterInput & {
  claimedAt: number;
  imageUrl: string | null;
};

export type CatalogCharacter = ClaimedCharacter & {
  imageUrl: string | null;
};

export type CollectionChanges = {
  added: number;
  removed: number;
  total: number;
};

export type CharacterChanges = {
  moved: Array<Character>;
  removed: Array<Character>;
  unknown: Array<string>;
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
  image_url: string | null;
};

const USER_COLUMNS = "user_id, username, display_name, avatar_url";

const CHARACTER_COLUMNS = "character_id, name, series, owner_id, claimed_at, image_url";

// Append only (see `migrate`).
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
  "ALTER TABLE characters ADD COLUMN image_url TEXT",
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
    imageUrl: row.image_url,
  };
}

// One instance per Discord guild, addressed by the guild ID (see `guild` in stubs.ts).
export class Guild extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    migrate(this.ctx.storage, MIGRATIONS);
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
  // A known character keeps its image.
  saveCharacter(character: CharacterInput, imageUrl: string | null = null): Character {
    return toCharacter(
      this.ctx.storage.sql
        .exec<CharacterRow>(
          `INSERT INTO characters (character_id, name, series, owner_id, claimed_at, image_url)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (character_id) DO UPDATE SET
             name = excluded.name,
             series = excluded.series,
             claimed_at = CASE WHEN owner_id = excluded.owner_id THEN claimed_at ELSE excluded.claimed_at END,
             owner_id = excluded.owner_id,
             image_url = COALESCE(image_url, excluded.image_url)
           RETURNING ${CHARACTER_COLUMNS}`,
          character.characterId,
          character.name,
          character.series,
          character.ownerId,
          Date.now(),
          imageUrl,
        )
        .one(),
    );
  }

  // Gives the user these characters, taking them from whoever had them; returns how many are new.
  private giveCharacters(user: GuildUser, characters: ReadonlyArray<CatalogCharacter>): number {
    this.saveUser(user);
    const owned = new Set(this.listCharacters(user.userId).map((owned) => owned.characterId));
    for (const { imageUrl, ...character } of characters) {
      this.saveCharacter({ ...character, ownerId: user.userId }, imageUrl);
    }
    return characters.filter(({ characterId }) => !owned.has(characterId)).length;
  }

  // The user's collection becomes exactly these characters, as their `$mm` lists them.
  replaceCollection(
    user: GuildUser,
    characters: ReadonlyArray<CatalogCharacter>,
  ): CollectionChanges {
    return this.ctx.storage.transactionSync(() => {
      const added = this.giveCharacters(user, characters);
      const kept = new Set(characters.map(({ characterId }) => characterId));
      const removed = this.listCharacters(user.userId).filter(
        ({ characterId }) => !kept.has(characterId),
      );
      for (const { characterId } of removed) {
        this.removeCharacter(characterId);
      }
      return { added, removed: removed.length, total: kept.size };
    });
  }

  addCharacters(user: GuildUser, characters: ReadonlyArray<CatalogCharacter>): CollectionChanges {
    return this.ctx.storage.transactionSync(() => {
      const added = this.giveCharacters(user, characters);
      return { added, removed: 0, total: this.listCharacters(user.userId).length };
    });
  }

  recordClaim(user: GuildUser, character: ClaimedCharacter): Character {
    return this.ctx.storage.transactionSync(() => {
      this.saveUser(user);
      return this.saveCharacter({ ...character, ownerId: user.userId });
    });
  }

  setCharacterImage(characterId: string, imageUrl: string): boolean {
    const updated = this.ctx.storage.sql
      .exec(
        "UPDATE characters SET image_url = ? WHERE character_id = ? RETURNING character_id",
        imageUrl,
        characterId,
      )
      .toArray();
    return updated.length > 0;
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

  findCharactersByName(name: string): Array<Character> {
    return this.ctx.storage.sql
      .exec<CharacterRow>(
        `SELECT ${CHARACTER_COLUMNS} FROM characters WHERE name = ? COLLATE NOCASE`,
        name,
      )
      .toArray()
      .map(toCharacter);
  }

  recordDivorce(userId: string, characterName: string): CharacterChanges {
    return this.ctx.storage.transactionSync(() =>
      this.applyPlan(planDivorce(userId, characterName, (name) => this.findCharactersByName(name))),
    );
  }

  recordGift(recipient: GuildUser, characterNames: ReadonlyArray<string>): CharacterChanges {
    return this.ctx.storage.transactionSync(() => {
      this.saveUser(recipient);
      return this.applyPlan(
        planGift(recipient.userId, characterNames, (name) => this.findCharactersByName(name)),
      );
    });
  }

  recordTrade(sides: readonly [ReadonlyArray<string>, ReadonlyArray<string>]): CharacterChanges {
    return this.ctx.storage.transactionSync(() =>
      this.applyPlan(planTrade(sides, (name) => this.findCharactersByName(name))),
    );
  }

  // Call inside a transaction, the one that planned the changes.
  private applyPlan(plan: OwnershipPlan<Character>): CharacterChanges {
    const claimedAt = Date.now();
    const moved = plan.moves.map(({ character, ownerId }) =>
      toCharacter(
        this.ctx.storage.sql
          .exec<CharacterRow>(
            `UPDATE characters SET owner_id = ?, claimed_at = ? WHERE character_id = ?
             RETURNING ${CHARACTER_COLUMNS}`,
            ownerId,
            claimedAt,
            character.characterId,
          )
          .one(),
      ),
    );
    for (const character of plan.removals) {
      this.removeCharacter(character.characterId);
    }
    return { moved, removed: plan.removals, unknown: plan.unknown };
  }

  removeCharacter(characterId: string): boolean {
    const deleted = this.ctx.storage.sql
      .exec("DELETE FROM characters WHERE character_id = ? RETURNING character_id", characterId)
      .toArray();
    return deleted.length > 0;
  }
}
