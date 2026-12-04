import { randomToken, sha256Hex } from "./crypto.ts";
import type { DiscordApplication, DiscordFailure, DiscordToken } from "./discord.ts";
import { refreshToken, revokeToken } from "./discord.ts";
import { sessions } from "./stubs.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
const REFRESH_MARGIN_MS = DAY_MS;
const SESSION_ID_PATTERN = /^[\da-f]{64}$/;

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  expiresAt: number;
};

export type StoredSession = SessionTokens & { userId: string };

export type ActiveSession = {
  idHash: string;
  userId: string;
  accessToken: string;
  expiresAt: number;
  renewed: boolean;
};

export type SessionResult =
  | { ok: true; session: ActiveSession }
  | { ok: false; error: "missing" | DiscordFailure };

type SessionStore = ReturnType<typeof sessions>;

export async function startSession(
  env: Env,
  userId: string,
  token: DiscordToken,
): Promise<{ id: string; expiresAt: number }> {
  const id = randomToken();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await sessions(env).create(await sha256Hex(id), {
    userId,
    accessToken: token.accessToken,
    refreshToken: token.refreshToken,
    accessExpiresAt: token.expiresAt,
    expiresAt,
  });
  return { id, expiresAt };
}

export async function resumeSession(
  env: Env,
  application: DiscordApplication,
  id: string,
): Promise<SessionResult> {
  if (!SESSION_ID_PATTERN.test(id)) {
    return { ok: false, error: "missing" };
  }
  const idHash = await sha256Hex(id);
  const store = sessions(env);
  const stored = await store.get(idHash);
  if (!stored) {
    return { ok: false, error: "missing" };
  }
  if (stored.accessExpiresAt - Date.now() > REFRESH_MARGIN_MS) {
    return active(idHash, stored, false);
  }
  return renew(store, application, idHash, stored);
}

export async function endSession(
  env: Env,
  application: DiscordApplication,
  id: string,
): Promise<void> {
  if (!SESSION_ID_PATTERN.test(id)) {
    return;
  }
  const deleted = await sessions(env).delete(await sha256Hex(id));
  if (deleted) {
    await revokeToken(application, deleted.refreshToken);
  }
}

export async function dropSession(env: Env, idHash: string): Promise<void> {
  await sessions(env).delete(idHash);
}

async function renew(
  store: SessionStore,
  application: DiscordApplication,
  idHash: string,
  stored: StoredSession,
): Promise<SessionResult> {
  const token = await refreshToken(application, stored.refreshToken);
  if (token.ok) {
    const tokens: SessionTokens = {
      accessToken: token.data.accessToken,
      refreshToken: token.data.refreshToken,
      accessExpiresAt: token.data.expiresAt,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    await store.renew(idHash, stored.refreshToken, tokens);
    return active(idHash, { ...stored, ...tokens }, true);
  }
  if (token.error === "unauthorized") {
    // Discord rotates refresh tokens, so a concurrent request may have renewed the session first.
    const current = await store.get(idHash);
    if (current && current.refreshToken !== stored.refreshToken) {
      return active(idHash, current, false);
    }
    await store.delete(idHash);
    return token;
  }
  return stored.accessExpiresAt > Date.now() ? active(idHash, stored, false) : token;
}

function active(idHash: string, session: StoredSession, renewed: boolean): SessionResult {
  return {
    ok: true,
    session: {
      idHash,
      userId: session.userId,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      renewed,
    },
  };
}
