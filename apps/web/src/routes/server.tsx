import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { EmptyState } from "../components/empty-state.tsx";
import { GuildIcon } from "../components/guild-icon.tsx";
import { ServerMorph } from "../components/server-morph.tsx";
import { WatchStatus } from "../components/watch-status.tsx";
import { guildsQuery } from "../queries.ts";

export function ServerPage() {
  const { guildId } = useParams();
  const { data: guilds } = useSuspenseQuery(guildsQuery);
  const guild = guilds.find(({ id }) => id === guildId);

  return (
    <section className="server">
      <Link className="back-link" to="/dashboard">
        <span aria-hidden="true">←</span> All servers
      </Link>
      {guild ? (
        <>
          <title>{`${guild.name} · Mudae Watcher`}</title>
          <div className="server__header">
            <ServerMorph guildId={guild.id} part="icon">
              <GuildIcon key={guild.iconUrl} guild={guild} size="lg" />
            </ServerMorph>
            <div className="server__heading">
              <ServerMorph guildId={guild.id} part="name">
                <h1 className="server__name">{guild.name}</h1>
              </ServerMorph>
              <WatchStatus registered={guild.registered} />
            </div>
          </div>
          {guild.registered ? (
            <EmptyState title="Collections are on their way">
              <p>
                Soon you’ll be able to browse everyone’s claimed characters, kakera and wishlists in
                this server right here.
              </p>
            </EmptyState>
          ) : (
            <EmptyState title="Mudae Watcher isn’t in this server yet">
              <p>Once the bot joins this server, its collections will show up here.</p>
            </EmptyState>
          )}
        </>
      ) : (
        <EmptyState title="Server not found">
          <title>Server not found · Mudae Watcher</title>
          <p>You’re not in this server, or it doesn’t exist.</p>
        </EmptyState>
      )}
    </section>
  );
}
