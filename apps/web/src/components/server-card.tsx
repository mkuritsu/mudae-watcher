import type { Guild } from "@mudae-watcher/api-contract";
import { Link } from "react-router";

import { GuildIcon } from "./guild-icon.tsx";
import { ServerMorph } from "./server-morph.tsx";

type ServerCardProps = {
  guild: Guild;
  wave: number;
  unwatchedHintId: string;
};

export function ServerCard({ guild, wave, unwatchedHintId }: ServerCardProps) {
  const content = (
    <>
      <span className="server-card__light" aria-hidden="true">
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" className="server-card__glow" />
      </span>
      <ServerMorph guildId={guild.id} part="icon">
        <span className="server-card__portrait">
          <GuildIcon key={guild.iconUrl} guild={guild} size="lg" className="server-card__art" />
        </span>
      </ServerMorph>
      <ServerMorph guildId={guild.id} part="name">
        <span className="server-card__name">{guild.name}</span>
      </ServerMorph>
    </>
  );

  if (!guild.registered) {
    return (
      <div
        className={`server-card server-card--unwatched wave-${wave}`}
        aria-disabled="true"
        aria-describedby={unwatchedHintId}
      >
        {content}
      </div>
    );
  }
  return (
    <Link className={`server-card wave-${wave}`} to={`/servers/${guild.id}`}>
      {content}
    </Link>
  );
}
