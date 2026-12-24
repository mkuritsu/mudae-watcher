import type { Guild } from "@mudae-watcher/api-contract";
import { useSuspenseQuery } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect } from "react";

import { rememberServer } from "../last-server.ts";
import { guildsQuery } from "../queries.ts";
import { EmptyState } from "./empty-state.tsx";

type ServerPageProps = {
  guildId: string;
  children: (guild: Guild) => ReactNode;
};

export function ServerPage({ guildId, children }: ServerPageProps) {
  const { data: guild } = useSuspenseQuery({
    ...guildsQuery,
    select: (guilds) => guilds.find(({ id }) => id === guildId),
  });
  const watched = guild?.registered === true;

  useEffect(() => {
    if (watched) {
      rememberServer(guildId);
    }
  }, [guildId, watched]);

  if (!guild) {
    throw notFound();
  }
  return (
    <section className="server">
      <title>{`${guild.name} · Mudae Watcher`}</title>
      {watched ? (
        children(guild)
      ) : (
        <EmptyState title="Mudae Watcher isn’t in this server yet">
          <p>Once the bot joins this server, its collections will show up here.</p>
        </EmptyState>
      )}
    </section>
  );
}

export function ServerNotFound() {
  return (
    <section className="server">
      <EmptyState title="Server not found">
        <title>Server not found · Mudae Watcher</title>
        <p>You’re not in this server, or it doesn’t exist.</p>
      </EmptyState>
    </section>
  );
}
