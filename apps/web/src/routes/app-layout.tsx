import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Navigate, Outlet } from "react-router";

import { AccountMenu } from "../components/account-menu.tsx";
import { Brand } from "../components/brand.tsx";
import { meQuery } from "../queries.ts";

export function AppLayout() {
  const { data: user } = useSuspenseQuery(meQuery);

  if (!user) {
    return <Navigate to="/" replace />;
  }
  return (
    <div className="app">
      <header className="topbar">
        <Link className="topbar__home" to="/dashboard" aria-label="Mudae Watcher home">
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
