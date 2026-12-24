import type { BrowseCatalogQuery } from "@mudae-watcher/api-contract";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  browseCatalog,
  getCollection,
  getMe,
  listAddableMembers,
  listCatalogSeries,
  listGuilds,
  listMembers,
} from "./api.ts";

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
