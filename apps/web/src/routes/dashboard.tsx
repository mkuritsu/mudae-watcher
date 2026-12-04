import type { Guild } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useDeferredValue, useId, useState } from "react";

import { EmptyState } from "../components/empty-state.tsx";
import { GuildCard } from "../components/guild-card.tsx";
import { groupGuilds } from "../guilds.ts";
import { guildsQuery } from "../queries.ts";

export function DashboardPage() {
  const { data: guilds } = useSuspenseQuery(guildsQuery);
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  const { watched, unwatched } = groupGuilds(guilds, deferredFilter);
  const filterId = useId();

  return (
    <section className="dashboard">
      <title>Your servers · Mudae Watcher</title>
      <div className="page-header">
        <div>
          <h1 className="page-header__title">Your servers</h1>
          <p className="page-header__subtitle">Pick a server to browse its Mudae collections.</p>
        </div>
        {guilds.length > 0 ? (
          <div className="search">
            <label className="visually-hidden" htmlFor={filterId}>
              Filter servers
            </label>
            <input
              id={filterId}
              className="search__input"
              type="search"
              placeholder="Filter servers"
              autoComplete="off"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
              }}
            />
          </div>
        ) : null}
      </div>

      {guilds.length === 0 ? (
        <EmptyState title="You’re not in any servers yet">
          <p>Join a Discord server that plays Mudae and it will show up here.</p>
        </EmptyState>
      ) : null}
      {guilds.length > 0 && watched.length + unwatched.length === 0 ? (
        <EmptyState title={`No servers match “${deferredFilter.trim()}”`} />
      ) : null}

      <GuildSection title="Watching" guilds={watched} />
      <GuildSection
        title="Not watched"
        description="Mudae Watcher isn’t in these servers yet."
        guilds={unwatched}
      />
    </section>
  );
}

type GuildSectionProps = {
  title: string;
  description?: string;
  guilds: Array<Guild>;
};

function GuildSection({ title, description, guilds }: GuildSectionProps) {
  const headingId = useId();
  if (guilds.length === 0) {
    return null;
  }
  return (
    <section className="guild-section" aria-labelledby={headingId}>
      <div className="guild-section__header">
        <h2 className="guild-section__title" id={headingId}>
          {title} <span className="guild-section__count">{guilds.length}</span>
        </h2>
        {description ? <p className="guild-section__description">{description}</p> : null}
      </div>
      <ul className="guild-grid">
        {guilds.map((guild) => (
          <li key={guild.id}>
            <GuildCard guild={guild} />
          </li>
        ))}
      </ul>
    </section>
  );
}
