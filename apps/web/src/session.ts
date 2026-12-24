import type { QueryClient } from "@tanstack/react-query";
import { notFound, redirect } from "@tanstack/react-router";

import { isNotFound, isUnauthorized } from "./api.ts";
import { INITIAL_VIEW, pageSizeFor, toQuery } from "./catalog/view.ts";
import {
  catalogQuery,
  collectionQuery,
  guildsQuery,
  logsQuery,
  meQuery,
  membersQuery,
  tradeChannelQuery,
  tradeQuery,
  tradesQuery,
  tradingRoomQuery,
} from "./queries.ts";
import { readSettings } from "./settings.ts";

export function loadUser(queryClient: QueryClient) {
  return queryClient.query({ ...meQuery, staleTime: "static" });
}

export function loadGuilds(queryClient: QueryClient) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...guildsQuery, staleTime: "static" }),
  );
}

export async function loadGuild(queryClient: QueryClient, guildId: string) {
  const guild = (await loadGuilds(queryClient)).find(({ id }) => id === guildId);
  if (!guild) {
    throw notFound();
  }
  return guild;
}

export function loadMembers(queryClient: QueryClient, guildId: string) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...membersQuery(guildId), staleTime: "static" }),
  );
}

export function loadCollection(queryClient: QueryClient, guildId: string, userId: string) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...collectionQuery(guildId, userId), staleTime: "static" }),
  );
}

export function loadCatalog(queryClient: QueryClient, guildId: string) {
  const firstPage = toQuery(INITIAL_VIEW, pageSizeFor(readSettings().cardSize));
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...catalogQuery(guildId, firstPage), staleTime: "static" }),
  );
}

export function loadLogs(queryClient: QueryClient, guildId: string) {
  return whileLoggedIn(queryClient, () =>
    queryClient.infiniteQuery({ ...logsQuery(guildId), staleTime: "static" }),
  );
}

export function loadTrades(queryClient: QueryClient, guildId: string) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...tradesQuery(guildId), staleTime: "static" }),
  );
}

export function loadTradeChannel(queryClient: QueryClient, guildId: string) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...tradeChannelQuery(guildId), staleTime: "static" }),
  );
}

export function loadTrade(queryClient: QueryClient, guildId: string, tradeId: string) {
  return orNotFound(
    whileLoggedIn(queryClient, () =>
      queryClient.query({ ...tradeQuery(guildId, tradeId), staleTime: "static" }),
    ),
  );
}

export function loadTradingRoom(queryClient: QueryClient, guildId: string, roomId: string) {
  return orNotFound(
    whileLoggedIn(queryClient, () => queryClient.query(tradingRoomQuery(guildId, roomId))),
  );
}

async function orNotFound<T>(loading: Promise<T>): Promise<T> {
  try {
    return await loading;
  } catch (error) {
    if (isNotFound(error)) {
      throw notFound();
    }
    throw error;
  }
}

// A request that finds the session gone logs the user out and returns them to the landing page.
async function whileLoggedIn<T>(queryClient: QueryClient, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (isUnauthorized(error)) {
      clearSession(queryClient);
      throw redirect({ to: "/" });
    }
    throw error;
  }
}

export function clearSession(queryClient: QueryClient) {
  queryClient.removeQueries();
  queryClient.setQueryData(meQuery.queryKey, null);
}
