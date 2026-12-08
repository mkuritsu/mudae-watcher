// Kept apart from the Durable Object classes, which import `cloudflare:workers` (unavailable in tests).
export function registrations(env: Env) {
  return env.REGISTRATIONS.getByName("global");
}

export function sessions(env: Env) {
  return env.SESSIONS.getByName("global");
}

export function guild(env: Env, guildId: string) {
  return env.GUILDS.getByName(guildId);
}

export function syncs(env: Env) {
  return env.SYNCS.getByName("global");
}

export function catalog(env: Env) {
  return env.CATALOG.getByName("global");
}
