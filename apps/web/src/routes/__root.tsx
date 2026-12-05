import { createRootRouteWithContext, Outlet, useRouterState } from "@tanstack/react-router";

import { NotFoundPage } from "../components/not-found-page.tsx";
import type { RouterContext } from "../router.tsx";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  notFoundComponent: NotFoundPage,
});

function Root() {
  const navigating = useRouterState({ select: (state) => state.status === "pending" });
  return (
    <>
      {navigating ? <div className="progress-bar" role="progressbar" aria-label="Loading" /> : null}
      <Outlet />
    </>
  );
}
