import { createFileRoute, Link, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useChangelog } from "../changelog/use-changelog.ts";
import { AppBackground } from "../components/app-background.tsx";
import { Brand } from "../components/brand.tsx";
import { ChangelogDialog } from "../components/changelog-dialog.tsx";
import { Sidebar } from "../components/sidebar.tsx";
import { UnreadMark } from "../components/unread-mark.tsx";
import { rememberDestination } from "../return-to.ts";
import { loadUser } from "../session.ts";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ context, location, preload }) => {
    const user = await loadUser(context.queryClient);
    if (!user) {
      if (!preload && location.pathname !== "/dashboard") {
        rememberDestination(location.href);
      }
      throw redirect({ to: "/" });
    }
    return { user };
  },
  component: AppLayout,
});

function AppLayout() {
  const { user } = Route.useRouteContext();
  const { href } = useLocation();
  const sidebarId = useId();
  const changelog = useChangelog();
  // On small screens the sidebar is a drawer. Kept as where it was opened: going elsewhere closes it.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === href;
  const toggleDrawer = () => {
    setOpenedAt(open ? null : href);
  };

  return (
    <div className="app" data-drawer={open ? "" : undefined}>
      <AppBackground />
      <header className="drawer-bar">
        <Link className="drawer-bar__home" to="/dashboard" aria-label="Mudae Watcher home">
          <Brand />
        </Link>
        <button
          className="drawer-bar__toggle"
          type="button"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls={sidebarId}
          onClick={toggleDrawer}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          {changelog.unread ? <UnreadMark /> : null}
        </button>
      </header>
      <button
        className="drawer-backdrop"
        type="button"
        tabIndex={-1}
        aria-label="Close the menu"
        onClick={toggleDrawer}
      />
      <Sidebar
        id={sidebarId}
        user={user}
        unread={changelog.unread}
        onOpenChangelog={changelog.show}
      />
      <main className="app__main">
        <div className="app__page">
          <Outlet />
        </div>
      </main>
      <ChangelogDialog
        open={changelog.open}
        lastRead={changelog.lastRead}
        onClose={changelog.close}
      />
    </div>
  );
}
