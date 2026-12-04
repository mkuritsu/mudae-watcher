import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { EmptyState } from "../components/empty-state.tsx";
import { ServerCard } from "../components/server-card.tsx";
import { entranceWave, sortGuilds } from "../guilds.ts";
import { guildsQuery } from "../queries.ts";

let entrancePlayed = false;

// The full entrance plays on the first visit of a page load only.
function useFirstVisit() {
  const [firstVisit] = useState(() => !entrancePlayed);
  useEffect(() => {
    entrancePlayed = true;
  }, []);
  return firstVisit;
}

export function DashboardPage() {
  const { data: guilds } = useSuspenseQuery(guildsQuery);
  const firstVisit = useFirstVisit();

  return (
    <section className={`dashboard${firstVisit ? " dashboard--entrance" : ""}`}>
      <title>Your servers · Mudae Watcher</title>
      <h1 className="dashboard__title">Your servers</h1>
      {guilds.length === 0 ? (
        <EmptyState title="You’re not in any servers yet">
          <p>Join a Discord server that plays Mudae and it will show up here.</p>
        </EmptyState>
      ) : (
        <ul className="server-grid">
          {sortGuilds(guilds).map((guild, index) => (
            <li key={guild.id}>
              <ServerCard guild={guild} wave={entranceWave(index)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
