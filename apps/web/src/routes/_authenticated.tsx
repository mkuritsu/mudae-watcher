import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";

import { AccountMenu } from "../components/account-menu.tsx";
import { Brand } from "../components/brand.tsx";
import { loadUser } from "../session.ts";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context }) => {
    const user = await loadUser(context.queryClient);
    if (!user) {
      throw redirect({ to: "/" });
    }
    return { user };
  },
  component: AppLayout,
});

function AppLayout() {
  const { user } = Route.useRouteContext();

  return (
    <div className="app">
      <header className="topbar">
        <Link
          className="topbar__home"
          to="/dashboard"
          viewTransition
          aria-label="Mudae Watcher home"
        >
          <Brand />
        </Link>
        <AccountMenu user={user} />
      </header>
      <main className="app__main">
        <Outlet />
      </main>
    </div>
  );
}
