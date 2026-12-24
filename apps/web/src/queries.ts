import type { BrowseCatalogQuery, Trade } from "@mudae-watcher/api-contract";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  browseCatalog,
  getCollection,
  getMe,
  getTrade,
  getTradeChannel,
  getTradingRoom,
  listAddableMembers,
  listCatalogSeries,
  listGuilds,
  listLogs,
  listMembers,
  listTradeChannels,
  listTrades,
} from "./api.ts";
import type { LogsFilter } from "./logs/feed.ts";
import { NO_LOGS_FILTER } from "./logs/feed.ts";
import { isOpen } from "./trading/offers.ts";

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: ({ signal }) => getMe(signal),
  staleTime: 5 * 60_000,
});

export const guildsQuery = queryOptions({
  queryKey: ["guilds"],
  queryFn: ({ signal }) => listGuilds(signal),
  staleTime: 60_000,
});

export function membersQuery(guildId: string) {
  return queryOptions({
    queryKey: ["members", guildId],
    queryFn: ({ signal }) => listMembers(guildId, signal),
    staleTime: 60_000,
  });
}

export function collectionQuery(guildId: string, userId: string) {
  return queryOptions({
    queryKey: ["collection", guildId, userId],
    queryFn: ({ signal }) => getCollection(guildId, userId, signal),
    staleTime: 60_000,
  });
}

export function catalogQuery(guildId: string, browse: BrowseCatalogQuery) {
  return queryOptions({
    queryKey: ["catalog", guildId, browse],
    queryFn: ({ signal }) => browseCatalog(guildId, browse, signal),
    staleTime: 60_000,
  });
}

export function catalogSeriesQuery(search: string) {
  return queryOptions({
    queryKey: ["catalog-series", search],
    queryFn: ({ signal }) => listCatalogSeries(search, signal),
    staleTime: 60 * 60_000,
    placeholderData: keepPreviousData,
  });
}

// Everyone in the Discord server who could be added to it; only its admins may ask.
export function addableMembersQuery(guildId: string) {
  return queryOptions({
    queryKey: ["addable-members", guildId],
    queryFn: ({ signal }) => listAddableMembers(guildId, signal),
    staleTime: 30_000,
  });
}

export function logsQuery(guildId: string, { kind, search }: LogsFilter = NO_LOGS_FILTER) {
  return infiniteQueryOptions({
    queryKey: ["logs", guildId, kind, search],
    queryFn: ({ pageParam, signal }) =>
      listLogs(guildId, { kind, search, before: pageParam }, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: ({ next }) => next ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

const TRADES_REFRESH_MS = 20_000;
const ANNOUNCING_REFRESH_MS = 2000;
const ANNOUNCING_MS = 60_000;

export function tradesQuery(guildId: string) {
  return queryOptions({
    queryKey: ["trades", guildId],
    queryFn: ({ signal }) => listTrades(guildId, signal),
    refetchInterval: TRADES_REFRESH_MS,
  });
}

function tradeRefresh(trade: Trade | undefined): number | false {
  if (!trade || !isOpen(trade)) {
    return false;
  }
  const announcing =
    trade.announcement === null && Date.now() - Date.parse(trade.createdAt) < ANNOUNCING_MS;
  return announcing ? ANNOUNCING_REFRESH_MS : TRADES_REFRESH_MS;
}

export function tradeQuery(guildId: string, tradeId: string) {
  return queryOptions({
    queryKey: ["trade", guildId, tradeId],
    queryFn: ({ signal }) => getTrade(guildId, tradeId, signal),
    refetchInterval: ({ state }) => tradeRefresh(state.data),
  });
}

export function tradingRoomQuery(guildId: string, roomId: string) {
  return queryOptions({
    queryKey: ["trading-room", guildId, roomId],
    queryFn: ({ signal }) => getTradingRoom(guildId, roomId, signal),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
}

export function tradeChannelQuery(guildId: string) {
  return queryOptions({
    queryKey: ["trade-channel", guildId],
    queryFn: ({ signal }) => getTradeChannel(guildId, signal),
    staleTime: 60_000,
  });
}

export function tradeChannelsQuery(guildId: string) {
  return queryOptions({
    queryKey: ["trade-channels", guildId],
    queryFn: ({ signal }) => listTradeChannels(guildId, signal),
    staleTime: 30_000,
  });
}
