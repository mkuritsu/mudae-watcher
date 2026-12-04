import type { Guild } from "@mudae-watcher/api-contract";
import { Link } from "react-router";

import { GuildIcon } from "./guild-icon.tsx";
import { WatchStatus } from "./watch-status.tsx";

type GuildCardProps = {
  guild: Guild;
};

export function GuildCard({ guild }: GuildCardProps) {
  const content = (
    <>
      <GuildIcon key={guild.iconUrl} guild={guild} size="md" />
      <span className="guild-card__text">
        <span className="guild-card__name">{guild.name}</span>
        <WatchStatus registered={guild.registered} />
      </span>
    </>
  );

  if (!guild.registered) {
    return (
      <div
        className="guild-card guild-card--disabled"
        aria-disabled="true"
        title="Mudae Watcher isn’t in this server yet"
      >
        {content}
      </div>
    );
  }
  return (
    <Link className="guild-card" to={`/servers/${guild.id}`}>
      {content}
      <span className="guild-card__chevron" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
