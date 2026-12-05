import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { isUnauthorized } from "./api.ts";
import { guildsQuery, meQuery } from "./queries.ts";

export function loadUser(queryClient: QueryClient) {
  return queryClient.query({ ...meQuery, staleTime: "static" });
}

export async function loadGuilds(queryClient: QueryClient) {
  try {
    return await queryClient.query({ ...guildsQuery, staleTime: "static" });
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
