import type { Guild } from "@mudae-watcher/api-contract";
import { Link } from "@tanstack/react-router";

import { restoreView } from "../collection/saved-view.ts";
import { useSettings } from "../settings.ts";
import { GuildIcon } from "./guild-icon.tsx";
import { useServerMorph } from "./server-morph.ts";

type ServerCardProps = {
  guild: Guild;
  // Opens the viewer's own collection, with its saved view.
  viewerId: string;
  wave: number;
  unwatchedHintId: string;
};

export function ServerCard({ guild, viewerId, wave, unwatchedHintId }: ServerCardProps) {
  const iconMorph = useServerMorph(guild.id, "icon");
  const nameMorph = useServerMorph(guild.id, "name");
  const { saveViews } = useSettings();
  const content = (
    <>
      <span className="server-card__light" aria-hidden="true">
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" className="server-card__glow" />
      </span>
      <span className="server-card__portrait" ref={iconMorph}>
        <GuildIcon key={guild.iconUrl} guild={guild} size="lg" className="server-card__art" />
      </span>
      <span className="server-card__name" ref={nameMorph}>
        {guild.name}
      </span>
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
    <Link
      className={`server-card wave-${wave}`}
      to="/servers/$guildId"
      params={{ guildId: guild.id }}
      search={() => (saveViews ? restoreView(guild.id, viewerId, {}) : {})}
      viewTransition
    >
      {content}
    </Link>
  );
}
