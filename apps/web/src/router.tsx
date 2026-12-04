import type { QueryClient } from "@tanstack/react-query";
import type { RouteObject } from "react-router";
import { createBrowserRouter, redirect } from "react-router";

import { isUnauthorized, logout } from "./api.ts";
import { guildsQuery, meQuery } from "./queries.ts";
import { AppLayout } from "./routes/app-layout.tsx";
import { DashboardPage } from "./routes/dashboard.tsx";
import { LandingPage } from "./routes/landing.tsx";
import { NotFoundPage } from "./routes/not-found.tsx";
import { Root, RootFallback } from "./routes/root.tsx";
import { RouteError } from "./routes/route-error.tsx";
import { ServerPage } from "./routes/server.tsx";

export function createRoutes(queryClient: QueryClient): Array<RouteObject> {
  function signOut() {
    queryClient.removeQueries();
    queryClient.setQueryData(meQuery.queryKey, null);
    return redirect("/");
  }

  async function redirectIfLoggedIn() {
    const user = await queryClient.query({ ...meQuery, staleTime: "static" });
    return user ? redirect("/dashboard") : null;
  }

  async function requireLogin() {
    const user = await queryClient.query({ ...meQuery, staleTime: "static" });
    return user ? null : redirect("/");
  }

  async function loadGuilds() {
    try {
      await queryClient.query({ ...guildsQuery, staleTime: "static" });
      return null;
    } catch (error) {
      if (isUnauthorized(error)) {
        return signOut();
      }
      throw error;
    }
  }

  async function logoutAction() {
    await logout();
    return signOut();
  }

  return [
    {
      Component: Root,
      HydrateFallback: RootFallback,
      ErrorBoundary: RouteError,
      children: [
        { index: true, loader: redirectIfLoggedIn, Component: LandingPage },
        { path: "logout", loader: () => redirect("/"), action: logoutAction },
        {
          loader: requireLogin,
          Component: AppLayout,
          children: [
            {
              path: "dashboard",
              loader: loadGuilds,
              Component: DashboardPage,
              ErrorBoundary: RouteError,
            },
            {
              path: "servers/:guildId",
              loader: loadGuilds,
              Component: ServerPage,
              ErrorBoundary: RouteError,
            },
          ],
        },
        { path: "*", Component: NotFoundPage },
      ],
    },
  ];
}

export function createRouter(queryClient: QueryClient) {
  return createBrowserRouter(createRoutes(queryClient));
}
