import type { CollectionCharacter, Guild, User } from "@mudae-watcher/api-contract";
import {
  ApiError,
  GetCollectionResponse,
  GetMeResponse,
  ListGuildsResponse,
} from "@mudae-watcher/api-contract";

export const LOGIN_URL = "/api/auth/login";

type Schema<T> = { parse(data: unknown): T };

const httpErrorBrand = Symbol("HttpError");

export class HttpError extends Error {
  override readonly name = "HttpError";
  readonly [httpErrorBrand] = true;
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }

  static is(error: unknown): error is HttpError {
    return typeof error === "object" && error !== null && httpErrorBrand in error;
  }
}

export function isUnauthorized(error: unknown) {
  return HttpError.is(error) && error.status === 401;
}

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(path, { ...init, headers: { accept: "application/json" } });
  if (!response.ok) {
    const json: unknown = await response.json().catch(() => undefined);
    const message = ApiError.safeParse(json).data?.error ?? response.statusText;
    throw new HttpError(response.status, message);
  }
  return response;
}

async function getJson<T>(schema: Schema<T>, path: string, signal: AbortSignal): Promise<T> {
  const response = await request(path, { signal });
  return schema.parse(await response.json());
}

export async function getMe(signal: AbortSignal): Promise<User | null> {
  try {
    const { user } = await getJson(GetMeResponse, "/api/me", signal);
    return user;
  } catch (error) {
    if (isUnauthorized(error)) {
      return null;
    }
    throw error;
  }
}

export async function listGuilds(signal: AbortSignal): Promise<Array<Guild>> {
  const { guilds } = await getJson(ListGuildsResponse, "/api/guilds", signal);
  return guilds;
}

export async function getCollection(
  guildId: string,
  signal: AbortSignal,
): Promise<Array<CollectionCharacter>> {
  const path = `/api/guilds/${encodeURIComponent(guildId)}/collection`;
  const { characters } = await getJson(GetCollectionResponse, path, signal);
  return characters;
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}
