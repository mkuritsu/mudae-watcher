import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useId, useRef } from "react";

import { CursorTip } from "../../components/cursor-tip.tsx";
import { EmptyState } from "../../components/empty-state.tsx";
import { ServerCard } from "../../components/server-card.tsx";
import { useFirstVisit } from "../../first-visit.ts";
import { entranceWave, sortGuilds } from "../../guilds.ts";
import { guildsQuery } from "../../queries.ts";
import { takeDestination } from "../../return-to.ts";
import { loadGuilds } from "../../session.ts";

export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: ({ preload }) => {
    const href = preload ? null : takeDestination();
    if (href !== null) {
      throw redirect({ href, replace: true });
    }
  },
  loader: async ({ context }) => {
    await loadGuilds(context.queryClient);
  },
  component: DashboardPage,
});

function DashboardPage() {
  const { data: guilds } = useSuspenseQuery(guildsQuery);
  const firstVisit = useFirstVisit("dashboard");
  const gridRef = useRef<HTMLUListElement>(null);
  const unwatchedHintId = useId();

  return (
    <section className={`dashboard${firstVisit ? " dashboard--entrance" : ""}`}>
      <title>Your servers · Mudae Watcher</title>
      <h1 className="dashboard__title">Your servers</h1>
      {guilds.length === 0 ? (
        <EmptyState title="You’re not in any servers yet">
          <p>Join a Discord server that plays Mudae and it will show up here.</p>
        </EmptyState>
      ) : (
        <ul className="server-grid" ref={gridRef}>
          {sortGuilds(guilds).map((guild, index) => (
            <li key={guild.id}>
              <ServerCard
                guild={guild}
                wave={entranceWave(index)}
                unwatchedHintId={unwatchedHintId}
              />
            </li>
          ))}
        </ul>
      )}
      <CursorTip id={unwatchedHintId} areaRef={gridRef} selector=".server-card--unwatched">
        Mudae Watcher isn’t in this server yet
      </CursorTip>
    </section>
  );
}
