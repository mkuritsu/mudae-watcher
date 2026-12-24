import type {
  BrowseCatalogQuery,
  BrowseCatalogResponse as CatalogPage,
  CollectionCharacter,
  Guild,
  ListCatalogSeriesResponse as CatalogSeriesPage,
  Member,
  ServerMember,
  Sync,
  SyncEvent as SyncEventType,
  User,
} from "@mudae-watcher/api-contract";
import {
  AddMemberResponse,
  ApiError,
  BrowseCatalogResponse,
  GetCollectionResponse,
  GetMeResponse,
  ListAddableMembersResponse,
  ListCatalogSeriesResponse,
  ListGuildsResponse,
  ListMembersResponse,
  StartSyncResponse,
  SyncEvent,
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
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  const response = await fetch(path, { ...init, headers });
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

function guildPath(guildId: string, path: string) {
  return `/api/guilds/${encodeURIComponent(guildId)}/${path}`;
}

function memberPath(guildId: string, userId: string, path: string) {
  return guildPath(guildId, `members/${encodeURIComponent(userId)}/${path}`);
}

export async function listMembers(guildId: string, signal: AbortSignal): Promise<Array<Member>> {
  const { members } = await getJson(ListMembersResponse, guildPath(guildId, "members"), signal);
  return members;
}

export async function listAddableMembers(
  guildId: string,
  signal: AbortSignal,
): Promise<Array<ServerMember>> {
  const path = guildPath(guildId, "addable-members");
  const { members } = await getJson(ListAddableMembersResponse, path, signal);
  return members;
}

export async function addMember(guildId: string, userId: string): Promise<Member> {
  const response = await request(guildPath(guildId, "members"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  return AddMemberResponse.parse(await response.json()).member;
}

export async function getCollection(
  guildId: string,
  userId: string,
  signal: AbortSignal,
): Promise<Array<CollectionCharacter>> {
  const path = memberPath(guildId, userId, "collection");
  const { characters } = await getJson(GetCollectionResponse, path, signal);
  return characters;
}

export async function browseCatalog(
  guildId: string,
  { search, sort, order, series, claimed, page, pageSize }: BrowseCatalogQuery,
  signal: AbortSignal,
): Promise<CatalogPage> {
  const params = new URLSearchParams({
    ...(search !== "" && { search }),
    ...(sort && { sort }),
    order,
    page: String(page),
    pageSize: String(pageSize),
    ...(claimed && { claimed }),
  });
  for (const name of series) {
    params.append("series", name);
  }
  return getJson(BrowseCatalogResponse, guildPath(guildId, `catalog?${params}`), signal);
}

export async function listCatalogSeries(
  search: string,
  signal: AbortSignal,
): Promise<CatalogSeriesPage> {
  const params = new URLSearchParams({ search });
  return getJson(ListCatalogSeriesResponse, `/api/catalog/series?${params}`, signal);
}

export async function startSync(guildId: string, userId: string): Promise<Sync> {
  const response = await request(memberPath(guildId, userId, "syncs"), { method: "POST" });
  return StartSyncResponse.parse(await response.json()).sync;
}

export async function cancelSync(guildId: string, userId: string): Promise<void> {
  await request(memberPath(guildId, userId, "syncs/current"), { method: "DELETE" });
}

export function syncSocketUrl(guildId: string, userId: string, base: string): string {
  const url = new URL(memberPath(guildId, userId, "syncs/socket"), base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

export function parseSyncEvent(data: unknown): SyncEventType | null {
  try {
    return typeof data === "string" ? (SyncEvent.safeParse(JSON.parse(data)).data ?? null) : null;
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}
