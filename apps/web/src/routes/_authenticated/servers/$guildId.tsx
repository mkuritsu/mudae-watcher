import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { EmptyState } from "../../../components/empty-state.tsx";
import { GuildIcon } from "../../../components/guild-icon.tsx";
import { useServerMorph } from "../../../components/server-morph.ts";
import { WatchStatus } from "../../../components/watch-status.tsx";
import { guildsQuery } from "../../../queries.ts";
import { loadGuilds } from "../../../session.ts";

export const Route = createFileRoute("/_authenticated/servers/$guildId")({
  loader: async ({ context, params: { guildId } }) => {
    const guilds = await loadGuilds(context.queryClient);
    if (!guilds.some(({ id }) => id === guildId)) {
      throw notFound();
    }
  },
  component: ServerPage,
  notFoundComponent: ServerNotFound,
});

function ServerPage() {
  const { guildId } = Route.useParams();
  const { data: guild } = useSuspenseQuery({
    ...guildsQuery,
    select: (guilds) => guilds.find(({ id }) => id === guildId),
  });
  const iconMorph = useServerMorph(guildId, "icon");
  const nameMorph = useServerMorph(guildId, "name");

  if (!guild) {
    throw notFound();
  }
  return (
    <ServerSection>
      <title>{`${guild.name} · Mudae Watcher`}</title>
      <div className="server__header">
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" ref={iconMorph} />
        <div className="server__heading">
          <h1 className="server__name" ref={nameMorph}>
            {guild.name}
          </h1>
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
    </ServerSection>
  );
}

function ServerNotFound() {
  return (
    <ServerSection>
      <EmptyState title="Server not found">
        <title>Server not found · Mudae Watcher</title>
        <p>You’re not in this server, or it doesn’t exist.</p>
      </EmptyState>
    </ServerSection>
  );
}

function ServerSection({ children }: { children: ReactNode }) {
  return (
    <section className="server">
      <Link className="back-link" to="/dashboard" viewTransition>
        <span aria-hidden="true">←</span> All servers
      </Link>
      {children}
    </section>
  );
}
