import type {
  BrowseCatalogQuery,
  BrowseCatalogResponse as CatalogPage,
  CollectionCharacter,
  Guild,
  CreateTradeRequest,
  ListCatalogSeriesResponse as CatalogSeriesPage,
  ListLogsQuery,
  ListLogsResponse as LogsPage,
  ListTradesResponse as Trades,
  LogEntry,
  Member,
  OpenTradingRoomRequest,
  RoomEvent as RoomEventType,
  ServerMember,
  SetTradeChannelRequest,
  Sync,
  SyncEvent as SyncEventType,
  Trade,
  TradeChannel,
  TradingRoom,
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
  ListLogsResponse,
  ListMembersResponse,
  ListTradeChannelsResponse,
  LogEvent,
  ListTradesResponse,
  RoomEvent,
  TradeChannelResponse,
  StartSyncResponse,
  SyncEvent,
  TradeResponse,
  TradingRoomResponse,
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

export function isNotFound(error: unknown) {
  return HttpError.is(error) && error.status === 404;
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

async function sendJson<T>(
  schema: Schema<T>,
  method: "POST" | "PUT",
  path: string,
  body: unknown,
): Promise<T> {
  const response = await request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return schema.parse(await response.json());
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
  const path = guildPath(guildId, "members");
  return (await sendJson(AddMemberResponse, "POST", path, { userId })).member;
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
  { search, sort, order, series, hideGender, claimed, mine, page, pageSize }: BrowseCatalogQuery,
  signal: AbortSignal,
): Promise<CatalogPage> {
  const params = new URLSearchParams({
    ...(search !== "" && { search }),
    ...(sort && { sort }),
    order,
    page: String(page),
    pageSize: String(pageSize),
    ...(claimed && { claimed }),
    ...(mine && { mine }),
  });
  for (const name of series) {
    params.append("series", name);
  }
  for (const gender of hideGender) {
    params.append("hideGender", gender);
  }
  return getJson(BrowseCatalogResponse, guildPath(guildId, `catalog?${params}`), signal);
}

export async function listLogs(
  guildId: string,
  { kind, search, before }: ListLogsQuery,
  signal: AbortSignal,
): Promise<LogsPage> {
  const params = new URLSearchParams({
    ...(kind && { kind }),
    ...(search && { search }),
    ...(before !== undefined && { before: String(before) }),
  });
  const query = params.size > 0 ? `?${params}` : "";
  return getJson(ListLogsResponse, guildPath(guildId, `logs${query}`), signal);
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

function socketUrl(path: string, base: string): string {
  const url = new URL(path, base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

export function syncSocketUrl(guildId: string, userId: string, base: string): string {
  return socketUrl(memberPath(guildId, userId, "syncs/socket"), base);
}

function parseEvent<T>(
  schema: { safeParse(data: unknown): { data?: T | undefined } },
  data: unknown,
): T | null {
  try {
    return typeof data === "string" ? (schema.safeParse(JSON.parse(data)).data ?? null) : null;
  } catch {
    return null;
  }
}

export function parseSyncEvent(data: unknown): SyncEventType | null {
  return parseEvent(SyncEvent, data);
}

export function logsSocketUrl(guildId: string, base: string): string {
  return socketUrl(guildPath(guildId, "logs/socket"), base);
}

export function parseLogEntries(data: unknown): Array<LogEntry> {
  return parseEvent(LogEvent, data)?.entries ?? [];
}

export async function listTrades(guildId: string, signal: AbortSignal): Promise<Trades> {
  return getJson(ListTradesResponse, guildPath(guildId, "trades"), signal);
}

export async function getTrade(
  guildId: string,
  tradeId: string,
  signal: AbortSignal,
): Promise<Trade> {
  const path = guildPath(guildId, `trades/${encodeURIComponent(tradeId)}`);
  return (await getJson(TradeResponse, path, signal)).trade;
}

export async function createTrade(guildId: string, trade: CreateTradeRequest): Promise<Trade> {
  return (await sendJson(TradeResponse, "POST", guildPath(guildId, "trades"), trade)).trade;
}

export async function cancelTrade(guildId: string, tradeId: string): Promise<Trade> {
  const path = guildPath(guildId, `trades/${encodeURIComponent(tradeId)}/cancel`);
  const response = await request(path, { method: "POST" });
  return TradeResponse.parse(await response.json()).trade;
}

function roomPath(guildId: string, roomId: string) {
  return guildPath(guildId, `trading-rooms/${encodeURIComponent(roomId)}`);
}

export async function getTradingRoom(
  guildId: string,
  roomId: string,
  signal: AbortSignal,
): Promise<TradingRoom> {
  return (await getJson(TradingRoomResponse, roomPath(guildId, roomId), signal)).room;
}

export async function openTradingRoom(guildId: string, partnerId: string): Promise<TradingRoom> {
  const body: OpenTradingRoomRequest = { partnerId };
  const path = guildPath(guildId, "trading-rooms");
  return (await sendJson(TradingRoomResponse, "POST", path, body)).room;
}

export function roomSocketUrl(guildId: string, roomId: string, base: string): string {
  return socketUrl(`${roomPath(guildId, roomId)}/socket`, base);
}

export function parseRoomEvent(data: unknown): RoomEventType | null {
  return parseEvent(RoomEvent, data);
}

export async function listTradeChannels(
  guildId: string,
  signal: AbortSignal,
): Promise<Array<TradeChannel>> {
  const path = guildPath(guildId, "trade-channels");
  return (await getJson(ListTradeChannelsResponse, path, signal)).channels;
}

export async function getTradeChannel(
  guildId: string,
  signal: AbortSignal,
): Promise<TradeChannel | null> {
  const path = guildPath(guildId, "trade-channel");
  return (await getJson(TradeChannelResponse, path, signal)).channel;
}

export async function setTradeChannel(
  guildId: string,
  channelId: string | null,
): Promise<TradeChannel | null> {
  const body: SetTradeChannelRequest = { channelId };
  const path = guildPath(guildId, "trade-channel");
  return (await sendJson(TradeChannelResponse, "PUT", path, body)).channel;
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}
