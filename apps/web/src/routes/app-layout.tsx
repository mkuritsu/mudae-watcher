import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useFetcher } from "react-router";

import { Brand } from "../components/brand.tsx";
import { meQuery } from "../queries.ts";

export function AppLayout() {
  const { data: user } = useSuspenseQuery(meQuery);
  const logout = useFetcher();

  if (!user) {
    return <Navigate to="/" replace />;
  }
  return (
    <div className="app">
      <header className="topbar">
        <Link className="topbar__home" to="/dashboard" aria-label="Mudae Watcher home">
          <Brand />
        </Link>
        <div className="topbar__user">
          <img className="avatar" src={user.avatarUrl} alt="" width={32} height={32} />
          <span className="topbar__name">{user.displayName}</span>
          <logout.Form method="post" action="/logout">
            <button
              className="button button--ghost button--small"
              type="submit"
              disabled={logout.state !== "idle"}
            >
              Log out
            </button>
          </logout.Form>
        </div>
      </header>
      <main className="app__main">
        <Outlet />
      </main>
    </div>
  );
}
