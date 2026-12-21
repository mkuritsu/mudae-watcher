import type { User } from "@mudae-watcher/api-contract";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";

import { guildsQuery } from "../queries.ts";
import { Account } from "./account.tsx";
import { Brand } from "./brand.tsx";
import { ServerSwitcher } from "./server-switcher.tsx";

export function Sidebar({ id, user }: { id: string; user: User }) {
  const { guildId } = useParams({ strict: false });
  const { data: guilds = [] } = useQuery(guildsQuery);
  const guild = guilds.find((candidate) => candidate.id === guildId);

  return (
    <aside className="sidebar" id={id} aria-label="Sidebar">
      <Link
        className="sidebar__home"
        to="/dashboard"
        viewTransition
        aria-label="Mudae Watcher home"
      >
        <Brand />
      </Link>
      <ServerSwitcher guilds={guilds} guild={guild} />
      {guild?.registered === true ? (
        <nav className="server-tabs" aria-label="Server">
          <Link
            className="server-tabs__tab"
            to="/servers/$guildId"
            params={{ guildId: guild.id }}
            aria-current="page"
          >
            <svg className="server-tabs__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8.5 4.5h9a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM3 7.5v9" />
            </svg>
            Collection
          </Link>
        </nav>
      ) : null}
      <div className="sidebar__account">
        <Account user={user} />
      </div>
    </aside>
  );
}
