import { createRootRouteWithContext, Outlet, useRouterState } from "@tanstack/react-router";

import { NotFoundPage } from "../components/not-found-page.tsx";
import type { RouterContext } from "../router.tsx";
import { useScheme } from "../theme.ts";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  notFoundComponent: NotFoundPage,
});

// The page's own background (--bg), for the browser's bars.
const THEME_COLORS = { dark: "#0a1022", light: "#eef2fc" } as const;

function Root() {
  const scheme = useScheme();
  const landing = useRouterState({ select: (state) => state.location.pathname === "/" });
  const navigating = useRouterState({ select: (state) => state.status === "pending" });
  return (
    <>
      <meta name="theme-color" content={THEME_COLORS[landing ? "dark" : scheme]} />
      {navigating ? <div className="progress-bar" role="progressbar" aria-label="Loading" /> : null}
      <Outlet />
    </>
  );
}
