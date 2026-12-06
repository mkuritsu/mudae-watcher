import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { isUnauthorized } from "./api.ts";
import { collectionQuery, guildsQuery, meQuery, membersQuery } from "./queries.ts";

export function loadUser(queryClient: QueryClient) {
  return queryClient.query({ ...meQuery, staleTime: "static" });
}

export function loadGuilds(queryClient: QueryClient) {
  return whileLoggedIn(queryClient, () =>
    queryClient.query({ ...guildsQuery, staleTime: "static" }),
  );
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
