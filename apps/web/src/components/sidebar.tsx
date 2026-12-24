import type { User } from "@mudae-watcher/api-contract";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";

import { guildsQuery } from "../queries.ts";
import { Account } from "./account.tsx";
import { Brand } from "./brand.tsx";
import { ServerSwitcher } from "./server-switcher.tsx";
import { UnreadMark } from "./unread-mark.tsx";

type SidebarProps = {
  id: string;
  user: User;
  unread: boolean;
  onOpenChangelog: () => void;
};

export function Sidebar({ id, user, unread, onOpenChangelog }: SidebarProps) {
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
            activeOptions={{ exact: true, includeSearch: false }}
          >
            <svg className="server-tabs__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8.5 4.5h9a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM3 7.5v9" />
            </svg>
            Collection
          </Link>
          <Link
            className="server-tabs__tab"
            to="/servers/$guildId/catalog"
            params={{ guildId: guild.id }}
          >
            <svg className="server-tabs__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20" />
            </svg>
            Catalog
          </Link>
        </nav>
      ) : null}
      <button
        className="sidebar__changelog"
        type="button"
        aria-haspopup="dialog"
        onClick={onOpenChangelog}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1zM19.500 9.500a4 4 0 0 1 0 5M8.500 15.500V20" />
        </svg>
        Changelog
        {unread ? <UnreadMark /> : null}
      </button>
      <div className="sidebar__account">
        <Account user={user} />
      </div>
    </aside>
  );
}
