import type { AddRegistrationResponse, Registration } from "@mudae-watcher/service-contract";
import { DurableObject } from "cloudflare:workers";

type RegistrationRow = {
  guild_id: string;
  registered_at: string;
};

function toRegistration(row: RegistrationRow): Registration {
  return { guildId: row.guild_id, registeredAt: row.registered_at };
}

export class Registrations extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS registrations (
        guild_id TEXT PRIMARY KEY,
        registered_at TEXT NOT NULL
      )
    `);
  }

  list(): Array<Registration> {
    return this.ctx.storage.sql
      .exec<RegistrationRow>(
        "SELECT guild_id, registered_at FROM registrations ORDER BY registered_at, guild_id",
      )
      .toArray()
      .map(toRegistration);
  }

  has(guildId: string): boolean {
    const rows = this.ctx.storage.sql
      .exec("SELECT 1 FROM registrations WHERE guild_id = ?", guildId)
      .toArray();
    return rows.length > 0;
  }

  add(guildId: string): AddRegistrationResponse {
    const inserted = this.ctx.storage.sql
      .exec<RegistrationRow>(
        `INSERT INTO registrations (guild_id, registered_at) VALUES (?, ?)
         ON CONFLICT (guild_id) DO NOTHING
         RETURNING guild_id, registered_at`,
        guildId,
        new Date().toISOString(),
      )
      .toArray()[0];
    if (inserted) {
      return { registration: toRegistration(inserted), created: true };
    }
    const existing = this.ctx.storage.sql
      .exec<RegistrationRow>(
        "SELECT guild_id, registered_at FROM registrations WHERE guild_id = ?",
        guildId,
      )
      .one();
    return { registration: toRegistration(existing), created: false };
  }

  remove(guildId: string): boolean {
    const deleted = this.ctx.storage.sql
      .exec("DELETE FROM registrations WHERE guild_id = ? RETURNING guild_id", guildId)
      .toArray();
    return deleted.length > 0;
  }
}

export function registrations(env: Env) {
  return env.REGISTRATIONS.getByName("global");
}
