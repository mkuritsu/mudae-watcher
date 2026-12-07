import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import type { RouterHistory } from "@tanstack/react-router";
import { createRouter, stringifySearchWith } from "@tanstack/react-router";
import { z } from "zod";

import { PageLoading } from "./components/page-loading.tsx";
import { RouteError } from "./components/route-error.tsx";
import { routeTree } from "./routeTree.gen.ts";

export type RouterContext = {
  queryClient: QueryClient;
};

// Search values are JSON, except Discord IDs: digits too many for a number, they stay strings and
// are written as they are. Throwing tells the router to keep a value as written.
const SearchValue = z.json();

// Not `parseSearchWith`: its decoder turns digits that survive a float round trip into numbers
// ("930479212752691300") before any parser sees them.
function parseSearch(search: string) {
  return Object.fromEntries(
    [...new URLSearchParams(search)].map(([key, value]) => [key, parseOrKeep(value)]),
  );
}

function parseSearchValue(value: string): z.infer<typeof SearchValue> {
  if (/^\d+$/.test(value)) {
    throw new Error("A Discord ID, not JSON");
  }
  const parsed: unknown = JSON.parse(value);
  return SearchValue.parse(parsed);
}

function parseOrKeep(value: string): z.infer<typeof SearchValue> {
  try {
    return parseSearchValue(value);
  } catch {
    return value;
  }
}

export function createAppRouter(queryClient: QueryClient, history: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    context: { queryClient },
    defaultPreload: "intent",
    // Loaders read through TanStack Query, which decides what is fresh.
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: PageLoading,
    defaultErrorComponent: RouteError,
    scrollRestoration: true,
    parseSearch,
    stringifySearch: stringifySearchWith(JSON.stringify, parseSearchValue),
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
