import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { migrate } from "../migrations.ts";
import type { SessionTokens, StoredSession } from "./session.ts";

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

type SessionRow = {
  user_id: string;
  access_token: string;
  refresh_token: string;
  access_expires_at: number;
  expires_at: number;
};

const SESSION_COLUMNS = "user_id, access_token, refresh_token, access_expires_at, expires_at";

// Append only (see `migrate`).
const MIGRATIONS: ReadonlyArray<string> = [
  `
  CREATE TABLE sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    access_expires_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_expires_at ON sessions (expires_at);
  CREATE TABLE guild_access (
    id_hash TEXT PRIMARY KEY,
    guilds TEXT NOT NULL,
    checked_at INTEGER NOT NULL
  ) STRICT;
  `,
];

export type CachedGuild = { id: string; canManage: boolean };

const CachedGuilds = z.compile(z.array(z.object({ id: z.string(), canManage: z.boolean() })));

function toSession(row: SessionRow): StoredSession {
  return {
    userId: row.user_id,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    accessExpiresAt: row.access_expires_at,
    expiresAt: row.expires_at,
  };
}

export class Sessions extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => Promise.try(() => migrate(ctx.storage, MIGRATIONS)));
  }

  async create(idHash: string, session: StoredSession): Promise<void> {
    this.ctx.storage.sql.exec(
      `INSERT INTO sessions (id_hash, ${SESSION_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`,
      idHash,
      session.userId,
      session.accessToken,
      session.refreshToken,
      session.accessExpiresAt,
      session.expiresAt,
    );
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    }
  }

  get(idHash: string): StoredSession | undefined {
    const row = this.ctx.storage.sql
      .exec<SessionRow>(
        `SELECT ${SESSION_COLUMNS} FROM sessions WHERE id_hash = ? AND expires_at > ?`,
        idHash,
        Date.now(),
      )
      .toArray()[0];
    return row && toSession(row);
  }

  renew(idHash: string, previousRefreshToken: string, tokens: SessionTokens): boolean {
    const updated = this.ctx.storage.sql
      .exec(
        `UPDATE sessions
         SET access_token = ?, refresh_token = ?, access_expires_at = ?, expires_at = ?
         WHERE id_hash = ? AND refresh_token = ?
         RETURNING id_hash`,
        tokens.accessToken,
        tokens.refreshToken,
        tokens.accessExpiresAt,
        tokens.expiresAt,
        idHash,
        previousRefreshToken,
      )
      .toArray();
    return updated.length > 0;
  }

  delete(idHash: string): void {
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE id_hash = ?", idHash);
    this.ctx.storage.sql.exec("DELETE FROM guild_access WHERE id_hash = ?", idHash);
  }

  // The guilds the session's user was in, if Discord was asked since `checkedAfter`.
  guilds(idHash: string, checkedAfter: number): Array<CachedGuild> | undefined {
    const row = this.ctx.storage.sql
      .exec<{ guilds: string }>(
        "SELECT guilds FROM guild_access WHERE id_hash = ? AND checked_at > ?",
        idHash,
        checkedAfter,
      )
      .toArray()[0];
    return row && CachedGuilds.parse(JSON.parse(row.guilds));
  }

  saveGuilds(idHash: string, guilds: ReadonlyArray<CachedGuild>): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO guild_access (id_hash, guilds, checked_at) VALUES (?, ?, ?)
       ON CONFLICT (id_hash) DO UPDATE SET
         guilds = excluded.guilds,
         checked_at = excluded.checked_at`,
      idHash,
      JSON.stringify(guilds),
      Date.now(),
    );
  }

  override async alarm(): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE expires_at <= ?", Date.now());
    this.ctx.storage.sql.exec(
      "DELETE FROM guild_access WHERE id_hash NOT IN (SELECT id_hash FROM sessions)",
    );
    const remaining = this.ctx.storage.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM sessions")
      .one().count;
    if (remaining > 0) {
      await this.ctx.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    }
  }
}

export function sessions(env: Env) {
  return env.SESSIONS.getByName("global");
}
