import type { Guild } from "@mudae-watcher/api-contract";
import { Link } from "react-router";

import { GuildIcon } from "./guild-icon.tsx";

type ServerCardProps = {
  guild: Guild;
  wave: number;
};

export function ServerCard({ guild, wave }: ServerCardProps) {
  const content = (
    <>
      <span className="server-card__light" aria-hidden="true">
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" className="server-card__glow" />
      </span>
      <GuildIcon key={guild.iconUrl} guild={guild} size="md" className="server-card__icon" />
      <span className="server-card__name">{guild.name}</span>
    </>
  );

  if (!guild.registered) {
    return (
      <div
        className={`server-card server-card--unwatched wave-${wave}`}
        aria-disabled="true"
        title="Mudae Watcher isn’t in this server yet"
      >
        {content}
      </div>
    );
  }
  return (
    <Link className={`server-card wave-${wave}`} to={`/servers/${guild.id}`}>
      {content}
      <span className="server-card__arrow" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
