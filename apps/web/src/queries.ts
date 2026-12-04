import { queryOptions } from "@tanstack/react-query";

import { getMe, listGuilds } from "./api.ts";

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
